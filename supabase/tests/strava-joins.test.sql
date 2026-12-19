-- Database tests: 0021's Strava joins (opt-in, strava_apply_join, who may
-- call what). Run with `pnpm test:db`.
--
-- SAFE ON THE LIVE DATABASE: one DO block that always ends by raising an
-- exception, so every row it creates is rolled back. It borrows the ids of
-- two existing profiles that hold no admin seat.

do $test$
declare
  v_log text := '';
  v_fail integer := 0;
  v_ok boolean;
  a uuid;
  b uuid;
  ev uuid;
  ev_full uuid;
  ev_past uuid;
  r json;
  n integer;
  t text;
  v_ids uuid[];
begin
  select array_agg(p.id order by p.created_at, p.id) into v_ids
  from public.profiles p
  left join auth.users u on u.id = p.id
  where not exists (
    select 1 from public.admins s
    where (s.strava_athlete_id is not null and s.strava_athlete_id = p.strava_athlete_id)
       or (u.email is not null and lower(s.email) = lower(u.email))
  );
  a := v_ids[1];
  b := v_ids[2];
  if b is null then
    raise exception 'TESTS SKIPPED: need at least two profiles';
  end if;

  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category, registration_url)
  values ('zz-db-test-strava', 'DB test Strava', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date + 10, 'L', 'C', 'training',
          'https://www.strava.com/clubs/1/group_events/123')
  returning id into ev;
  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category, capacity)
  values ('zz-db-test-strava-full', 'DB test full', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date + 10, 'L', 'C', 'training', 1)
  returning id into ev_full;
  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category, is_past)
  values ('zz-db-test-strava-past', 'DB test past', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date - 3, 'L', 'C', 'training', true)
  returning id into ev_past;

  -- Without consent, nothing happens.
  r := public.strava_apply_join(a, ev, true);
  v_ok := r->>'status' = 'not_enabled';
  v_log := v_log || format(E'\n%s no consent -> not_enabled (%s)', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  insert into public.strava_join_sync (profile_id) values (a), (b);

  -- A first join registers, via Strava.
  r := public.strava_apply_join(a, ev, true);
  select count(*) into n from public.event_registrations
  where event_id = ev and profile_id = a and via_strava and status = 'confirmed';
  v_ok := r->>'status' = 'registered' and n = 1;
  v_log := v_log || format(E'\n%s join on Strava registers here (%s)', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  -- The same join again changes nothing.
  r := public.strava_apply_join(a, ev, true);
  v_ok := r->>'status' = 'unchanged';
  v_log := v_log || format(E'\n%s same join again -> unchanged', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- Cancelled here while still joined on Strava: stays cancelled.
  delete from public.event_registrations where event_id = ev and profile_id = a;
  r := public.strava_apply_join(a, ev, true);
  select count(*) into n from public.event_registrations where event_id = ev and profile_id = a;
  v_ok := r->>'status' = 'unchanged' and n = 0;
  v_log := v_log || format(E'\n%s a cancellation here sticks while joined on Strava', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- Leaving on Strava, then joining again, registers again.
  r := public.strava_apply_join(a, ev, false);
  v_ok := r->>'status' = 'left';
  r := public.strava_apply_join(a, ev, true);
  v_ok := v_ok and r->>'status' = 'registered';
  v_log := v_log || format(E'\n%s leave then join again on Strava -> registered (%s)', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  -- Leaving on Strava cancels a registration that came from Strava.
  r := public.strava_apply_join(a, ev, false);
  select count(*) into n from public.event_registrations where event_id = ev and profile_id = a;
  v_ok := r->>'status' = 'cancelled' and n = 0;
  v_log := v_log || format(E'\n%s leaving on Strava cancels the Strava registration (%s)', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  -- Registered here first: a Strava join keeps it, and leaving Strava doesn't cancel it.
  insert into public.event_registrations (event_id, profile_id) values (ev, b);
  r := public.strava_apply_join(b, ev, true);
  v_ok := r->>'status' = 'already_registered';
  r := public.strava_apply_join(b, ev, false);
  select count(*) into n from public.event_registrations where event_id = ev and profile_id = b and not via_strava;
  v_ok := v_ok and r->>'status' = 'left' and n = 1;
  v_log := v_log || format(E'\n%s a registration made here survives leaving on Strava', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- Full event: the Strava join waits on the waitlist; the spot freed by a
  -- Strava leave goes to it.
  r := public.strava_apply_join(a, ev_full, true);
  v_ok := r->>'status' = 'registered';
  r := public.strava_apply_join(b, ev_full, true);
  v_ok := v_ok and r->>'status' = 'waitlisted' and (r->>'position')::int = 1;
  r := public.strava_apply_join(a, ev_full, false);
  select status into t from public.event_registrations where event_id = ev_full and profile_id = b;
  v_ok := v_ok and r->>'status' = 'cancelled' and (r->>'promoted')::int = 1 and t = 'confirmed';
  v_log := v_log || format(E'\n%s capacity: waitlisted, then moved up when the spot frees (%s)', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  -- Events that are over are closed.
  r := public.strava_apply_join(a, ev_past, true);
  v_ok := r->>'status' = 'closed';
  v_log := v_log || format(E'\n%s over events are closed', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- The sweep job drops the joins of events that are over.
  insert into public.strava_event_joins (profile_id, event_id) values (a, ev_past);
  perform public.request_strava_join_sweep();
  select count(*) into n from public.strava_event_joins where event_id = ev_past;
  v_ok := n = 0;
  v_log := v_log || format(E'\n%s the job drops joins of over events', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- Members: turning it off forgets their joins; their own state reads back.
  insert into public.strava_event_joins (profile_id, event_id) values (a, ev);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.set_strava_join_sync(false);
  reset role;
  select count(*) into n from public.strava_event_joins where profile_id = a;
  v_ok := r->>'status' = 'disabled' and n = 0
    and not exists (select 1 from public.strava_join_sync where profile_id = a);
  set local role authenticated;
  r := public.get_my_strava_join_sync();
  reset role;
  v_ok := v_ok and (r->>'enabled')::boolean = false;
  v_log := v_log || format(E'\n%s a member turns it off and reads it back (%s)', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  -- Members cannot call the write path or read the private tables.
  begin
    set local role authenticated;
    perform public.strava_apply_join(a, ev, true);
    reset role;
    v_ok := false;
  exception when insufficient_privilege then
    reset role;
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s members cannot call strava_apply_join', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  begin
    set local role authenticated;
    perform 1 from public.strava_event_joins;
    reset role;
    v_ok := false;
  exception when insufficient_privilege then
    reset role;
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s members cannot read strava_event_joins', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  begin
    set local role anon;
    perform public.strava_joins_cron_ok('x');
    reset role;
    v_ok := false;
  exception when insufficient_privilege then
    reset role;
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s visitors cannot test the cron secret', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  v_ok := not public.strava_joins_cron_ok('short') and not public.strava_joins_cron_ok(null);
  v_log := v_log || format(E'\n%s short or empty cron tokens are refused', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  if v_fail = 0 then
    raise exception 'TESTS PASSED (rolled back)%', v_log;
  else
    raise exception 'TESTS FAILED: % failing (rolled back)%', v_fail, v_log;
  end if;
end
$test$;
