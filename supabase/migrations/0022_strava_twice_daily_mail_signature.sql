-- 0022: the Strava join job runs twice a day; mailboxes get an optional signature.
--
-- 1. yrc-strava-joins (0021) ran every 15 minutes. Twice a day is enough:
--    a member's own event page visit still checks them at once, and admins
--    have "Check now". 05:05 and 17:05 UTC = 06:05 and 18:05 in Munich in
--    winter (07:05 and 19:05 in summer). cron.schedule with the same name
--    replaces the schedule.
--
-- 2. mail_settings.signature: plain text added under emails sent from that
--    mailbox on /admin/mail (and by the Agent) when "Add signature" is on.
--    Service-role only like the rest of mail_settings (0020).

select cron.schedule('yrc-strava-joins', '5 5,17 * * *', 'select public.request_strava_join_sweep()');

alter table public.mail_settings
  add column signature text check (signature is null or length(signature) <= 1000);
