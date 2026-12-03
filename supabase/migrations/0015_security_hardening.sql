-- 0015: security hardening — admin email match, member-writable columns,
--       least-privilege table grants
--
-- Idempotent: every statement can be re-run. Sections 2–3 reset the anon /
-- authenticated grants of the tables they name; event_registrations,
-- event_messages and event_participant_counts (0014/0016) are left alone,
-- and 0014's member/admin RPCs are SECURITY DEFINER, so they don't depend on
-- these grants. Re-check if a later migration has members write a table
-- directly.
--
-- 1. is_admin(): seat-email match only for a confirmed email in a session
--    that did not sign in with a password.
--    Why: an admin seat may be just an email label (no account yet). Anyone
--    can call the Auth API's signup with that email and a password of their
--    choosing; gotrue keeps that password when the real owner later clicks
--    the confirmation email (signup verify), so the attacker could then sign
--    in with it and match the seat — read every member row through the
--    profiles/registrations/attendance/score admin policies. YRC never uses
--    passwords (Strava + magic link only), so a password session never
--    proves seat ownership. Strava-linked seats are unaffected (athlete IDs
--    are only written by the Strava flow, see 0005). The app-side twin is
--    requireAdmin() in src/lib/admin.ts.
--    amr comes in two shapes depending on the gotrue version — objects
--    ({"method":"otp",…}) or plain strings — both are handled.
--
-- 2. profiles: members can no longer write avatar_url, and the free-text
--    columns get a length cap.
--    Why: avatar_url is rendered as an <img> on the public leaderboard; a
--    member PATCHing /rest/v1/profiles could point it at any URL (tracking
--    pixel / offensive image shown to every visitor). Only the Strava flow
--    sets it, and that runs as the service role. The app trims names to 100
--    chars, but the Data API accepted any length; 200 leaves room for Strava
--    data (written by the service role, which the check also binds).
--
-- 3. Table grants: Supabase's default privileges gave anon + authenticated
--    ALL (incl. TRUNCATE, which RLS does not cover) on every table. RLS keeps
--    rows safe today; the grants now say the same thing, so a future policy
--    mistake or a new API surface can't widen access. Verified against every
--    non-service-role query in src/ (events/posts/content/score_actions are
--    read with the anon key; profile page reads profiles, profile_scores,
--    event_attendance + events; register widgets read/insert
--    event_registrations; QR check-in goes through SECURITY DEFINER RPCs).
--    event_registrations and site_media were already narrowed (0009, 0013).

-- ---------------------------------------------------------------------------
-- 1. is_admin()
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admins a
    join public.profiles p on p.strava_athlete_id = a.strava_athlete_id
    where p.id = auth.uid()
  ) or (
    exists (
      select 1
      from public.admins a
      join auth.users u on lower(u.email) = lower(a.email)
      where u.id = auth.uid()
        and u.email_confirmed_at is not null
    )
    and not exists (
      select 1
      from jsonb_array_elements(
        case
          when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr'
          else '[]'::jsonb
        end
      ) as m(entry)
      where coalesce(m.entry ->> 'method', m.entry #>> '{}') = 'password'
    )
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. profiles: signed-in reads (RLS: own row / is_admin()), self-service
--    column updates, length caps. A table-level revoke also drops the column
--    grants of 0005/0008, so the full set is re-granted here.
-- ---------------------------------------------------------------------------
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (first_name, last_name, city, country, leaderboard_opt_out)
  on public.profiles to authenticated;

alter table public.profiles drop constraint if exists profiles_text_lengths;
alter table public.profiles add constraint profiles_text_lengths check (
  length(first_name) <= 200
  and length(last_name) <= 200
  and coalesce(length(city), 0) <= 200
  and coalesce(length(country), 0) <= 200
);

-- ---------------------------------------------------------------------------
-- 3. Least-privilege grants
-- ---------------------------------------------------------------------------

-- Public content: read by anyone (pages render with the anon key).
revoke all on public.events, public.posts, public.content_blocks, public.score_actions
  from anon, authenticated;
grant select on public.events, public.posts, public.content_blocks, public.score_actions
  to anon, authenticated;

-- Member data: signed-in reads only; RLS picks the rows (own / is_admin()).
-- (profiles: section 2.)
revoke all on public.event_attendance, public.score_entries, public.admins
  from anon, authenticated;
grant select on public.event_attendance, public.score_entries, public.admins
  to authenticated;

-- Aggregate views (security_invoker: base-table grants + RLS apply, so they
-- only make sense where the base tables are readable) — read-only. The
-- public scoreboard numbers come from SECURITY DEFINER RPCs instead
-- (get_leaderboard, get_community_stats).
revoke all on public.profile_scores, public.community_score_total, public.event_attendance_counts
  from anon, authenticated;
grant select on public.profile_scores, public.community_score_total, public.event_attendance_counts
  to authenticated;

-- Private tables: RLS on with no policies — only the service role and the
-- SECURITY DEFINER functions (check_in_with_token, …) touch them.
revoke all on public.event_checkin_tokens, public.strava_tokens,
  public.newsletter_subscribers, public.event_rsvps
  from anon, authenticated;

notify pgrst, 'reload schema';
