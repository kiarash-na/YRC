import { brokenReferences, inGroups, openArchive, sha256, type Env, type FileInfo, type Snapshot } from "./archive.ts";
import { ACCOUNT, EMPTY_ORDER, keyOf, LOAD_ORDER, Stop, toAccounts, type Row, type Table } from "./tables.ts";

/** The row `live`, on or off, or any switch that is on: then the site works with its data. */
const LIVE = `SELECT key FROM site_switches WHERE key = 'live' OR is_on = 1`;

export async function mustNotBeLive(env: Env) {
  const keys = (await env.DB.prepare(LIVE).all<{ key: string }>()).results.map((row) => row.key);
  if (keys.includes("live")) throw new Stop("the site is live: this command doesn't run any more");
  if (keys.length) throw new Stop(`switched on: ${keys.sort().join(", ")}. This command only runs while everything is off.`);
}

export function insertRow(env: Env, table: Table, row: Row): D1PreparedStatement {
  const columns = Object.keys(table.columns);
  return env.DB.prepare(
    `INSERT INTO "${table.name}" (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${columns.map((_, i) => `?${i + 1}`).join(", ")})`,
  ).bind(...columns.map((column) => row[column] ?? null));
}

/** The rule a write broke. Other messages could hold contents, so they stay out. */
export const ruleOf = (error: unknown): string =>
  /(UNIQUE|CHECK|NOT NULL|FOREIGN KEY) constraint failed(?:: (?!SQLITE_)[^\n]*?(?=: SQLITE_|$))?|cannot store \w+ value in \w+ column [\w.]+|Maximum of 3 admins allowed|string or blob too big/.exec(
    String((error as Error)?.message),
  )?.[0] ?? "an unexpected error";

async function insertAll(env: Env, table: Table, rows: readonly Row[]) {
  for (let i = 0; i < rows.length; ) {
    // At most 50 rows and about 1 MB at once.
    let end = i;
    for (let size = 0; end < rows.length && end - i < 50 && (end === i || size < 1_000_000); end++) size += JSON.stringify(rows[end]).length;
    const part = rows.slice(i, end);
    try {
      await env.DB.batch(part.map((row) => insertRow(env, table, row)));
    } catch {
      // One by one, to name the row.
      for (const row of part) {
        await insertRow(env, table, row).run().catch((error) => {
          throw new Stop(`${table.name} ${labelOf(table, row)}: ${ruleOf(error)}. Run "empty", then "load" again.`);
        });
      }
    }
    i = end;
  }
}
const labelOf = (table: Table, row: Row) => (table.secretKey ? "(one row)" : keyOf(table, row));

async function listNew(env: Env): Promise<R2Object[]> {
  const objects: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const list = await env.FILES.list({ cursor, include: ["httpMetadata"] });
    objects.push(...list.objects);
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  return objects;
}

export async function load(env: Env, stamp?: string) {
  // Without it a failed archive would go unnoticed, and an older one be loaded.
  if (!stamp) throw new Stop('say which archive: {"stamp"} from the answer of "archive"');
  await mustNotBeLive(env);
  const filled: string[] = [];
  for (const name of EMPTY_ORDER) {
    if (name === "rateLimit") continue;
    if (await env.DB.prepare(`SELECT 1 FROM "${name}" LIMIT 1`).first()) filled.push(name);
  }
  if ((await env.FILES.list({ limit: 1 })).objects.length) filled.push("files");
  if (filled.length) throw new Stop(`not empty: ${filled.join(", ")}`);

  const archive = await openArchive(env, stamp);
  const { tables, files } = archive.snapshot;
  const broken = brokenReferences(archive.snapshot).filter((line) => !line.startsWith("events.route_gpx_path"));
  if (broken.length) throw new Stop(`broken references in the archive: ${broken.slice(0, 20).join("; ")}`);
  await env.ARCHIVE.put("loaded.json", JSON.stringify({ stamp: archive.stamp }));

  const loaded: Record<string, number> = {};
  for (const table of LOAD_ORDER) {
    await insertAll(env, table, tables[table.name]);
    loaded[table.name] = tables[table.name].length;
    if (table.name === "profiles") {
      const accounts = toAccounts(tables.profiles);
      await insertAll(env, ACCOUNT, accounts);
      loaded.account = accounts.length;
    }
  }
  await inGroups(files, async (file) =>
    env.FILES.put(file.path, await archive.file(file.path), { sha256: file.sha256, httpMetadata: { contentType: file.type } }),
  );
  return { stamp: archive.stamp, rows: loaded, files: files.length };
}

/** Which archive the new side was filled from. */
export async function loadedStamp(env: Env): Promise<string | null> {
  return (await (await env.ARCHIVE.get("loaded.json"))?.json<{ stamp: string }>())?.stamp ?? null;
}

export async function empty(env: Env) {
  await mustNotBeLive(env);
  // The condition stands in each statement too: nothing goes once somebody writes `live` meanwhile.
  const results = await env.DB.batch(EMPTY_ORDER.map((name) => env.DB.prepare(`DELETE FROM "${name}" WHERE NOT EXISTS (${LIVE})`)));
  await mustNotBeLive(env);
  await env.ARCHIVE.delete("loaded.json");
  const files = await listNew(env);
  for (let i = 0; i < files.length; i += 1000) await env.FILES.delete(files.slice(i, i + 1000).map((file) => file.key));
  return { rows: Object.fromEntries(EMPTY_ORDER.map((name, i) => [name, results[i].meta.changes])), files: files.length };
}

export async function readRows(env: Env, table: Table): Promise<Row[]> {
  const rows: Row[] = [];
  for (let last = 0; ; ) {
    const { results } = await env.DB.prepare(`SELECT rowid AS "_row", * FROM "${table.name}" WHERE rowid > ?1 ORDER BY rowid LIMIT 200`)
      .bind(last)
      .all<Row & { _row: number }>();
    if (results.length === 0) return rows;
    last = results.at(-1)!._row;
    rows.push(...results);
  }
}

export async function readNewSide(env: Env): Promise<Snapshot> {
  const tables: Snapshot["tables"] = {};
  for (const table of [...LOAD_ORDER, ACCOUNT]) tables[table.name] = await readRows(env, table);
  const files = await inGroups(await listNew(env), async (object): Promise<FileInfo> => {
    const bytes = await (await env.FILES.get(object.key))!.arrayBuffer();
    return { path: object.key, type: object.httpMetadata?.contentType ?? "", size: bytes.byteLength, sha256: await sha256(bytes) };
  });
  return { tables, files };
}
