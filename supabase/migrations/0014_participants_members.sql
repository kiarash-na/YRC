-- 0014: participant & member management, capacity + waitlist, event emails
--
-- Expand-only (additive) so the live site keeps working until the new code
-- ships; 0016 later removes the old direct-insert registration path.
--
-- * event_registrations.status    — 'confirmed' | 'waitlisted' (capacity)
--   + added_by (admin who added the member; null = self-registered)
--   + promoted_at (left the waitlist) / promotion_notified_at (email sent)
--   + reminder_sent_at (day-before reminder, makes the cron idempotent)
-- * event_attendance.checked_in_by — admin who checked the member in by
--   hand (null = QR self check-in)
-- * score_entries.note / created_by — manual point adjustments by admins
-- * events.capacity                — null = unlimited; weekly copies carry it
-- * event_messages                 — log of emails sent about an event
--   (reminders, admin messages, waitlist promotions); service role only
-- * Member RPCs (the member's own session, auth.uid()):
--     register_for_event, cancel_registration, get_my_registrations
--   They lock the event row so concurrent sign-ups can't overbook, and a
--   cancelled confirmed spot goes to the first person on the waitlist.
-- * Public RPC: get_event_availability (capacity + counts, no names)
-- * Admin RPCs (service role only, called after requireAdmin()):
--     admin_register_member, admin_cancel_registration,
--     admin_set_registration_status, admin_check_in, admin_undo_check_in,
--     admin_adjust_points, admin_members, promote_waitlist
-- * event_participant_counts view (admin lists)
--
-- NOTE: Supabase default privileges grant EXECUTE on new functions to anon
-- and authenticated directly — revoking from PUBLIC alone does nothing, so
-- every function below revokes from all three and grants explicitly.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
alter table public.events
  add column if not exists capacity integer
    check (capacity is null or capacity between 1 and 10000);

alter table public.event_registrations
  add column if not exists status text not null default 'confirmed'
    check (status in ('confirmed', 'waitlisted')),
  add column if not exists added_by uuid references auth.users (id) on delete set null,
  add column if not exists promoted_at timestamptz,
  add column if not exists promotion_notified_at timestamptz,
  add column if not exists reminder_sent_at timestamptz;

alter table public.event_attendance
  add column if not exists checked_in_by uuid references auth.users (id) on delete set null;

alter table public.score_entries
  add column if not exists note text check (note is null or length(note) <= 300),
  add column if not exists created_by uuid references auth.users (id) on delete set null;

-- Until 0016 retires it, the old direct-insert path (RLS policy
-- registrations_insert_own_upcoming) may only set event_id + profile_id —
-- status, added_by and the email bookkeeping columns keep their defaults —
-- and only for events without a capacity that are still open (Berlin day),
-- so it can never skip the capacity check or the waitlist.
-- Guarded: once 0016 has dropped the policy, re-running this file must not
-- bring the legacy path back.
do $legacy$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'event_registrations'
      and policyname = 'registrations_insert_own_upcoming'
  ) then
    revoke insert on public.event_registrations from authenticated;
    grant insert (event_id, profile_id) on public.event_registrations to authenticated;

    drop policy "registrations_insert_own_upcoming" on public.event_registrations;
    create policy "registrations_insert_own_upcoming"
      on public.event_registrations for insert
      to authenticated
      with check (
        (select auth.uid()) = profile_id
        and exists (
          select 1 from public.events e
          where e.id = event_id
            and not e.is_past
            and e.capacity is null
            and (now() at time zone 'Europe/Berlin')::date <= coalesce(e.end_date, e.event_date)
        )
      );
  end if;
end
$legacy$;

-- First come, first served: stamp each sign-up with the wall clock, not the
-- transaction start, so sign-ups inside one transaction still get an order.
alter table public.event_registrations alter column created_at set default clock_timestamp();

-- Waitlist order + per-status counts per event.
create index if not exists event_registrations_event_status_idx
  on public.event_registrations (event_id, status, created_at);

-- ---------------------------------------------------------------------------
-- 2. Manual point adjustments: a repeatable action
-- ---------------------------------------------------------------------------
insert into public.score_actions (key, points, description)
values ('admin_adjustment', 0, 'Manual adjustment by an admin (points set per entry)')
on conflict (key) do nothing;

-- One-time actions stay one-time; admin adjustments may repeat.
drop index if exists public.score_entries_onetime_uidx;
create unique index score_entries_onetime_uidx
  on public.score_entries (profile_id, action_key)
  where event_id is null and action_key not in ('admin_adjustment', 'event_attendance');

-- ---------------------------------------------------------------------------
-- 3. Email log
-- ---------------------------------------------------------------------------
create table if not exists public.event_messages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('reminder', 'message', 'waitlist_promoted')),
  subject text not null check (length(subject) <= 200),
  body text not null default '' check (length(body) <= 20000),
  audience text,
  recipients integer not null default 0 check (recipients >= 0),
  sent_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists event_messages_event_id_idx
  on public.event_messages (event_id, created_at desc);
alter table public.event_messages enable row level security;
-- RLS on, NO policies: service role only (strava_tokens pattern).
revoke all on public.event_messages from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Helpers
-- ---------------------------------------------------------------------------

-- Is the event over (Berlin calendar day)? Mirrors the check-in window.
create or replace function public.event_is_over(p_event public.events)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_event.is_past
      or (now() at time zone 'Europe/Berlin')::date > coalesce(p_event.end_date, p_event.event_date);
$$;
revoke all on function public.event_is_over(public.events) from public, anon, authenticated;

-- Move the earliest waitlisted members into free spots. Returns how many
-- moved. Locks the event row (callers may already hold it). Upcoming only.
create or replace function public.promote_waitlist(p_event_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_free integer;
  v_moved integer;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null or public.event_is_over(v_event) then
    return 0;
  end if;

  if v_event.capacity is null then
    v_free := null; -- unlimited: everyone on the waitlist gets in
  else
    select v_event.capacity - count(*) into v_free
    from public.event_registrations
    where event_id = p_event_id and status = 'confirmed';
    if v_free <= 0 then
      return 0;
    end if;
  end if;

  with next_up as (
    select id
    from public.event_registrations
    where event_id = p_event_id and status = 'waitlisted'
    order by created_at, id
    limit v_free
    for update
  )
  update public.event_registrations r
  set status = 'confirmed', promoted_at = now()
  from next_up
  where r.id = next_up.id;

  get diagnostics v_moved = row_count;
  return v_moved;
end;
$$;
revoke all on function public.promote_waitlist(uuid) from public, anon, authenticated;
grant execute on function public.promote_waitlist(uuid) to service_role;

-- 1-based waitlist position of one registration (null when confirmed).
create or replace function public.waitlist_position(p_registration public.event_registrations)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_registration.status = 'waitlisted' then (
    select count(*)::integer + 1
    from public.event_registrations w
    where w.event_id = p_registration.event_id
      and w.status = 'waitlisted'
      and (w.created_at, w.id) < (p_registration.created_at, p_registration.id)
  ) end;
$$;
revoke all on function public.waitlist_position(public.event_registrations) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Member RPCs (own session)
-- ---------------------------------------------------------------------------

-- Register the signed-in member. Confirmed while there is space, otherwise
-- waitlisted. Idempotent: registering again reports the current state.
create or replace function public.register_for_event(p_event_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_event public.events%rowtype;
  v_reg public.event_registrations%rowtype;
  v_confirmed integer;
  v_promoted integer := 0;
begin
  if v_user is null then
    return json_build_object('status', 'not_authenticated');
  end if;

  -- Serialise sign-ups per event so the capacity check can't be raced.
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null or public.event_is_over(v_event) then
    return json_build_object('status', 'closed');
  end if;

  if not exists (select 1 from public.profiles where id = v_user) then
    return json_build_object('status', 'no_profile');
  end if;

  select * into v_reg
  from public.event_registrations
  where event_id = p_event_id and profile_id = v_user;

  if v_reg.id is null then
    -- Free spots go to people already waiting before any newcomer.
    v_promoted := public.promote_waitlist(p_event_id);

    select count(*) into v_confirmed
    from public.event_registrations
    where event_id = p_event_id and status = 'confirmed';

    insert into public.event_registrations (event_id, profile_id, status)
    values (
      p_event_id,
      v_user,
      case when v_event.capacity is null or v_confirmed < v_event.capacity
        then 'confirmed' else 'waitlisted' end
    )
    returning * into v_reg;
  end if;

  return json_build_object(
    'status', case when v_reg.status = 'confirmed' then 'registered' else 'waitlisted' end,
    'position', public.waitlist_position(v_reg),
    'promoted', v_promoted
  );
end;
$$;
revoke all on function public.register_for_event(uuid) from public, anon, authenticated;
grant execute on function public.register_for_event(uuid) to authenticated;

-- Cancel the signed-in member's own registration (upcoming events only).
-- A freed confirmed spot goes to the first person on the waitlist.
-- Idempotent: cancelling nothing reports "unregistered".
create or replace function public.cancel_registration(p_event_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_event public.events%rowtype;
  v_status text;
begin
  if v_user is null then
    return json_build_object('status', 'not_authenticated');
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null or public.event_is_over(v_event) then
    return json_build_object('status', 'closed');
  end if;

  delete from public.event_registrations
  where event_id = p_event_id and profile_id = v_user
  returning status into v_status;

  if v_status = 'confirmed' then
    perform public.promote_waitlist(p_event_id);
  end if;

  return json_build_object('status', 'unregistered');
end;
$$;
revoke all on function public.cancel_registration(uuid) from public, anon, authenticated;
grant execute on function public.cancel_registration(uuid) to authenticated;

-- The signed-in member's registrations among the given events, with their
-- waitlist position.
create or replace function public.get_my_registrations(p_event_ids uuid[])
returns table (event_id uuid, status text, waitlist_position integer)
language sql
stable
security definer
set search_path = ''
as $$
  select r.event_id, r.status, public.waitlist_position(r)
  from public.event_registrations r
  where r.profile_id = auth.uid()
    and r.event_id = any (p_event_ids[1:200]);
$$;
revoke all on function public.get_my_registrations(uuid[]) from public, anon, authenticated;
grant execute on function public.get_my_registrations(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Public availability (no names): capacity + confirmed/waitlist counts
-- ---------------------------------------------------------------------------
create or replace function public.get_event_availability(p_event_ids uuid[])
returns table (event_id uuid, capacity integer, confirmed integer, waitlisted integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    e.id,
    e.capacity,
    (select count(*) from public.event_registrations r
      where r.event_id = e.id and r.status = 'confirmed')::integer,
    (select count(*) from public.event_registrations r
      where r.event_id = e.id and r.status = 'waitlisted')::integer
  from public.events e
  where e.id = any (p_event_ids[1:200]);
$$;
revoke all on function public.get_event_availability(uuid[]) from public, anon, authenticated;
grant execute on function public.get_event_availability(uuid[]) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Admin RPCs (service role only; the app checks requireAdmin() first and
--    passes the admin's user id for the audit columns)
-- ---------------------------------------------------------------------------

-- Register a member for an upcoming event. Respects capacity (→ waitlist)
-- unless p_confirm forces a confirmed spot.
create or replace function public.admin_register_member(
  p_event_id uuid,
  p_profile_id uuid,
  p_admin_id uuid,
  p_confirm boolean default false
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_reg public.event_registrations%rowtype;
  v_confirmed integer;
  v_promoted integer := 0;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null then
    return json_build_object('status', 'not_found');
  end if;
  if public.event_is_over(v_event) then
    return json_build_object('status', 'closed');
  end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    return json_build_object('status', 'no_profile');
  end if;

  select * into v_reg
  from public.event_registrations
  where event_id = p_event_id and profile_id = p_profile_id;
  if v_reg.id is not null then
    return json_build_object('status', 'already_registered', 'registration_status', v_reg.status);
  end if;

  if not p_confirm then
    v_promoted := public.promote_waitlist(p_event_id);
  end if;

  select count(*) into v_confirmed
  from public.event_registrations
  where event_id = p_event_id and status = 'confirmed';

  insert into public.event_registrations (event_id, profile_id, status, added_by)
  values (
    p_event_id,
    p_profile_id,
    case when p_confirm or v_event.capacity is null or v_confirmed < v_event.capacity
      then 'confirmed' else 'waitlisted' end,
    p_admin_id
  )
  returning * into v_reg;

  return json_build_object(
    'status', 'registered',
    'registration_status', v_reg.status,
    'position', public.waitlist_position(v_reg),
    'promoted', v_promoted
  );
end;
$$;
revoke all on function public.admin_register_member(uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_register_member(uuid, uuid, uuid, boolean) to service_role;

-- Remove a member's registration (any time). A freed confirmed spot on an
-- upcoming event goes to the waitlist.
create or replace function public.admin_cancel_registration(p_event_id uuid, p_profile_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_promoted integer := 0;
begin
  perform 1 from public.events where id = p_event_id for update;

  delete from public.event_registrations
  where event_id = p_event_id and profile_id = p_profile_id
  returning status into v_status;

  if v_status is null then
    return json_build_object('status', 'not_registered');
  end if;
  if v_status = 'confirmed' then
    v_promoted := public.promote_waitlist(p_event_id);
  end if;
  return json_build_object('status', 'cancelled', 'promoted', v_promoted);
end;
$$;
revoke all on function public.admin_cancel_registration(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_cancel_registration(uuid, uuid) to service_role;

-- Move a registration between confirmed and waitlisted by hand (overrides
-- capacity). Does not auto-promote anyone else.
create or replace function public.admin_set_registration_status(
  p_event_id uuid,
  p_profile_id uuid,
  p_status text
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_status not in ('confirmed', 'waitlisted') then
    return json_build_object('status', 'invalid');
  end if;

  -- Same lock order as every other writer: event row, then registrations.
  perform 1 from public.events where id = p_event_id for update;

  update public.event_registrations
  set status = p_status,
      promoted_at = case when p_status = 'confirmed' and status = 'waitlisted' then now() else promoted_at end,
      promotion_notified_at = case when p_status = 'waitlisted' then null else promotion_notified_at end
  where event_id = p_event_id and profile_id = p_profile_id
  returning id into v_id;

  if v_id is null then
    return json_build_object('status', 'not_registered');
  end if;
  return json_build_object('status', 'updated', 'registration_status', p_status);
end;
$$;
revoke all on function public.admin_set_registration_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_registration_status(uuid, uuid, text) to service_role;

-- Check a member in by hand: attendance + points in one transaction, priced
-- like the QR check-in. Allowed from the event day on (also after the event,
-- to fix a forgotten check-in). Idempotent.
create or replace function public.admin_check_in(p_event_id uuid, p_profile_id uuid, p_admin_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_attendance_id uuid;
  v_points integer;
begin
  select * into v_event from public.events where id = p_event_id;
  if v_event.id is null then
    return json_build_object('status', 'not_found');
  end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    return json_build_object('status', 'no_profile');
  end if;
  if (now() at time zone 'Europe/Berlin')::date < v_event.event_date then
    return json_build_object('status', 'not_started');
  end if;

  insert into public.event_attendance (event_id, profile_id, checked_in_by)
  values (p_event_id, p_profile_id, p_admin_id)
  on conflict (event_id, profile_id) do nothing
  returning id into v_attendance_id;

  if v_attendance_id is null then
    return json_build_object('status', 'already_checked_in');
  end if;

  select points into v_points
  from public.score_actions
  where key = 'event_attendance' and is_active;

  if v_points is not null then
    insert into public.score_entries (profile_id, action_key, points, event_id, created_by)
    values (p_profile_id, 'event_attendance', v_points, p_event_id, p_admin_id);
  end if;

  return json_build_object('status', 'checked_in', 'points', coalesce(v_points, 0));
end;
$$;
revoke all on function public.admin_check_in(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_check_in(uuid, uuid, uuid) to service_role;

-- Undo a check-in (QR or manual): removes the attendance row and the points
-- it earned, in one transaction.
create or replace function public.admin_undo_check_in(p_event_id uuid, p_profile_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attendance_id uuid;
  v_points integer;
begin
  delete from public.event_attendance
  where event_id = p_event_id and profile_id = p_profile_id
  returning id into v_attendance_id;

  if v_attendance_id is null then
    return json_build_object('status', 'not_checked_in');
  end if;

  with removed as (
    delete from public.score_entries
    where profile_id = p_profile_id
      and event_id = p_event_id
      and action_key = 'event_attendance'
    returning points
  )
  select coalesce(sum(points), 0)::integer into v_points from removed;

  return json_build_object('status', 'undone', 'points_removed', v_points);
end;
$$;
revoke all on function public.admin_undo_check_in(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_undo_check_in(uuid, uuid) to service_role;

-- Award (positive) or deduct (negative) points with a reason.
create or replace function public.admin_adjust_points(
  p_profile_id uuid,
  p_points integer,
  p_note text,
  p_admin_id uuid
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if p_points is null or p_points = 0 or abs(p_points) > 10000 then
    return json_build_object('status', 'invalid_points');
  end if;
  if v_note is null or length(v_note) > 300 then
    return json_build_object('status', 'invalid_note');
  end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then
    return json_build_object('status', 'no_profile');
  end if;

  insert into public.score_entries (profile_id, action_key, points, note, created_by)
  values (p_profile_id, 'admin_adjustment', p_points, v_note, p_admin_id)
  returning id into v_id;

  return json_build_object('status', 'adjusted', 'id', v_id, 'points', p_points);
end;
$$;
revoke all on function public.admin_adjust_points(uuid, integer, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_adjust_points(uuid, integer, text, uuid) to service_role;

-- One row per member for the admin members list: real email (Strava
-- placeholders hidden), sign-in facts and activity totals. PostgREST can
-- filter, sort and page the result (rpc + .or/.order/.range).
create or replace function public.admin_members()
returns table (
  id uuid,
  first_name text,
  last_name text,
  avatar_url text,
  city text,
  country text,
  created_at timestamptz,
  leaderboard_opt_out boolean,
  strava_athlete_id bigint,
  email text,
  last_sign_in_at timestamptz,
  banned_until timestamptz,
  is_admin boolean,
  total_points integer,
  registrations integer,
  check_ins integer,
  last_check_in_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.first_name,
    p.last_name,
    p.avatar_url,
    p.city,
    p.country,
    p.created_at,
    p.leaderboard_opt_out,
    p.strava_athlete_id,
    case when u.email ilike '%@strava.yasrise.run' then null else u.email::text end,
    u.last_sign_in_at,
    u.banned_until,
    -- Same seat rule as requireAdmin()/is_admin() (0015): linked athlete, or
    -- the seat email on a confirmed address.
    exists (
      select 1 from public.admins s
      where (s.strava_athlete_id is not null and s.strava_athlete_id = p.strava_athlete_id)
         or (u.email is not null and u.email_confirmed_at is not null
             and lower(s.email) = lower(u.email))
    ),
    coalesce((select sum(se.points) from public.score_entries se where se.profile_id = p.id), 0)::integer,
    (select count(*) from public.event_registrations r where r.profile_id = p.id)::integer,
    (select count(*) from public.event_attendance a where a.profile_id = p.id)::integer,
    (select max(a.checked_in_at) from public.event_attendance a where a.profile_id = p.id)
  from public.profiles p
  left join auth.users u on u.id = p.id;
$$;
revoke all on function public.admin_members() from public, anon, authenticated;
grant execute on function public.admin_members() to service_role;

-- ---------------------------------------------------------------------------
-- 8. Admin counts view
-- ---------------------------------------------------------------------------
create or replace view public.event_participant_counts
with (security_invoker = true) as
select
  e.id as event_id,
  e.capacity,
  (select count(*) from public.event_registrations r
    where r.event_id = e.id and r.status = 'confirmed')::integer as registered,
  (select count(*) from public.event_registrations r
    where r.event_id = e.id and r.status = 'waitlisted')::integer as waitlisted,
  (select count(*) from public.event_attendance a
    where a.event_id = e.id)::integer as checked_in
from public.events e;
-- Read-only for everyone: the view is auto-updatable, so a write through it
-- would change (or cascade-delete) events — take the default ALL away.
revoke all on public.event_participant_counts from anon, authenticated, service_role;
grant select on public.event_participant_counts to service_role;

-- ---------------------------------------------------------------------------
-- 9. Weekly copies carry the capacity (explicit column list — see 0007)
-- ---------------------------------------------------------------------------
create or replace function public.maintain_event_lifecycle()
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  -- How many upcoming dates every weekly series keeps open.
  c_horizon constant int := 6;
  v_today date := (now() at time zone 'Europe/Berlin')::date;
  v_series text;
  v_last public.events%rowtype;
  v_upcoming int;
  v_new_slug text;
  v_new_id uuid;
begin
  -- 1. Dates that are over become past.
  update public.events
  set is_past = true, updated_at = now()
  where not is_past
    and v_today > coalesce(end_date, event_date);

  -- 2. Top every weekly series up to c_horizon upcoming dates.
  for v_series in
    select distinct series_slug from public.events where series_slug is not null
  loop
    select * into v_last
    from public.events
    where series_slug = v_series
    order by event_date desc
    limit 1;

    continue when v_last.recurrence is distinct from 'weekly';

    select count(*) into v_upcoming
    from public.events
    where series_slug = v_series and not is_past;

    while v_upcoming < c_horizon loop
      v_last.event_date := v_last.event_date + 7;
      v_last.end_date := v_last.end_date + 7;
      v_new_slug := left(v_series, 150) || '-' || to_char(v_last.event_date, 'YYYYMMDD');

      if not exists (select 1 from public.events e where e.slug = v_new_slug) then
        insert into public.events (
          slug, series_slug, title, excerpt, cover, event_date, end_date,
          location, city, category, registration_url, body, is_past, recurrence,
          start_time, duration_minutes, meeting_point, finish_point,
          distance_km, elevation_gain_m, route_notes, what_to_bring, coach_tips,
          route_gpx_path, route_line, overview, gallery, capacity
        ) values (
          v_new_slug, v_series, v_last.title, v_last.excerpt, v_last.cover,
          v_last.event_date, v_last.end_date,
          v_last.location, v_last.city, v_last.category,
          v_last.registration_url, v_last.body,
          v_today > coalesce(v_last.end_date, v_last.event_date), 'weekly',
          v_last.start_time, v_last.duration_minutes, v_last.meeting_point,
          v_last.finish_point, v_last.distance_km, v_last.elevation_gain_m,
          v_last.route_notes, v_last.what_to_bring, v_last.coach_tips,
          v_last.route_gpx_path, v_last.route_line, v_last.overview,
          v_last.gallery, v_last.capacity
        )
        returning id into v_new_id;

        insert into public.event_checkin_tokens (event_id) values (v_new_id);
      end if;

      -- A date far in the past (series revived after a break) doesn't count.
      if v_today <= coalesce(v_last.end_date, v_last.event_date) then
        v_upcoming := v_upcoming + 1;
      end if;
    end loop;
  end loop;
end;
$function$;

revoke all on function public.maintain_event_lifecycle() from public, anon, authenticated;
