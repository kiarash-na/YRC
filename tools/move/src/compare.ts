import { brokenReferences, openArchive, readOldSide, sha256, type Env, type FileInfo, type Snapshot } from "./archive.ts";
import { insertRow, loadedStamp, readNewSide, readRows, ruleOf } from "./new-side.ts";
import { listFiles, readFile } from "./supabase.ts";
import { ACCOUNT, differing, keyOf, LOAD_ORDER, Stop, toAccounts, type Row, type Table } from "./tables.ts";

/** Answers name rows, never contents. A key that is an address becomes a fingerprint, which `carry` takes as well. */
async function nameOf(table: Table, row: Row): Promise<string> {
  const key = keyOf(table, row);
  return table.secretKey ? `sha256:${(await sha256(new TextEncoder().encode(key))).slice(0, 16)}` : key;
}

interface Difference {
  old: number;
  new: number;
  missing: string[];
  different: { id: string; columns: string[] }[];
  extra: string[];
}

async function compareTable(table: Table, old: readonly Row[], now: readonly Row[]): Promise<Difference> {
  const left = new Map(now.map((row) => [keyOf(table, row), row]));
  const result: Difference = { old: old.length, new: now.length, missing: [], different: [], extra: [] };
  for (const row of old) {
    const key = keyOf(table, row);
    const other = left.get(key);
    left.delete(key);
    if (!other) {
      result.missing.push(await nameOf(table, row));
      continue;
    }
    const columns = differing(table, row, other);
    if (columns.length) result.different.push({ id: await nameOf(table, row), columns });
  }
  for (const row of left.values()) result.extra.push(await nameOf(table, row));
  return result;
}

function compareFiles(old: readonly FileInfo[], now: readonly FileInfo[]): Difference {
  const left = new Map(now.map((file) => [file.path, file]));
  const result: Difference = { old: old.length, new: now.length, missing: [], different: [], extra: [] };
  for (const file of old) {
    const other = left.get(file.path);
    left.delete(file.path);
    if (!other) result.missing.push(file.path);
    else {
      const columns = (["size", "sha256", "type"] as const).filter((name) => file[name] !== other[name]);
      if (columns.length) result.different.push({ id: file.path, columns });
    }
  }
  result.extra.push(...left.keys());
  return result;
}

const clean = (d: Difference) => d.missing.length + d.different.length + d.extra.length === 0;

/** Sums and orders, worked out from the rows of each side on its own. */
function facts({ tables }: Snapshot) {
  const points = new Map<string, number>();
  for (const entry of tables.score_entries) points.set(String(entry.profile_id), (points.get(String(entry.profile_id)) ?? 0) + Number(entry.points));
  const waitlists = new Map<string, string>();
  const waiting = tables.event_registrations
    .filter((row) => row.status === "waitlisted")
    .sort((a, b) => (`${a.created_at}${a.id}` < `${b.created_at}${b.id}` ? -1 : 1));
  for (const row of waiting) waitlists.set(String(row.event_id), `${waitlists.get(String(row.event_id)) ?? ""}${row.profile_id},`);
  const codes = new Map(tables.event_checkin_tokens.map((row) => [String(row.token), String(row.event_id)]));
  return { points, waitlists, codes, total: [...points.values()].reduce((sum, n) => sum + n, 0) };
}

const unequal = (a: Map<string, unknown>, b: Map<string, unknown>) =>
  [...new Set([...a.keys(), ...b.keys()])].filter((key) => a.get(key) !== b.get(key));

/** The new side against an archive, field by field. */
export async function compare(env: Env, stamp?: string) {
  const { stamp: used, snapshot: old } = await openArchive(env, stamp);
  const now = await readNewSide(env);
  const tables: Record<string, Difference> = {};
  for (const table of LOAD_ORDER) tables[table.name] = await compareTable(table, old.tables[table.name], now.tables[table.name]);
  tables.account = await compareTable(
    { ...ACCOUNT, columns: { accountId: "text", providerId: "text", userId: "id" } },
    toAccounts(old.tables.profiles),
    now.tables.account,
  );
  const files = compareFiles(old.files, now.files);

  const [a, b] = [facts(old), facts(now)];
  const numbers = new Map(now.tables.profiles.filter((row) => row.strava_athlete_id !== null).map((row) => [String(row.id), String(row.strava_athlete_id)]));
  const accounts = new Map(now.tables.account.map((row) => [String(row.userId), String(row.accountId)]));
  const checks = {
    points: { old: a.total, new: b.total, members_that_differ: unequal(a.points, b.points) },
    waitlists_that_differ: unequal(a.waitlists, b.waitlists),
    codes_of_another_event: unequal(a.codes, b.codes).length,
    strava: {
      profiles_with_number: numbers.size,
      accounts: now.tables.account.length,
      members_that_differ: unequal(numbers, accounts),
    },
    broken_references: brokenReferences(now),
    already_broken_on_the_old_side: brokenReferences(old),
    // The database's own view of its references.
    foreign_keys: (await env.DB.prepare(`SELECT "table" FROM pragma_foreign_key_check`).all<{ table: string }>()).results.map((row) => row.table),
  };
  const newlyBroken = checks.broken_references.filter((line) => !checks.already_broken_on_the_old_side.includes(line));
  const equal =
    [...Object.values(tables), files].every(clean) &&
    a.total === b.total &&
    checks.points.members_that_differ.length + checks.waitlists_that_differ.length + checks.codes_of_another_event === 0 &&
    numbers.size === accounts.size &&
    accounts.size === now.tables.account.length &&
    checks.strava.members_that_differ.length + newlyBroken.length + checks.foreign_keys.length === 0;
  return { stamp: used, equal, tables, files, checks };
}

/** Weekly dates the old database opened by itself, and their QR codes. The new side opens its own. */
function madeByItself(before: Snapshot, now: Snapshot) {
  const known = new Set(before.tables.events.map((event) => event.id));
  const series = new Set(before.tables.events.map((event) => event.series_slug).filter(Boolean));
  const events = new Set(
    now.tables.events.filter((event) => !known.has(event.id) && event.recurrence === "weekly" && series.has(event.series_slug)).map((event) => String(event.id)),
  );
  const codes = new Set(now.tables.event_checkin_tokens.filter((code) => events.has(String(code.event_id))).map((code) => String(code.id)));
  return { events, codes };
}

/** A key the old side renewed after the move, while the new side still has the one it was given. */
function newerKey(old: Row | undefined, current: Row | undefined, given: Row | undefined, table: Table): boolean {
  return Boolean(
    old && current && given && String(old.updated_at) > String(current.updated_at) && differing(table, current, given).length === 0,
  );
}
const TOKENS = LOAD_ORDER.find((table) => table.name === "strava_tokens")!;

async function givenKeys(env: Env): Promise<Row[]> {
  const stamp = await loadedStamp(env);
  return stamp ? (await openArchive(env, stamp)).snapshot.tables.strava_tokens : [];
}

/** The old side now against the archive the new side was filled from, or a named one: what came after it. */
export async function changes(env: Env, stamp?: string) {
  const { stamp: used, snapshot: before } = await openArchive(env, stamp ?? (await loadedStamp(env)) ?? undefined);
  const now = await readOldSide(env);
  const self = madeByItself(before, now);
  const tables: Record<string, { added: string[]; changed: { id: string; columns: string[] }[]; removed: string[] }> = {};
  for (const table of LOAD_ORDER) {
    const result = await compareTable(table, before.tables[table.name], now.tables[table.name]);
    const own = table.name === "events" ? self.events : table.name === "event_checkin_tokens" ? self.codes : new Set<string>();
    const added = result.extra.filter((id) => !own.has(id));
    if (added.length + result.different.length + result.missing.length)
      tables[table.name] = { added, changed: result.different, removed: result.missing };
  }
  const files = compareFiles(before.files, now.files);
  const [current, given] = [await readRows(env, TOKENS), await givenKeys(env)];
  const byId = (rows: readonly Row[], id: unknown) => rows.find((row) => row.profile_id === id);
  return {
    stamp: used,
    unchanged: Object.keys(tables).length === 0 && clean(files) && self.events.size === 0,
    tables,
    files: { added: files.extra, changed: files.different, removed: files.missing },
    made_by_itself: { events: [...self.events], event_checkin_tokens: [...self.codes] },
    newer_strava_keys: now.tables.strava_tokens
      .filter((row) => newerKey(row, byId(current, row.profile_id), byId(given, row.profile_id), TOKENS))
      .map((row) => row.profile_id),
  };
}

/**
 * Brings one row that is missing. A row that is there and differs stays,
 * whatever the old side says; one that was loaded and is gone was deleted here.
 */
export async function carry(env: Env, { table: name, id, take_over = false }: { table?: string; id?: string; take_over?: boolean }) {
  if (!name || !id) throw new Stop("say which table and which id");
  const table = LOAD_ORDER.find((entry) => entry.name === name);
  if (!table && name !== "files") throw new Stop("this table isn't carried");
  const { snapshot: before } = await openArchive(env, (await loadedStamp(env)) ?? undefined);
  if (!table) {
    const file = (await listFiles(env)).find((entry) => entry.path === id);
    if (!file) throw new Stop("the old side has no such file");
    const bytes = await readFile(env, id);
    const sum = await sha256(bytes);
    const there = await env.FILES.get(id);
    if (there) return { result: (await sha256(await there.arrayBuffer())) === sum ? "same" : "differs" };
    if (before.files.some((entry) => entry.path === id)) return { result: "was here and is gone" };
    await env.FILES.put(id, bytes, { sha256: sum, httpMetadata: { contentType: file.type } });
    return { result: "carried" };
  }
  const old = await readOldSide(env, undefined, false);
  const find = async (rows: readonly Row[]) => {
    for (const row of rows) if ((await nameOf(table, row)) === id) return row;
  };
  const row = await find(old.tables[name]);
  if (!row) throw new Stop("the old side has no such row");
  const self = madeByItself(before, old);
  if (self.events.has(id) || self.codes.has(id)) return { result: "made by itself, not carried" };

  const current = await find(await readRows(env, table));
  try {
    if (!current) {
      if (await find(before.tables[name])) return { result: "was here and is gone" };
      const accounts = name === "profiles" ? toAccounts([row]) : [];
      await env.DB.batch([insertRow(env, table, row), ...accounts.map((account) => insertRow(env, ACCOUNT, account))]);
      return { result: "carried" };
    }
    const columns = differing(table, row, current);
    if (columns.length === 0) return { result: "same" };
    if (name !== "strava_tokens" || !newerKey(row, current, await find(before.tables.strava_tokens), table)) return { result: "differs", columns };
    if (!take_over) return { result: "newer on the old side", columns };
    // Only while the new side still has the key it was given.
    const [gone] = await env.DB.batch([
      env.DB.prepare(`DELETE FROM strava_tokens WHERE profile_id = ?1 AND refresh_token = ?2 AND updated_at = ?3`).bind(id, current.refresh_token, current.updated_at),
      env.DB.prepare(
        `INSERT INTO strava_tokens (profile_id, access_token, refresh_token, expires_at, scope, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM strava_tokens WHERE profile_id = ?1)`,
      ).bind(id, row.access_token, row.refresh_token, row.expires_at, row.scope, row.updated_at),
    ]);
    return { result: gone.meta.changes ? "taken over" : "differs", columns };
  } catch (error) {
    throw new Stop(`${name}: ${ruleOf(error)}`);
  }
}
