-- 0021: joining a YRC event on the Strava club registers you here too
--
-- Opt-in, per member. A member who turns it on lets the app look at THEIR
-- OWN Strava: for each upcoming site event that links a Strava club event
-- (events.registration_url = …/clubs/<club>/group_events/<id>, the "Join
-- with Strava" button), the app asks Strava with the member's own token
-- whether they joined it. Strava's API policy lets an app show a user's
-- Strava data only to that user unless they consent, so nobody else's
-- Strava data is requested, and members who never turned this on are never
-- looked at.
--
-- strava_join_sync        the member's consent, and when they were last checked.
-- strava_event_joins      the joins the app has seen, so only a CHANGE acts: a
--                         member who cancels here stays cancelled while still
--                         joined on Strava. Rows go once the event is over.
-- strava_join_sync_state  one row: the sweep lock, the last run and its error.
-- event_registrations.via_strava
--                         the registration came from a Strava join; leaving
--                         the Strava event cancels only these.
-- strava_apply_join()     the one way a Strava join changes a registration.
-- yrc-strava-joins        pg_cron every 15 min: drops the joins of events that
--                         are over and, when someone opted in and an upcoming
--                         event links Strava, asks the app (pg_net) to run a
--                         sweep. The call carries the vault secret
--                         'strava_joins_cron' (set by hand, never in this
--                         repo); without that secret nothing is called.
--
-- Every new table is service-role only: RLS on, no policies, no grants.
-- Members read and change their own consent through the two RPCs.

create extension if not exists pg_net;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
alter table public.event_registrations
  add column if not exists via_strava boolean not null default false;

create table public.strava_join_sync (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  enabled_at timestamptz not null default now(),
  checked_at timestamptz,
  error text check (error is null or length(error) <= 300)
);
create index strava_join_sync_checked_at_idx on public.strava_join_sync (checked_at nulls first);

create table public.strava_event_joins (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (profile_id, event_id)
);
create index strava_event_joins_event_id_idx on public.strava_event_joins (event_id);

create table public.strava_join_sync_state (
  id boolean primary key default true check (id),
  running_until timestamptz,
  last_run_at timestamptz,
  last_checked integer not null default 0,
  last_changes integer not null default 0,
  last_error text check (last_error is null or length(last_error) <= 300),
  -- Strava's X-ReadRateLimit-Usage after the last call ("15-min,daily").
  read_usage text check (read_usage is null or length(read_usage) <= 40),
  read_usage_at timestamptz
);
insert into public.strava_join_sync_state default values;

alter table public.strava_join_sync enable row level security;
alter table public.strava_event_joins enable row level security;
alter table public.strava_join_sync_state enable row level security;
revoke all on public.strava_join_sync from anon, authenticated;
revoke all on public.strava_event_joins from anon, authenticated;
revoke all on public.strava_join_sync_state from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Member RPCs (own session)
-- ---------------------------------------------------------------------------

-- The signed-in member's state: can they turn it on (a Strava link with a
-- stored token), is it on, when were they last checked.
create or replace function public.get_my_strava_join_sync()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'linked', exists (
      select 1
      from public.profiles p
      join public.strava_tokens t on t.profile_id = p.id
      where p.id = auth.uid() and p.strava_athlete_id is not null
    ),
    'enabled', s.profile_id is not null,
    'checked_at', s.checked_at,
    'error', s.error
  )
  from (select 1) as one
  left join public.strava_join_sync s on s.profile_id = auth.uid();
$$;
revoke all on function public.get_my_strava_join_sync() from public, anon, authenticated;
grant execute on function public.get_my_strava_join_sync() to authenticated;

-- Turn it on (needs a linked Strava with a stored token) or off. Turning it
-- off forgets the joins seen; registrations already made stay, and the
-- member can cancel them like any other.
create or replace function public.set_strava_join_sync(p_enabled boolean)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return json_build_object('status', 'not_authenticated');
  end if;

  if p_enabled then
    if not exists (
      select 1
      from public.profiles p
      join public.strava_tokens t on t.profile_id = p.id
      where p.id = v_user and p.strava_athlete_id is not null
    ) then
      return json_build_object('status', 'no_strava');
    end if;
    insert into public.strava_join_sync (profile_id)
    values (v_user)
    on conflict (profile_id) do update set error = null, checked_at = null;
    return json_build_object('status', 'enabled');
  end if;

  delete from public.strava_join_sync where profile_id = v_user;
  delete from public.strava_event_joins where profile_id = v_user;
  return json_build_object('status', 'disabled');
end;
$$;
revoke all on function public.set_strava_join_sync(boolean) from public, anon, authenticated;
grant execute on function public.set_strava_join_sync(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The sync's write path (service role only)
-- ---------------------------------------------------------------------------

-- Apply what Strava says about one member and one upcoming site event.
--   joined, not seen before  → remember it; register (confirmed while there is
--                              space, else waitlisted), via_strava, unless the
--                              member is already registered here.
--   joined, seen before      → nothing (a cancellation here sticks).
--   not joined, seen before  → forget it; cancel the registration only if it
--                              came from Strava (a freed spot goes to the
--                              waitlist).
--   not joined, never seen   → nothing.
-- Locks the event row like every other sign-up path. Over events: closed.
create or replace function public.strava_apply_join(p_profile_id uuid, p_event_id uuid, p_joined boolean)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_reg public.event_registrations%rowtype;
  v_seen boolean;
  v_confirmed integer;
  v_promoted integer := 0;
  v_status text;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null or public.event_is_over(v_event) then
    return json_build_object('status', 'closed');
  end if;
  if not exists (select 1 from public.strava_join_sync where profile_id = p_profile_id) then
    return json_build_object('status', 'not_enabled');
  end if;

  v_seen := exists (
    select 1 from public.strava_event_joins
    where profile_id = p_profile_id and event_id = p_event_id
  );

  if p_joined then
    if v_seen then
      update public.strava_event_joins set seen_at = now()
      where profile_id = p_profile_id and event_id = p_event_id;
      return json_build_object('status', 'unchanged');
    end if;

    insert into public.strava_event_joins (profile_id, event_id) values (p_profile_id, p_event_id);

    select * into v_reg
    from public.event_registrations
    where event_id = p_event_id and profile_id = p_profile_id;
    if v_reg.id is not null then
      return json_build_object('status', 'already_registered');
    end if;

    -- Free spots go to people already waiting before any newcomer.
    v_promoted := public.promote_waitlist(p_event_id);

    select count(*) into v_confirmed
    from public.event_registrations
    where event_id = p_event_id and status = 'confirmed';

    insert into public.event_registrations (event_id, profile_id, status, via_strava)
    values (
      p_event_id,
      p_profile_id,
      case when v_event.capacity is null or v_confirmed < v_event.capacity
        then 'confirmed' else 'waitlisted' end,
      true
    )
    returning * into v_reg;

    return json_build_object(
      'status', case when v_reg.status = 'confirmed' then 'registered' else 'waitlisted' end,
      'position', public.waitlist_position(v_reg),
      'promoted', v_promoted
    );
  end if;

  if not v_seen then
    return json_build_object('status', 'unchanged');
  end if;

  delete from public.strava_event_joins
  where profile_id = p_profile_id and event_id = p_event_id;

  delete from public.event_registrations
  where event_id = p_event_id and profile_id = p_profile_id and via_strava
  returning status into v_status;

  if v_status is null then
    -- Left on Strava; any registration here was made here, so it stays.
    return json_build_object('status', 'left');
  end if;
  if v_status = 'confirmed' then
    v_promoted := public.promote_waitlist(p_event_id);
  end if;
  return json_build_object('status', 'cancelled', 'promoted', v_promoted);
end;
$$;
revoke all on function public.strava_apply_join(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.strava_apply_join(uuid, uuid, boolean) to service_role;

-- Does a bearer token match the cron secret in the vault? (The app's cron
-- route asks; the secret itself never leaves the database.)
create or replace function public.strava_joins_cron_ok(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    length(p_token) >= 32 and exists (
      select 1 from vault.decrypted_secrets
      where name = 'strava_joins_cron' and decrypted_secret = p_token
    ),
    false
  );
$$;
revoke all on function public.strava_joins_cron_ok(text) from public, anon, authenticated;
grant execute on function public.strava_joins_cron_ok(text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. The 15-minute job
-- ---------------------------------------------------------------------------
create or replace function public.request_strava_join_sweep()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_url text;
begin
  -- Seen joins are only needed while an event is upcoming.
  delete from public.strava_event_joins j
  using public.events e
  where e.id = j.event_id and public.event_is_over(e);

  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'strava_joins_cron';
  if v_secret is null then
    return;
  end if;
  if not exists (select 1 from public.strava_join_sync) then
    return;
  end if;
  if not exists (
    select 1 from public.events
    where not is_past
      and registration_url ~ 'strava\.com/clubs/[^/?#]+/group_events/[0-9]+'
  ) then
    return;
  end if;

  select coalesce(
    (select decrypted_secret from vault.decrypted_secrets where name = 'strava_joins_url'),
    'https://yasrise.run/api/cron/strava-joins'
  ) into v_url;

  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.request_strava_join_sweep() from public, anon, authenticated;

select cron.schedule('yrc-strava-joins', '*/15 * * * *', 'select public.request_strava_join_sweep()');
