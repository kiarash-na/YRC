import { OLD_TABLES, OLD_VIEWS, FORMATS, Stop, type OldLogin, type Table } from "./tables.ts";

/** Reading the old side. Nothing here can change anything there: see `allowed`. */
export const BUCKET = "event-routes";
const PAGE = 1000;

export interface Source {
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
}

/**
 * The only calls that leave this Worker: reading a table we know, the logins,
 * the names of the buckets and the files of one. The one POST lists files and changes nothing.
 * No `/rpc/`: a function of the database could write, even when it is read.
 */
export function allowed(method: string, address: URL, base: string): boolean {
  const own = new URL(base);
  if (own.hostname === "api.supabase.com" || address.origin !== own.origin || address.username || address.password) return false;
  if (own.protocol !== "https:" && own.hostname !== "127.0.0.1") return false;
  const path = address.pathname;
  if (/%2e|%2f|%5c|\\/i.test(path)) return false;
  if (method === "POST") return path === `/storage/v1/object/list/${BUCKET}`;
  if (method !== "GET") return false;
  return (
    path === "/rest/v1/" ||
    OLD_TABLES.some((table) => path === `/rest/v1/${table.name}`) ||
    path === "/auth/v1/admin/users" ||
    path === "/storage/v1/bucket" ||
    (path.startsWith(`/storage/v1/object/${BUCKET}/`) && !path.endsWith("/"))
  );
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface Answer {
  headers: Headers;
  bytes: Uint8Array<ArrayBuffer>;
}

/** One reading call, tried again when the connection breaks, also in the middle of the answer. */
export async function call(
  source: Source,
  method: string,
  path: string,
  { headers = {}, body, wait = 200 }: { headers?: Record<string, string>; body?: unknown; wait?: number } = {},
): Promise<Answer> {
  const address = new URL(path, source.SUPABASE_URL);
  if (!allowed(method, address, source.SUPABASE_URL)) throw new Stop(`refused: ${method} ${address.pathname}`);
  let last = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt) await pause(wait * 2 ** attempt);
    try {
      const response = await fetch(address, {
        method,
        redirect: "manual",
        headers: {
          apikey: source.SUPABASE_SECRET_KEY,
          authorization: `Bearer ${source.SUPABASE_SECRET_KEY}`,
          ...(body !== undefined && { "content-type": "application/json" }),
          ...headers,
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (response.ok) return { headers: response.headers, bytes };
      last = String(response.status);
      // Supabase can answer 401 for a moment while a new key spreads.
      if (response.status < 500 && response.status !== 429 && response.status !== 401) break;
    } catch {
      last = "the connection broke";
    }
  }
  throw new Stop(`the old side didn't answer ${address.pathname.split("/").slice(0, 5).join("/")}: ${last}`);
}

const read = (answer: Answer): unknown => JSON.parse(new TextDecoder().decode(answer.bytes));

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/** What Supabase says about its tables, next to what we know. */
export async function describe(source: Source) {
  const answer = await call(source, "GET", "/rest/v1/");
  const { definitions = {} } = read(answer) as { definitions?: Record<string, { properties?: Record<string, { format?: string }> }> };
  const problems: string[] = [];
  const tables: Record<string, Record<string, string>> = {};
  for (const [name, { properties = {} }] of Object.entries(definitions)) {
    if (OLD_VIEWS.includes(name)) continue;
    tables[name] = Object.fromEntries(Object.entries(properties).map(([column, { format = "?" }]) => [column, format]));
    const known = OLD_TABLES.find((table) => table.name === name);
    if (!known) {
      problems.push(`unknown table ${name}`);
      continue;
    }
    for (const [column, format] of Object.entries(tables[name])) {
      const kind = known.columns[column];
      if (!kind) problems.push(`unknown column ${name}.${column}`);
      else if (!FORMATS[kind].includes(format)) problems.push(`${name}.${column} is ${format}, not ${FORMATS[kind].join(" or ")}`);
    }
    for (const column of Object.keys(known.columns)) if (!(column in tables[name])) problems.push(`missing column ${name}.${column}`);
  }
  for (const table of OLD_TABLES) if (!(table.name in tables)) problems.push(`missing table ${table.name}`);
  return { tables, problems, raw: answer.bytes };
}

export async function countRows(source: Source, table: Table): Promise<number> {
  const { headers } = await call(source, "GET", `/rest/v1/${table.name}?select=${table.key[0]}&limit=1`, { headers: { prefer: "count=exact" } });
  const total = Number(/\/(\d+)$/.exec(headers.get("content-range") ?? "")?.[1] ?? NaN);
  if (!Number.isInteger(total)) throw new Stop(`${table.name}: no number of rows`);
  return total;
}

export interface Page<T> {
  bytes: Uint8Array<ArrayBuffer>;
  rows: T[];
}
type OldRow = Record<string, unknown>;

/** The next page starts after the last key, so rows that come or go meanwhile move nothing. */
function after(table: Table, last: OldRow | undefined): string {
  if (!last) return "";
  const [a, b] = table.key;
  const value = (column: string) => encodeURIComponent(String(last[column]));
  return b
    ? `&or=(${a}.gt.${value(a)},and(${a}.eq.${value(a)},${b}.gt.${value(b)}))`
    : `&${a}=gt.${value(a)}`;
}

/** All pages of a table; read again when the number of rows changed meanwhile. */
export async function readTable(source: Source, table: Table): Promise<Page<OldRow>[]> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const pages: Page<OldRow>[] = [];
    let last: OldRow | undefined;
    for (;;) {
      const order = table.key.map((column) => `${column}.asc`).join(",");
      const answer = await call(source, "GET", `/rest/v1/${table.name}?select=*&order=${order}&limit=${PAGE}${after(table, last)}`);
      const rows = read(answer) as OldRow[];
      // Not "fewer than a page": the old side may give smaller pages than asked for.
      if (rows.length === 0) break;
      pages.push({ bytes: answer.bytes, rows });
      last = rows.at(-1);
    }
    const seen = new Set(pages.flatMap((page) => page.rows.map((row) => table.key.map((column) => row[column]).join("/"))));
    if (seen.size === pages.reduce((sum, page) => sum + page.rows.length, 0) && seen.size === (await countRows(source, table))) return pages;
  }
  throw new Stop(`${table.name}: rows kept changing while they were read. Try again.`);
}

// ---------------------------------------------------------------------------
// Logins and files
// ---------------------------------------------------------------------------

export async function readLogins(source: Source): Promise<Page<OldLogin>[]> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const pages: Page<OldLogin>[] = [];
    let total = NaN;
    for (let page = 1; ; page++) {
      const answer = await call(source, "GET", `/auth/v1/admin/users?page=${page}&per_page=${PAGE}`);
      total = Number(answer.headers.get("x-total-count") ?? NaN);
      const { users } = read(answer) as { users: OldLogin[] };
      if (users.length === 0) break;
      pages.push({ bytes: answer.bytes, rows: users });
    }
    if (!Number.isInteger(total)) throw new Stop("logins: no number of logins");
    const ids = pages.flatMap((page) => page.rows.map((login) => login.id));
    // Numbered pages shift when somebody signs up meanwhile: then once more.
    if (new Set(ids).size === ids.length && ids.length === total) return pages;
  }
  throw new Stop("logins kept changing while they were read. Try again.");
}

export interface OldFile {
  path: string;
  type: string;
}

/** The names of all buckets, to look at. Only one is copied. */
export const listBuckets = async (source: Source): Promise<string[]> =>
  (read(await call(source, "GET", "/storage/v1/bucket")) as { name: string }[]).map((bucket) => bucket.name).sort();

/** The list comes in numbered parts, which shift when a file comes or goes: read until two readings are the same. */
export async function listFiles(source: Source): Promise<OldFile[]> {
  let last = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const files = await listFolder(source, "");
    const text = JSON.stringify(files);
    if (text === last && new Set(files.map((file) => file.path)).size === files.length) return files;
    last = text;
  }
  throw new Stop("the list of files kept changing while it was read. Try again.");
}

async function listFolder(source: Source, folder: string): Promise<OldFile[]> {
  const files: OldFile[] = [];
  for (let offset = 0; ; ) {
    const answer = await call(source, "POST", `/storage/v1/object/list/${BUCKET}`, {
      body: { prefix: folder, limit: 100, offset, sortBy: { column: "name", order: "asc" } },
    });
    const entries = read(answer) as { name: string; id: string | null; metadata: { mimetype?: string } | null }[];
    if (entries.length === 0) return files;
    offset += entries.length;
    for (const entry of entries) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.id === null) files.push(...(await listFolder(source, path)));
      else files.push({ path, type: entry.metadata?.mimetype ?? "application/gpx+xml" });
    }
  }
}

export const readFile = async (source: Source, path: string): Promise<Uint8Array<ArrayBuffer>> =>
  (await call(source, "GET", `/storage/v1/object/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`)).bytes;
