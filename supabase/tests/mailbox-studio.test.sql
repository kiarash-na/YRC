-- Database tests: 0020's private tables (mailbox settings, reminders sent,
-- studio designs, the Instagram connection) and journal drafts. Run with
-- `pnpm test:db`.
--
-- SAFE ON THE LIVE DATABASE: one DO block that always ends by raising an
-- exception, so every row it creates is rolled back.

do $test$
declare
  v_log text := '';
  v_fail integer := 0;
  v_ok boolean;
  n integer;
begin
  insert into public.mail_settings (inbox, notify_email) values ('zz-test@yasrise.run', 'someone@example.com');
  insert into public.mail_notifications (email_id, inbox) values ('zz-test-email', 'zz-test@yasrise.run');
  insert into public.posts (slug, title, date, status) values ('zz-db-test-draft', 'Draft', current_date, 'draft');
  insert into public.posts (slug, title, date) values ('zz-db-test-live', 'Live', current_date);

  -- A reminder is recorded once per email.
  begin
    insert into public.mail_notifications (email_id, inbox) values ('zz-test-email', 'zz-test@yasrise.run');
    v_ok := false;
  exception when unique_violation then
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s one reminder per received email', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- A malformed reminder address is refused.
  begin
    update public.mail_settings set notify_email = 'not an email' where inbox = 'zz-test@yasrise.run';
    v_ok := false;
  exception when check_violation then
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s notify_email must look like an address', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  -- Visitors (anon) read published posts only, and none of the private tables.
  set local role anon;
  select count(*) into n from public.posts where slug in ('zz-db-test-draft', 'zz-db-test-live');
  reset role;
  v_ok := n = 1;
  v_log := v_log || format(E'\n%s anon sees the published post, not the draft (%s rows)', case when v_ok then 'ok  ' else 'FAIL' end, n);
  v_fail := v_fail + (not v_ok)::int;

  begin
    set local role anon;
    perform 1 from public.mail_settings;
    reset role;
    v_ok := false;
  exception when insufficient_privilege then
    reset role;
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s anon cannot read mail_settings', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  begin
    set local role authenticated;
    perform 1 from public.instagram_connection;
    reset role;
    v_ok := false;
  exception when insufficient_privilege then
    reset role;
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s members cannot read the Instagram token', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  begin
    set local role authenticated;
    perform 1 from public.studio_designs;
    reset role;
    v_ok := false;
  exception when insufficient_privilege then
    reset role;
    v_ok := true;
  end;
  v_log := v_log || format(E'\n%s members cannot read studio_designs', case when v_ok then 'ok  ' else 'FAIL' end);
  v_fail := v_fail + (not v_ok)::int;

  if v_fail = 0 then
    raise exception 'TESTS PASSED (rolled back)%', v_log;
  else
    raise exception 'TESTS FAILED: % failing (rolled back)%', v_fail, v_log;
  end if;
end
$test$;
