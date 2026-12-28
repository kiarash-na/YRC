/**
 * When the jobs run, in UTC. Only the build of `main` has a clock
 * (cloudflare.config.ts); worker/jobs.ts finds the job by its schedule, so
 * every schedule exists once.
 */
export const SCHEDULES = {
  /** Marks events as over, keeps six weeks of every weekly run open and drops old sign-ins. */
  events: "*/15 * * * *",
  /** 06:05 and 18:05 in Munich, an hour later in summer. */
  strava_joins: "5 5,17 * * *",
  /** Free places from the waitlist, then tomorrow's reminders. */
  reminders: "0 16 * * *",
  /** Renews Instagram's 60-day key once it is a week old. */
  instagram: "40 4 * * *",
} as const;

export type Job = keyof typeof SCHEDULES;
