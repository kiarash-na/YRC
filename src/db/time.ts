/**
 * Times in our tables are UTC text with six decimals and "Z". Better Auth's
 * columns keep three decimals, so this never touches them.
 */
export function dbTime(value: Date | string | number): string {
  if (typeof value === "string") {
    // Text that already is UTC keeps every decimal it has; Date only knows three.
    const match = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:Z|\+00(?::?00)?)$/.exec(value);
    if (match) return `${match[1]}T${match[2]}.${(match[3] ?? "").padEnd(6, "0")}Z`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("Not a time");
  return date.toISOString().replace("Z", "000Z");
}

const berlin = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });

/** Today in Berlin, "YYYY-MM-DD". The day an event is over is always a Berlin day. */
export const berlinDay = (now: Date = new Date()): string => berlin.format(now);

/** A day some days later. Days have no clock, so the weeks of the clock change are like any other. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
