-- 0018: the ledger-only `admin_adjustment` score action can't be priced
--
-- admin_adjust_points() stores its own per-entry points and ignores
-- score_actions.points; the admin scoring page and the Agent already refuse
-- to edit this key. The constraint keeps every other path (SQL, future
-- tools) from giving it a misleading price.

alter table public.score_actions
  drop constraint if exists score_actions_admin_adjustment_unpriced;
alter table public.score_actions
  add constraint score_actions_admin_adjustment_unpriced
  check (key <> 'admin_adjustment' or points = 0);
