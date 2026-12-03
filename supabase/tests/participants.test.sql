-- Database tests: registrations, capacity + waitlist, admin participant and
-- member RPCs, and who may call what. Run with `pnpm test:db`.
--
-- SAFE ON THE LIVE DATABASE: the whole run is one DO block that always ends
-- by raising an exception, so every row it creates is rolled back. The
-- exception message carries the report (TESTS PASSED / TESTS FAILED + log).
-- It needs at least three profiles to exist (it borrows their ids).

do $test$
declare
  v_log text := '';
  v_fail integer := 0;
  a uuid;
  b uuid;
  c uuid;
  v_admin uuid;
  ev uuid;
  ev_today uuid;
  ev_past uuid;
  v_ev2 uuid;
  ev3 uuid;
  ev4 uuid;
  r json;
  n integer;
  t text;
  v_points integer;
  v_ok boolean;
  v_ids uuid[];
begin
  -- Borrow three members who hold no admin seat (admins can read every row).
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
  c := v_ids[3];
  v_admin := a;
  if c is null then
    raise exception 'TESTS SKIPPED: need at least three profiles';
  end if;

  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category, capacity)
  values ('zz-db-test-capacity', 'DB test', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date + 10, 'L', 'C', 'training', 1)
  returning id into ev;
  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category)
  values ('zz-db-test-today', 'DB test today', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date, 'L', 'C', 'training')
  returning id into ev_today;
  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category, is_past)
  values ('zz-db-test-past', 'DB test past', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date - 3, 'L', 'C', 'training', true)
  returning id into ev_past;

  -- ------------------------------------------------------------------
  -- Members: register / waitlist / cancel / promote (own session)
  -- ------------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.register_for_event(ev);
  reset role;
  v_ok := r->>'status' = 'registered';
  v_log := v_log || format(E'\n%s member A registers (capacity 1) -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.register_for_event(ev);
  reset role;
  v_ok := r->>'status' = 'waitlisted' and (r->>'position')::int = 1;
  v_log := v_log || format(E'\n%s member B goes on the waitlist #1 -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  set local role authenticated;
  r := public.register_for_event(ev);
  reset role;
  v_ok := r->>'status' = 'waitlisted' and (r->>'position')::int = 1;
  v_log := v_log || format(E'\n%s registering twice is idempotent -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.register_for_event(ev);
  select g.waitlist_position into n from public.get_my_registrations(array[ev]) g;
  reset role;
  v_ok := r->>'status' = 'waitlisted' and (r->>'position')::int = 2 and n = 2;
  v_log := v_log || format(E'\n%s member C is #2, get_my_registrations agrees (%s) -> %s', case when v_ok then 'ok  ' else 'FAIL' end, n, r);
  v_fail := v_fail + (not v_ok)::int;

  -- A member only sees their own rows.
  set local role authenticated;
  select count(*) into n from public.event_registrations where event_id = ev;
  reset role;
  v_ok := n = 1;
  v_log := v_log || format(E'\n%s RLS: member C sees only their own registration (%s rows)', case when v_ok then 'ok  ' else 'FAIL' end, n);
  v_fail := v_fail + (not v_ok)::int;

  -- A cancels → B is promoted, C moves up to #1.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.cancel_registration(ev);
  reset role;
  select status into t from public.event_registrations where event_id = ev and profile_id = b;
  select public.waitlist_position(x) into n from public.event_registrations x where event_id = ev and profile_id = c;
  v_ok := r->>'status' = 'unregistered' and t = 'confirmed' and n = 1
    and coalesce((r->>'promoted')::int, 1) = 1 -- reported since 0017
    and exists (select 1 from public.event_registrations where event_id = ev and profile_id = b and promoted_at is not null and promotion_notified_at is null);
  v_log := v_log || format(E'\n%s A cancels -> B promoted (%s), C now #%s', case when v_ok then 'ok  ' else 'FAIL' end, t, n);
  v_fail := v_fail + (not v_ok)::int;

  -- Past events are closed.
  set local role authenticated;
  r := public.register_for_event(ev_past);
  reset role;
  v_ok := r->>'status' = 'closed';
  v_log := v_log || format(E'\n%s registering for a past event is closed -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  -- Anonymous callers: availability yes, registering no.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  select g.capacity, g.confirmed, g.waitlisted into n, v_points, t
  from public.get_event_availability(array[ev]) g;
  reset role;
  begin
    set local role anon;
    r := public.register_for_event(ev);
    reset role;
    v_ok := false;
  exception when insufficient_privilege then
    v_ok := true;
  end;
  v_ok := v_ok and n = 1 and v_points = 1 and t = '1';
  v_log := v_log || format(E'\n%s anon: register denied; availability cap %s / confirmed %s / waitlisted %s', case when v_ok then 'ok  ' else 'FAIL' end, n, v_points, t);
  v_fail := v_fail + (not v_ok)::int;

  -- Who may call the admin functions / read admin views: nobody but the service role.
  foreach t in array array[
    'select public.admin_members()',
    'select public.promote_waitlist(gen_random_uuid())',
    format('select public.admin_check_in(%L, %L, %L)', ev_today, a, a),
    format('select public.admin_undo_check_in(%L, %L)', ev_today, a),
    format('select public.admin_register_member(%L, %L, %L, true)', ev, a, a),
    format('select public.admin_cancel_registration(%L, %L)', ev, b),
    format('select public.admin_set_registration_status(%L, %L, %L)', ev, c, 'confirmed'),
    format('select public.admin_adjust_points(%L, 5, %L, %L)', a, 'x', a),
    'select * from public.event_participant_counts',
    'select * from public.event_messages',
    format('insert into public.event_registrations (event_id, profile_id, status) values (%L, %L, %L)', ev, c, 'confirmed')
  ] loop
    foreach v_ok in array array[true, false] loop  -- true = anon, false = authenticated
      begin
        if v_ok then
          set local role anon;
        else
          perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
          set local role authenticated;
        end if;
        execute t;
        reset role;
        v_fail := v_fail + 1;
        v_log := v_log || format(E'\nFAIL %s was allowed to run: %s', case when v_ok then 'anon' else 'member' end, t);
      exception when insufficient_privilege then
        reset role;
      end;
    end loop;
  end loop;
  v_log := v_log || E'\nok   admin RPCs, admin views and status-setting inserts are denied to anon + members';

  -- The legacy direct insert (until 0016) can never skip capacity.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    set local role authenticated;
    insert into public.event_registrations (event_id, profile_id) values (ev, a);
    reset role;
    v_ok := false;
  exception when insufficient_privilege then
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s direct insert into an event with a capacity is refused', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- ------------------------------------------------------------------
  -- Admin RPCs (service role)
  -- ------------------------------------------------------------------
  set local role service_role;

  r := public.admin_register_member(ev, a, v_admin, false);
  v_ok := r->>'registration_status' = 'waitlisted';
  v_log := v_log || format(E'\n%s admin adds A to a full event -> waitlisted %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_register_member(ev, a, v_admin, false);
  v_ok := r->>'status' = 'already_registered';
  v_log := v_log || format(E'\n%s adding again -> already_registered', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_set_registration_status(ev, a, 'confirmed');
  select count(*) into n from public.event_registrations where event_id = ev and status = 'confirmed';
  v_ok := r->>'status' = 'updated' and n = 2
    and exists (select 1 from public.event_registrations where event_id = ev and profile_id = a and added_by = v_admin);
  v_log := v_log || format(E'\n%s admin confirms A over capacity (confirmed now %s, added_by set)', case when v_ok then 'ok  ' else 'FAIL' end, n);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_cancel_registration(ev, b);
  select count(*) into n from public.event_registrations where event_id = ev and status = 'confirmed';
  v_ok := r->>'status' = 'cancelled' and (r->>'promoted')::int = 0 and n = 1;
  v_log := v_log || format(E'\n%s admin removes B; still at/over capacity so nobody promoted %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  update public.events set capacity = 5 where id = ev;
  n := public.promote_waitlist(ev);
  v_ok := n = 1 and not exists (select 1 from public.event_registrations where event_id = ev and status = 'waitlisted');
  v_log := v_log || format(E'\n%s raising capacity + promote_waitlist moves C up (%s moved)', case when v_ok then 'ok  ' else 'FAIL' end, n);
  v_fail := v_fail + (not v_ok)::int;

  -- 0019: "Move to waitlist" = back of the queue, freed spot to the next in
  -- line, refused when it would be undone at once.
  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category, capacity)
  values ('zz-db-test-moves', 'DB test moves', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date + 12, 'L', 'C', 'training', 1)
  returning id into ev3;
  perform public.admin_register_member(ev3, a, v_admin, false);
  perform public.admin_register_member(ev3, b, v_admin, true);  -- over capacity by hand
  perform public.admin_register_member(ev3, c, v_admin, false); -- waitlist #1
  r := public.admin_set_registration_status(ev3, a, 'waitlisted');
  v_ok := r->>'status' = 'updated' and (r->>'promoted')::int = 0
    and (select public.waitlist_position(x) from public.event_registrations x where x.event_id = ev3 and x.profile_id = a) = 2
    and (select public.waitlist_position(x) from public.event_registrations x where x.event_id = ev3 and x.profile_id = c) = 1;
  v_log := v_log || format(E'\n%s moving A (signed up first) to the waitlist puts A behind C %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_set_registration_status(ev3, b, 'waitlisted');
  v_ok := r->>'status' = 'updated' and (r->>'promoted')::int = 1
    and exists (select 1 from public.event_registrations where event_id = ev3 and profile_id = c and status = 'confirmed' and promoted_at is not null)
    and (select public.waitlist_position(x) from public.event_registrations x where x.event_id = ev3 and x.profile_id = b) = 2;
  v_log := v_log || format(E'\n%s moving B frees the spot for C (waited longest), B queues last %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  update public.events set capacity = 5 where id = ev3;
  r := public.admin_set_registration_status(ev3, c, 'waitlisted');
  v_ok := r->>'status' = 'has_room'
    and exists (select 1 from public.event_registrations where event_id = ev3 and profile_id = c and status = 'confirmed');
  v_log := v_log || format(E'\n%s a move that would be undone at once is refused -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category)
  values ('zz-db-test-unlimited', 'DB test unlimited', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date + 12, 'L', 'C', 'training')
  returning id into ev4;
  perform public.admin_register_member(ev4, a, v_admin, false);
  r := public.admin_set_registration_status(ev4, a, 'waitlisted');
  v_ok := r->>'status' = 'unlimited'
    and exists (select 1 from public.event_registrations where event_id = ev4 and profile_id = a and status = 'confirmed');
  v_log := v_log || format(E'\n%s no waitlist moves on an event without a capacity -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  -- 0019: a new date re-arms the day-before reminder; other edits don't.
  update public.event_registrations set reminder_sent_at = now() where event_id = ev3;
  update public.events set title = 'DB test moves (renamed)' where id = ev3;
  select count(*) into n from public.event_registrations where event_id = ev3 and reminder_sent_at is not null;
  update public.events set event_date = event_date + 7 where id = ev3;
  v_ok := n = 3 and not exists (select 1 from public.event_registrations where event_id = ev3 and reminder_sent_at is not null);
  v_log := v_log || format(E'\n%s rescheduling clears reminder_sent_at (kept on a rename: %s of 3)', case when v_ok then 'ok  ' else 'FAIL' end, n);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_register_member(ev_past, a, v_admin, true);
  v_ok := r->>'status' = 'closed';
  v_log := v_log || format(E'\n%s admin cannot register for a past event -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_check_in(ev, a, v_admin);
  v_ok := r->>'status' = 'not_started';
  v_log := v_log || format(E'\n%s check-in before the event day -> not_started', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  select points into v_points from public.score_actions where key = 'event_attendance' and is_active;
  r := public.admin_check_in(ev_today, b, v_admin);
  v_ok := r->>'status' = 'checked_in' and (r->>'points')::int = coalesce(v_points, 0)
    and exists (select 1 from public.event_attendance where event_id = ev_today and profile_id = b and checked_in_by = v_admin)
    and (v_points is null or exists (select 1 from public.score_entries where event_id = ev_today and profile_id = b and created_by = v_admin));
  v_log := v_log || format(E'\n%s manual check-in today awards %s pts and records the admin', case when v_ok then 'ok  ' else 'FAIL' end, v_points);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_check_in(ev_today, b, v_admin);
  v_ok := r->>'status' = 'already_checked_in';
  v_log := v_log || format(E'\n%s second check-in -> already_checked_in', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_check_in(ev_past, c, v_admin);
  v_ok := r->>'status' = 'checked_in';
  v_log := v_log || format(E'\n%s retroactive check-in on a past event works', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_undo_check_in(ev_today, b);
  v_ok := r->>'status' = 'undone' and (r->>'points_removed')::int = coalesce(v_points, 0)
    and not exists (select 1 from public.event_attendance where event_id = ev_today and profile_id = b)
    and not exists (select 1 from public.score_entries where event_id = ev_today and profile_id = b);
  v_log := v_log || format(E'\n%s undo removes the check-in and its points -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_undo_check_in(ev_today, b);
  v_ok := r->>'status' = 'not_checked_in';
  v_log := v_log || format(E'\n%s undo twice -> not_checked_in', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  r := public.admin_adjust_points(c, 7, 'Volunteered at the water station', v_admin);
  v_ok := r->>'status' = 'adjusted';
  r := public.admin_adjust_points(c, -2, 'Correction', v_admin);
  v_ok := v_ok and r->>'status' = 'adjusted';
  v_log := v_log || format(E'\n%s two adjustments for one member (+7, -2) both stored', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  v_ok := public.admin_adjust_points(c, 0, 'x', v_admin)->>'status' = 'invalid_points'
    and public.admin_adjust_points(c, 3, '  ', v_admin)->>'status' = 'invalid_note'
    and public.admin_adjust_points(gen_random_uuid(), 3, 'x', v_admin)->>'status' = 'no_profile';
  v_log := v_log || format(E'\n%s adjustments validate points, note and member', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- One-time actions stay one-time.
  begin
    insert into public.score_entries (profile_id, action_key, points) values (c, 'zz_once', 1);
    v_ok := false;
  exception
    when foreign_key_violation then v_ok := true; -- unknown action key is rejected anyway
  end;
  insert into public.score_actions (key, points, description) values ('zz_once', 1, 'test');
  insert into public.score_entries (profile_id, action_key, points) values (c, 'zz_once', 1);
  begin
    insert into public.score_entries (profile_id, action_key, points) values (c, 'zz_once', 1);
    v_ok := false;
  exception when unique_violation then
    v_ok := v_ok and true;
  end;
  v_log := v_log || format(E'\n%s one-time actions still refuse a second entry', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  select count(*) into n from public.admin_members();
  v_ok := n = (select count(*) from public.profiles)
    and not exists (select 1 from public.admin_members() m where m.email ilike '%@strava.yasrise.run');
  v_log := v_log || format(E'\n%s admin_members lists every member (%s), Strava placeholders hidden', case when v_ok then 'ok  ' else 'FAIL' end, n);
  v_fail := v_fail + (not v_ok)::int;

  select m.total_points into n from public.admin_members() m where m.id = c;
  v_ok := n = (select coalesce(sum(points), 0) from public.score_entries where profile_id = c);
  v_log := v_log || format(E'\n%s admin_members totals match the ledger (%s pts)', case when v_ok then 'ok  ' else 'FAIL' end, n);
  v_fail := v_fail + (not v_ok)::int;

  select registered, waitlisted, checked_in into n, v_points, t
  from public.event_participant_counts where event_id = ev;
  v_ok := n = 2 and v_points = 0 and t = '0';
  v_log := v_log || format(E'\n%s event_participant_counts: %s confirmed, %s waitlisted, %s checked in', case when v_ok then 'ok  ' else 'FAIL' end, n, v_points, t);
  v_fail := v_fail + (not v_ok)::int;

  begin
    delete from public.event_participant_counts where event_id = ev;
    v_ok := false;
  exception when insufficient_privilege then
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s the counts view is read-only (no delete through it)', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  reset role;

  -- Free spots always go to the waitlist before a newcomer.
  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category, capacity)
  values ('zz-db-test-fifo', 'DB test fifo', 'x', '/x.jpg',
          (now() at time zone 'Europe/Berlin')::date + 10, 'L', 'C', 'training', 1)
  returning id into v_ev2;
  perform public.admin_register_member(v_ev2, a, v_admin, false);
  perform public.admin_register_member(v_ev2, b, v_admin, false);
  update public.events set capacity = 2 where id = v_ev2; -- plain update, no promote
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.register_for_event(v_ev2);
  reset role;
  v_ok := r->>'status' = 'waitlisted' and (r->>'promoted')::int = 1
    and exists (select 1 from public.event_registrations where event_id = v_ev2 and profile_id = b and status = 'confirmed' and promoted_at is not null);
  v_log := v_log || format(E'\n%s a freed spot goes to the waitlist before a newcomer -> %s', case when v_ok then 'ok  ' else 'FAIL' end, r);
  v_fail := v_fail + (not v_ok)::int;

  -- Deleting events keeps working when their attendance points become orphans.
  insert into public.events (slug, title, excerpt, cover, event_date, location, city, category, is_past)
  values ('zz-db-test-del1', 'DB test del', 'x', '/x.jpg', (now() at time zone 'Europe/Berlin')::date - 5, 'L', 'C', 'training', true),
         ('zz-db-test-del2', 'DB test del', 'x', '/x.jpg', (now() at time zone 'Europe/Berlin')::date - 6, 'L', 'C', 'training', true);
  perform public.admin_check_in(e.id, c, v_admin) from public.events e where e.slug in ('zz-db-test-del1', 'zz-db-test-del2');
  begin
    delete from public.events where slug = 'zz-db-test-del1';
    delete from public.events where slug = 'zz-db-test-del2';
    v_ok := true;
  exception when unique_violation then
    v_ok := false;
  end;
  v_log := v_log || format(E'\n%s two events a member attended can both be deleted', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- The ledger-only action can't be priced (0018).
  if exists (select 1 from pg_constraint where conname = 'score_actions_admin_adjustment_unpriced') then
    begin
      update public.score_actions set points = 5 where key = 'admin_adjustment';
      v_ok := false;
    exception when check_violation then
      v_ok := true;
    end;
    v_log := v_log || format(E'\n%s admin_adjustment cannot be given a price', case when v_ok then 'ok  ' else 'FAIL' end);
    v_fail := v_fail + (not v_ok)::int;
  end if;

  -- Weekly copies carry the capacity.
  update public.events
  set recurrence = 'weekly', capacity = 12
  where id = ev;
  perform public.maintain_event_lifecycle();
  select count(*) into n
  from public.events
  where series_slug = 'zz-db-test-capacity' and id <> ev and capacity = 12;
  v_ok := n >= 1;
  v_log := v_log || format(E'\n%s weekly copies carry capacity (%s copies)', case when v_ok then 'ok  ' else 'FAIL' end, n);
  v_fail := v_fail + (not v_ok)::int;

  if v_fail = 0 then
    raise exception 'TESTS PASSED (rolled back)%', v_log;
  else
    raise exception 'TESTS FAILED: % failing (rolled back)%', v_fail, v_log;
  end if;
end
$test$;
