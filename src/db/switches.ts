import { onlyServer, type Server } from "./access";
import { all, batch, first, sql } from "./client";

/**
 * What may leave the Worker. Without a row a switch is off, so a new or empty
 * database is silent. `live` marks that the copied data is in use: the copy
 * program then refuses to load or empty anything.
 */
export const SWITCHES = [
  "mail",
  "resend_writes",
  "imagekit_writes",
  "strava",
  "job_events",
  "job_strava_joins",
  "job_reminders",
  "job_instagram",
] as const;
export type Switch = (typeof SWITCHES)[number];

export async function isOn(key: Switch): Promise<boolean> {
  return (await first(`SELECT 1 AS yes FROM site_switches WHERE key = ?1 AND is_on = 1`, [key])) !== null;
}

export async function switchesOn(as: Server): Promise<Switch[]> {
  onlyServer(as);
  return (await all<{ key: Switch }>(`SELECT key FROM site_switches WHERE is_on = 1 ORDER BY key`)).map((row) => row.key);
}

export async function setSwitch(as: Server, key: Switch, on: boolean): Promise<void> {
  onlyServer(as);
  await batch(
    sql(`INSERT INTO site_switches (key, is_on) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET is_on = excluded.is_on`, [key, Number(on)]),
  );
}
