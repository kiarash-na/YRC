-- 0016: registrations go through register_for_event() only
--
-- Contract step after 0014 (expand): once the app registers members via the
-- register_for_event() RPC — which enforces capacity and the waitlist under
-- a row lock — the old direct-insert path is removed. Members keep SELECT on
-- their own rows (registrations_select_own); writes happen only inside the
-- SECURITY DEFINER functions or with the service role.
--
-- Apply AFTER the code that calls register_for_event() is deployed.

drop policy if exists "registrations_insert_own_upcoming" on public.event_registrations;
revoke insert on public.event_registrations from authenticated;
