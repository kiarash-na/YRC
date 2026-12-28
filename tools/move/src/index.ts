import { makeArchive, type Env } from "./archive.ts";
import { carry, changes, compare } from "./compare.ts";
import { empty, load } from "./new-side.ts";
import { countRows, describe, listFiles, readLogins } from "./supabase.ts";
import { OLD_TABLES, Stop } from "./tables.ts";

/** Moves the data of the old site to the new one (README.md). Run by hand, removed after the move. */
interface Order {
  stamp?: string;
  table?: string;
  id?: string;
  take_over?: boolean;
}

async function schema(env: Env) {
  const { tables, problems } = await describe(env);
  const rows: Record<string, number> = {};
  for (const table of OLD_TABLES) if (table.name in tables) rows[table.name] = await countRows(env, table);
  return {
    problems,
    tables: Object.fromEntries(Object.entries(tables).map(([name, columns]) => [name, { rows: rows[name] ?? null, columns }])),
    logins: (await readLogins(env)).reduce((sum, page) => sum + page.rows.length, 0),
    files: (await listFiles(env)).length,
  };
}

const COMMANDS: Record<string, (env: Env, order: Order) => Promise<unknown>> = {
  schema,
  archive: (env) => makeArchive(env),
  load: (env, { stamp }) => load(env, stamp),
  compare: (env, { stamp }) => compare(env, stamp),
  changes: (env, { stamp }) => changes(env, stamp),
  carry,
  empty,
};

async function mayRun(request: Request, env: Env): Promise<boolean> {
  if (!env.MOVE_TOKEN || env.MOVE_TOKEN.length < 32) return false;
  const digest = (text: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const [a, b] = await Promise.all([digest(request.headers.get("x-move-token") ?? ""), digest(env.MOVE_TOKEN)]);
  const [x, y] = [new Uint8Array(a), new Uint8Array(b)];
  return x.reduce((sum, byte, i) => sum | (byte ^ y[i]), 0) === 0;
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const name = new URL(request.url).pathname.slice(1);
    const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
    if (!command || request.method !== "POST" || !(await mayRun(request, env))) return new Response("Not found", { status: 404 });
    const headers = { "cache-control": "no-store" };
    try {
      const text = await request.text();
      return Response.json(await command(env, text ? JSON.parse(text) : {}), { headers });
    } catch (error) {
      // Messages of others may hold contents of the database; ours never do.
      if (error instanceof Stop) return Response.json({ stopped: error.message }, { status: 409, headers });
      return Response.json({ stopped: "an unexpected error", kind: (error as Error)?.name }, { status: 500, headers });
    }
  },
};
export default worker;
