import { Plus } from "lucide-react";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createScoreAction, updateScoreAction } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/admin";
import { actionLabel, isLedgerOnlyAction } from "@/lib/points-ledger";

export default async function AdminScoringPage() {
  const { admin } = await requireAdmin();

  const { data: actions } = await admin
    .from("score_actions")
    .select("*")
    .order("key", { ascending: true });

  // Ledger-only keys (admin_adjustment) aren't earned: their points are set
  // per entry on a member's page, so they're listed read-only.
  const priced = (actions ?? []).filter((action) => !isLedgerOnlyAction(action.key));
  const ledgerOnly = (actions ?? []).filter((action) => isLedgerOnlyAction(action.key));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-h2">Scoring</h1>
      <p className="text-body-small text-muted-foreground">
        How many points each action is worth. Changes apply to future awards
        only — points already earned never change.
      </p>

      <Card>
        <CardHeader>
          <CardTitle className="text-body font-semibold">Actions</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col divide-y divide-border">
          {priced.map((action) => (
            <ActionForm
              key={action.key}
              action={updateScoreAction.bind(null, action.key)}
              className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="min-w-0">
                <p className="text-body-small font-medium [overflow-wrap:anywhere]">{action.key}</p>
                {action.description && (
                  <p className="text-caption text-muted-foreground">{action.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2 sm:shrink-0">
                <Input
                  name="points"
                  type="number"
                  min={0}
                  step={1}
                  defaultValue={action.points}
                  className="flex-1 text-right sm:w-24 sm:flex-none"
                  aria-label={`Points for ${action.key}`}
                />
                <SubmitButton variant="outline" size="sm">
                  Save
                </SubmitButton>
              </div>
            </ActionForm>
          ))}
          {ledgerOnly.map((action) => (
            <div key={action.key} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="text-body-small font-medium [overflow-wrap:anywhere]">{action.key}</p>
                <p className="text-caption text-muted-foreground">
                  {actionLabel(action.key)} by an admin on a member&apos;s page, with a reason the
                  member sees. Not a way to earn points.
                </p>
              </div>
              <p className="shrink-0 text-caption text-muted-foreground">Set per entry</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-body font-semibold">New action</CardTitle>
          <CardDescription>
            Add a future way to earn points (e.g. challenge_completed). It only
            takes effect once the app awards it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={createScoreAction} resetOnSuccess className="flex flex-wrap items-end gap-3">
            <div className="flex w-full min-w-40 flex-col gap-1.5 sm:w-auto">
              <label htmlFor="key" className="text-caption font-medium">Key</label>
              <Input id="key" name="key" placeholder="challenge_completed" required />
            </div>
            <div className="flex w-28 flex-col gap-1.5">
              <label htmlFor="points" className="text-caption font-medium">Points</label>
              <Input id="points" name="points" type="number" min={0} step={1} defaultValue={10} required />
            </div>
            <div className="flex w-full min-w-48 flex-1 flex-col gap-1.5 sm:w-auto">
              <label htmlFor="description" className="text-caption font-medium">Description</label>
              <Input id="description" name="description" placeholder="Finishing a monthly challenge" />
            </div>
            <SubmitButton size="sm" className="gap-1.5" icon={<Plus className="size-4" />}>
              Add
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  );
}
