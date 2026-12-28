import { SERVER } from "@/db/access";
import { maintainEvents } from "@/db/events";
import { dropOldMails } from "@/db/mail";
import { dropOldSignIns } from "@/db/members";
import { dropOverJoins } from "@/db/strava";
import { isOn, type Switch } from "@/db/switches";
import { runEventEmailJob } from "@/lib/event-emails";
import { refreshToken } from "@/lib/instagram";
import { runStravaJoinSweep } from "@/lib/strava-sync";

import { SCHEDULES, type Job } from "./schedules";

/** What the Worker's clock starts. Each job has its own switch, off without a row in `site_switches`. */
const JOBS: Record<Job, { needs: Switch; run: (now: Date) => Promise<unknown> }> = {
  events: {
    needs: "job_events",
    run: async (now) => {
      await dropOldSignIns(SERVER, now);
      await dropOldMails(SERVER, now);
      return { ...(await maintainEvents(SERVER, now)), joinsDropped: await dropOverJoins(SERVER, now) };
    },
  },
  strava_joins: { needs: "job_strava_joins", run: () => runStravaJoinSweep() },
  reminders: { needs: "job_reminders", run: (now) => runEventEmailJob(now) },
  instagram: { needs: "job_instagram", run: (now) => refreshToken(now.getTime()) },
};

export async function runJob(cron: string, now: Date): Promise<void> {
  const job = (Object.keys(SCHEDULES) as Job[]).find((name) => SCHEDULES[name] === cron);
  if (!job) return console.error("No job for this schedule:", cron);
  const { needs, run } = JOBS[job];
  if (!(await isOn(needs))) return console.info(`job ${job}: switched off`);
  // A failure is thrown on, so that Cloudflare counts the run as failed.
  console.info(`job ${job}:`, JSON.stringify(await run(now)));
}
