import { describe, listFiles, readFile, readLogins, readTable, type Source } from "./supabase.ts";
import { keyOf, LOAD_ORDER, OLD_TABLES, Stop, SWEEP_STATE, TABLES, toRow, toUser, USER, type OldLogin, type Row, type Table } from "./tables.ts";

export interface Env extends Source {
  DB: D1Database;
  FILES: R2Bucket;
  ARCHIVE: R2Bucket;
  MOVE_TOKEN: string;
}

export interface FileInfo {
  path: string;
  type: string;
  size: number;
  sha256: string;
}

/** The old side at one moment, already in the form of the new tables. */
export interface Snapshot {
  tables: Record<string, Row[]>;
  files: FileInfo[];
}

interface Part {
  key: string;
  sha256: string;
}
interface Manifest {
  stamp: string;
  tables: Record<string, { rows: number; parts: Part[] }>;
  files: (FileInfo & { key: string })[];
}

export async function sha256(bytes: Uint8Array<ArrayBuffer> | ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function inGroups<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += 5) results.push(...(await Promise.all(items.slice(i, i + 5).map(work))));
  return results;
}

export async function mustBeKnown(source: Source) {
  const schema = await describe(source);
  if (schema.problems.length) throw new Stop(`the old database isn't the one we know: ${schema.problems.join("; ")}`);
  return schema;
}

const rowsOf = (table: Table, old: Record<string, unknown>[]): Row[] =>
  old.map((row) => (table === USER ? toUser(row as unknown as OldLogin) : toRow(table, row)));

/**
 * Reads everything. Rows that point somewhere are read before the rows they
 * point to, so a sign-up meanwhile never leaves a row without its member.
 */
export async function readOldSide(
  source: Source,
  keep: (name: string, bytes: Uint8Array<ArrayBuffer>) => Promise<void> = async () => {},
  withFiles = true,
): Promise<Snapshot> {
  const { raw } = await mustBeKnown(source);
  await keep("schema.json", raw);
  const tables: Snapshot["tables"] = {};
  for (const table of [SWEEP_STATE, ...[...TABLES].reverse(), USER]) {
    const pages = table === USER ? await readLogins(source) : await readTable(source, table);
    tables[table.name] = pages.flatMap((page) => rowsOf(table, page.rows as Record<string, unknown>[]));
    for (const [i, page] of pages.entries()) await keep(`tables/${table.name}/${String(i).padStart(4, "0")}.json`, page.bytes);
  }
  // Five at a time: a Worker has little memory.
  const files = await inGroups(withFiles ? await listFiles(source) : [], async ({ path, type }): Promise<FileInfo> => {
    const bytes = await readFile(source, path);
    await keep(`files/${path}`, bytes);
    return { path, type, size: bytes.length, sha256: await sha256(bytes) };
  });
  return { tables, files };
}

/** Rows that point to a row, or to a file, that isn't there. */
export function brokenReferences({ tables, files }: Snapshot): string[] {
  const ids = Object.fromEntries(LOAD_ORDER.map((table) => [table.name, new Set((tables[table.name] ?? []).map((row) => keyOf(table, row)))]));
  const broken = LOAD_ORDER.flatMap((table) =>
    (tables[table.name] ?? []).flatMap((row) =>
      Object.entries(table.refs)
        .filter(([column, target]) => row[column] !== null && !ids[target].has(String(row[column])))
        .map(([column]) => `${table.name}.${column} of ${keyOf(table, row)}`),
    ),
  );
  const paths = new Set(files.map((file) => file.path));
  for (const event of tables.events ?? [])
    if (event.route_gpx_path !== null && !paths.has(String(event.route_gpx_path))) broken.push(`events.route_gpx_path of ${event.id}`);
  return broken;
}

/** Keeps the answers of the old side byte by byte. The list of contents comes last: without it an archive doesn't count. */
export async function makeArchive(env: Env, now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const parts: Record<string, string> = {};
  const snapshot = await readOldSide(env, async (name, bytes) => {
    parts[name] = await sha256(bytes);
    await env.ARCHIVE.put(`${stamp}/${name}`, bytes, { sha256: parts[name] });
  });
  const manifest: Manifest = {
    stamp,
    tables: Object.fromEntries(
      [USER, ...OLD_TABLES].map(({ name }) => [
        name,
        {
          rows: snapshot.tables[name].length,
          parts: Object.keys(parts)
            .filter((part) => part.startsWith(`tables/${name}/`))
            .sort()
            .map((part) => ({ key: `${stamp}/${part}`, sha256: parts[part] })),
        },
      ]),
    ),
    files: snapshot.files.map((file) => ({ ...file, key: `${stamp}/files/${file.path}` })),
  };
  await env.ARCHIVE.put(`manifests/${stamp}.json`, JSON.stringify(manifest));
  // Read back from the bucket, every checksum included.
  const { snapshot: kept } = await openArchive(env, stamp);
  return {
    stamp,
    tables: Object.fromEntries(
      await Promise.all(
        Object.entries(manifest.tables).map(async ([name, { rows, parts: list }]) => [
          name,
          { rows, sha256: await sha256(new TextEncoder().encode(list.map((part) => part.sha256).join("\n"))) },
        ]),
      ),
    ),
    files: manifest.files.map(({ path, size, sha256: sum }) => ({ path, size, sha256: sum })),
    broken_references: brokenReferences(kept),
  };
}

async function readPart(env: Env, key: string, expected: string): Promise<ArrayBuffer> {
  const object = await env.ARCHIVE.get(key);
  if (!object) throw new Stop(`the archive lacks ${key}`);
  const bytes = await object.arrayBuffer();
  if ((await sha256(bytes)) !== expected) throw new Stop(`the archive is damaged: ${key}`);
  return bytes;
}

export async function openArchive(env: Env, stamp?: string) {
  let name = stamp && `manifests/${stamp}.json`;
  if (!name) {
    let cursor: string | undefined;
    do {
      const list = await env.ARCHIVE.list({ prefix: "manifests/", cursor });
      name = list.objects.at(-1)?.key ?? name;
      cursor = list.truncated ? list.cursor : undefined;
    } while (cursor);
  }
  const object = name && (await env.ARCHIVE.get(name));
  if (!object) throw new Stop("there is no such archive");
  const manifest = await object.json<Manifest>();
  const snapshot: Snapshot = { tables: {}, files: manifest.files.map(({ path, type, size, sha256: sum }) => ({ path, type, size, sha256: sum })) };
  for (const table of LOAD_ORDER) {
    const { rows, parts } = manifest.tables[table.name];
    const list: Row[] = [];
    for (const part of parts) {
      const page = JSON.parse(new TextDecoder().decode(await readPart(env, part.key, part.sha256)));
      list.push(...rowsOf(table, table === USER ? page.users : page));
    }
    if (list.length !== rows) throw new Stop(`the archive is damaged: ${table.name}`);
    snapshot.tables[table.name] = list;
  }
  return { stamp: manifest.stamp, snapshot, file: async (path: string) => {
    const info = manifest.files.find((entry) => entry.path === path)!;
    return readPart(env, info.key, info.sha256);
  } };
}
