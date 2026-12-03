-- 0017: cancel_registration() reports how many people moved up
--
-- Same function as 0014 (lock the event, refuse past events, delete the
-- member's own row, promote the waitlist when a confirmed spot frees up),
-- now also returning `promoted` so the app only sends "you're in" emails
-- when someone actually moved up (src/lib/registration-state.ts).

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
  v_promoted integer := 0;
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
    v_promoted := public.promote_waitlist(p_event_id);
  end if;

  return json_build_object('status', 'unregistered', 'promoted', v_promoted);
end;
$$;
revoke all on function public.cancel_registration(uuid) from public, anon, authenticated;
grant execute on function public.cancel_registration(uuid) to authenticated;
