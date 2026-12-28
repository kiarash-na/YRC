import { onlyServer, type Server } from "./access";
import { all, first } from "./client";

/** Only for worker/test-tools.ts, which isn't in a build of `main`. */
export interface TestPerson {
  id: string;
  name: string;
  email: string;
  admin: number;
  blocked: number;
}

// Invented people (sample-data/) have ids that start with zeros or addresses in example.test.
const INVENTED = `(u.id LIKE '00000000-%' OR u.email LIKE '%@example.test')`;

export async function testPeople(as: Server): Promise<TestPerson[]> {
  onlyServer(as);
  return all<TestPerson>(
    `SELECT u.id, trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) AS name, u.email,
            EXISTS (SELECT 1 FROM admins a WHERE (a.email = u.email AND u.emailVerified) OR a.strava_athlete_id = p.strava_athlete_id) AS admin,
            coalesce(u.banned_until > strftime('%Y-%m-%dT%H:%M:%f', 'now'), 0) AS blocked
       FROM "user" u JOIN profiles p ON p.id = u.id
      WHERE ${INVENTED} ORDER BY admin DESC, u.email LIMIT 200`,
  );
}

export async function isTestPerson(as: Server, id: string): Promise<boolean> {
  onlyServer(as);
  return (await first(`SELECT 1 AS yes FROM "user" u WHERE u.id = ?1 AND ${INVENTED}`, [id])) !== null;
}
