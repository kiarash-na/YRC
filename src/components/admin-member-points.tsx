import { Minus, Plus } from "lucide-react";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { adjustMemberPoints } from "@/lib/actions/members-admin";
import { MAX_ADJUSTMENT_NOTE, MAX_ADJUSTMENT_POINTS, type LedgerEntryView } from "@/lib/points-ledger";
import { cn } from "@/lib/utils";

export const LEDGER_LIMIT = 50;

/**
 * Member page: award or deduct points by hand (with a reason the member
 * sees) and the points ledger, newest first. Server component.
 */
export function AdminMemberPoints({
  profileId,
  total,
  entries,
}: {
  profileId: string;
  total: number;
  entries: LedgerEntryView[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body font-semibold">Points</CardTitle>
        <CardDescription>
          {total} in total. Earned points are priced under Scoring; adjustments here are one-off.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <ActionForm
          action={adjustMemberPoints.bind(null, profileId)}
          resetOnSuccess
          className="flex flex-col gap-4 rounded-lg border border-border p-4"
        >
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-3 text-body-small font-medium">Adjust points</legend>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <div className="flex flex-col gap-1.5">
                <span id="adjust-direction-label" className="text-caption font-medium">
                  Change
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby="adjust-direction-label"
                  className="inline-flex rounded-lg border border-input p-0.5"
                >
                  {(
                    [
                      ["add", "Add", Plus],
                      ["deduct", "Deduct", Minus],
                    ] as const
                  ).map(([value, label, Icon]) => (
                    <label
                      key={value}
                      className={cn(
                        "flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-3 text-body-small font-medium text-muted-foreground transition-colors sm:min-h-8",
                        "has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                      )}
                    >
                      <input
                        type="radio"
                        name="direction"
                        value={value}
                        defaultChecked={value === "add"}
                        className="sr-only"
                      />
                      <Icon className="size-3.5" aria-hidden="true" />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="adjust-amount" className="text-caption font-medium">
                  Points
                </label>
                <Input
                  id="adjust-amount"
                  name="amount"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_ADJUSTMENT_POINTS}
                  step={1}
                  required
                  placeholder="10"
                  className="h-11 w-full sm:h-9 sm:w-28"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="adjust-note" className="text-caption font-medium">
                Reason
              </label>
              <textarea
                id="adjust-note"
                name="note"
                required
                maxLength={MAX_ADJUSTMENT_NOTE}
                rows={2}
                placeholder="Helped marshal the Sunday long run"
                aria-describedby="adjust-note-help"
                className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-body-small outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <p id="adjust-note-help" className="text-caption text-muted-foreground">
                The member sees this reason in their points history. Up to {MAX_ADJUSTMENT_NOTE} characters.
              </p>
            </div>
          </fieldset>
          <div>
            <SubmitButton size="sm" className="h-11 sm:h-8">
              Save adjustment
            </SubmitButton>
          </div>
        </ActionForm>

        <section className="flex flex-col gap-2" aria-labelledby="ledger-title">
          <h3 id="ledger-title" className="text-caption font-semibold tracking-wider text-muted-foreground uppercase">
            History
          </h3>
          {entries.length === 0 ? (
            <p className="text-caption text-muted-foreground">No points yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {entries.map((entry) => (
                <li key={entry.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="text-body-small font-medium">
                      {entry.label}
                      {entry.eventTitle && (
                        <span className="font-normal text-muted-foreground"> · {entry.eventTitle}</span>
                      )}
                    </p>
                    {entry.note && <p className="text-caption break-words">“{entry.note}”</p>}
                    <p className="text-caption text-muted-foreground">
                      {entry.date}
                      {entry.manual && ` · by ${entry.by ?? "an admin"}`}
                    </p>
                  </div>
                  <p
                    className={cn(
                      "shrink-0 text-body-small font-semibold tabular-nums",
                      entry.negative ? "text-destructive" : "text-yrc-accent",
                    )}
                  >
                    {entry.points}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {entries.length === LEDGER_LIMIT && (
            <p className="text-caption text-muted-foreground">Showing the latest {LEDGER_LIMIT} entries.</p>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
