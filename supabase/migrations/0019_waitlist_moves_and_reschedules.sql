-- 0019: admin "Move to waitlist" goes to the back of the queue; rescheduling
--       an event re-arms its day-before reminder
--
-- Idempotent (create or replace / drop trigger if exists): safe to re-run.
--
-- 1. admin_set_registration_status(…, 'waitlisted')
--    Before: the status changed but created_at (the waitlist order) stayed,
--    so a confirmed member — who signed up before everyone waiting — landed
--    at #1, and the next promote_waitlist() (any sign-up, any event save, the
--    daily cron) gave them the spot straight back and emailed "you're in".
--    On an event without a capacity everybody waiting is promoted at once,
--    so the move was always undone.
--    Now: refused without a capacity ('unlimited') and when there is room
--    for them anyway ('has_room': they would be promoted straight back);
--    otherwise they join the back of the queue (created_at = now, which is
--    also what "On the waitlist since" shows) and the freed spot goes to the
--    people who waited longest right away ('promoted' = how many moved up;
--    the app emails them via notifyPromotions).
--
-- 2. Reminder reset on reschedule
--    reminder_sent_at was never cleared, so an event moved to a new date
--    after its reminder (or after "Send reminder now") got no reminder for
--    the new date. A trigger clears it when event_date changes (admin form,
--    Agent, SQL — every path).

-- ---------------------------------------------------------------------------
-- 1. Move between confirmed and waitlisted by hand
-- ---------------------------------------------------------------------------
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
  v_event public.events%rowtype;
  v_current text;
  v_confirmed integer;
  v_waiting integer;
  v_promoted integer := 0;
begin
  if p_status not in ('confirmed', 'waitlisted') then
    return json_build_object('status', 'invalid');
  end if;

  -- Same lock order as every other writer: event row, then registrations.
  select * into v_event from public.events where id = p_event_id for update;

  select status into v_current
  from public.event_registrations
  where event_id = p_event_id and profile_id = p_profile_id
  for update;

  if v_event.id is null or v_current is null then
    return json_build_object('status', 'not_registered');
  end if;

  if p_status = 'confirmed' then
    -- Admin override: confirmed even when the event is full.
    update public.event_registrations
    set status = 'confirmed',
        promoted_at = case when status = 'waitlisted' then now() else promoted_at end
    where event_id = p_event_id and profile_id = p_profile_id;
    return json_build_object('status', 'updated', 'registration_status', 'confirmed', 'promoted', 0);
  end if;

  -- p_status = 'waitlisted'
  if v_current = 'waitlisted' then
    return json_build_object('status', 'updated', 'registration_status', 'waitlisted', 'promoted', 0);
  end if;
  if v_event.capacity is null then
    return json_build_object('status', 'unlimited');
  end if;

  select count(*) filter (where status = 'confirmed'), count(*) filter (where status = 'waitlisted')
  into v_confirmed, v_waiting
  from public.event_registrations
  where event_id = p_event_id;

  -- Spots free once they leave; more than the people already waiting means
  -- they would be promoted straight back.
  if v_event.capacity - (v_confirmed - 1) > v_waiting then
    return json_build_object('status', 'has_room');
  end if;

  update public.event_registrations
  set status = 'waitlisted',
      created_at = clock_timestamp(), -- back of the queue (waitlist order)
      promotion_notified_at = null
  where event_id = p_event_id and profile_id = p_profile_id;

  -- The freed spot (if any) goes to whoever waited longest — never to them,
  -- they are last now and the room check above leaves no spot for them.
  v_promoted := public.promote_waitlist(p_event_id);

  return json_build_object('status', 'updated', 'registration_status', 'waitlisted', 'promoted', v_promoted);
end;
$$;
revoke all on function public.admin_set_registration_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_registration_status(uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. A new date re-arms the day-before reminder
-- ---------------------------------------------------------------------------
create or replace function public.reset_reminders_on_reschedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.event_registrations
  set reminder_sent_at = null
  where event_id = new.id and reminder_sent_at is not null;
  return new;
end;
$$;
revoke all on function public.reset_reminders_on_reschedule() from public, anon, authenticated;

drop trigger if exists events_reset_reminders on public.events;
create trigger events_reset_reminders
  after update of event_date on public.events
  for each row
  when (new.event_date is distinct from old.event_date)
  execute function public.reset_reminders_on_reschedule();
