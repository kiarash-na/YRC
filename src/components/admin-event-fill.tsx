import { describeEventCounts, fillRatio, type EventCounts } from "@/lib/participants";
import { cn } from "@/lib/utils";

/**
 * Capacity meter: the fill on a lighter track of the same ink. The numbers
 * are always printed next to it, so the bar is never the only cue.
 */
export function FillMeter({ ratio, label, className }: { ratio: number; label: string; className?: string }) {
  const percent = Math.round(ratio * 100);
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent}%`}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-primary/10", className)}
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${ratio * 100}%` }} />
    </div>
  );
}

/**
 * "12 / 20 confirmed · 3 waitlist · 5 checked in" with a fill bar under it
 * when the event has a capacity (admin events list and overview).
 */
export function AdminEventFill({ counts, className }: { counts: EventCounts; className?: string }) {
  const ratio = fillRatio(counts);
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="text-caption text-muted-foreground tabular-nums">{describeEventCounts(counts)}</span>
      {ratio !== null && (
        <FillMeter ratio={ratio} label={`${counts.registered} of ${counts.capacity} spots taken`} />
      )}
    </div>
  );
}
