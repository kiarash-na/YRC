import { readdirSync, readFileSync } from "node:fs";

import { Miniflare } from "miniflare";
import { afterAll, beforeAll } from "vitest";

import { env } from "./cloudflare-workers";

/** Statements of a .sql file; the ones inside BEGIN … END; stay together. */
export function statements(text: string): string[] {
  const out: string[] = [];
  let open = "";
  for (const line of text.split("\n")) {
    if (/^\s*(--.*)?$/.test(line)) continue;
    open += `${line}\n`;
    const trigger = /^\s*CREATE TRIGGER/i.test(open);
    if (trigger ? /^END;/.test(line) : /;\s*(--.*)?$/.test(line)) {
      out.push(open.trim());
      open = "";
    }
  }
  if (open.trim()) out.push(open.trim());
  return out;
}

export function readSql(folder: string): string[] {
  return readdirSync(folder)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .flatMap((file) => statements(readFileSync(`${folder}/${file}`, "utf8")));
}

/** A real, empty D1 with our migrations, two buckets, and a Worker beside them. */
export async function startWorker(script = "export default { fetch: () => new Response() }", texts: Record<string, string> = {}, folders: string[] = []) {
  const miniflare = new Miniflare({
    workers: [
      {
        config: {
          name: "tests",
          compatibilityDate: "2026-12-01",
          manifest: {
            mainModule: "index.js",
            modulesRoot: "/",
            modules: { "index.js": { type: "esm", contents: script } },
          },
          env: {
            DB: { type: "d1", id: "tests" },
            FILES: { type: "r2", name: "tests" },
            MEDIA: { type: "r2", name: "media" },
            IMAGES: { type: "images" },
            ARCHIVE: { type: "r2", name: "archive" }, // only tools/move/ has one
            ...Object.fromEntries(Object.entries(texts).map(([name, value]) => [name, { type: "text" as const, value }])),
          },
        },
      },
    ],
  });
  const database = await miniflare.getD1Database("DB");
  for (const folder of ["migrations", ...folders]) {
    const all = readSql(folder);
    for (let i = 0; i < all.length; i += 50) await database.batch(all.slice(i, i + 50).map((text) => database.prepare(text)));
  }
  env.DB = database;
  env.FILES = await miniflare.getR2Bucket("FILES");
  env.MEDIA = streaming((await miniflare.getR2Bucket("MEDIA")) as unknown as R2Bucket);
  env.IMAGES = (await miniflare.getBindings<{ IMAGES: ImagesBinding }>()).IMAGES;
  env.ARCHIVE = await miniflare.getR2Bucket("ARCHIVE");
  return miniflare;
}

/** Outside a Worker a bucket takes no stream: read it first, and check the promised length. */
function streaming(bucket: R2Bucket): R2Bucket {
  return new Proxy(bucket, {
    get(target, name) {
      if (name === "put") {
        return async (key: string, value: unknown, options?: R2PutOptions) =>
          target.put(key, value instanceof ReadableStream ? await new Response(value as BodyInit).arrayBuffer() : (value as ArrayBuffer), options);
      }
      const own = Reflect.get(target, name) as unknown;
      return typeof own === "function" ? own.bind(target) : own;
    },
  });
}

if (!("FixedLengthStream" in globalThis)) {
  Object.assign(globalThis, {
    FixedLengthStream: class extends TransformStream<Uint8Array, Uint8Array> {
      constructor(size: number) {
        let seen = 0;
        super({
          transform(chunk, controller) {
            seen += chunk.length;
            if (seen > size) throw new TypeError("more bytes than promised");
            controller.enqueue(chunk);
          },
          flush() {
            if (seen !== size) throw new TypeError("fewer bytes than promised");
          },
        });
      }
    },
  });
}

/** The same for the tests of one file that need only the database. */
export function withDatabase(...folders: string[]): void {
  let miniflare: Miniflare | undefined;
  beforeAll(async () => {
    miniflare = await startWorker(undefined, {}, folders);
  }, 60_000);
  afterAll(() => miniflare?.dispose());
}

export const db = () => env.DB as D1Database;
export const query = async <T = Record<string, unknown>>(text: string, ...values: unknown[]) =>
  (await db().prepare(text).bind(...values).all<T>()).results;

/** An invented member; returns the id. */
export async function addMember(name = "Test", more: { email?: string; confirmed?: boolean; athlete?: number } = {}): Promise<string> {
  const id = crypto.randomUUID();
  const at = new Date().toISOString();
  await query(
    `INSERT INTO "user" (id, email, "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?)`,
    id,
    more.email ?? `${id}@example.test`,
    Number(more.confirmed ?? true),
    at,
    at,
  );
  await query(`UPDATE profiles SET first_name = ?, strava_athlete_id = ? WHERE id = ?`, name, more.athlete ?? null, id);
  return id;
}

/** An invented event `days` after the Berlin day of `now`; returns the id. */
export async function addEvent(days = 10, more: Record<string, string | number | null> = {}, now = new Date()): Promise<string> {
  const { addDays, berlinDay } = await import("@/db/time");
  const id = crypto.randomUUID();
  const row: Record<string, unknown> = {
    id,
    slug: `test-${id}`,
    title: "Test event",
    excerpt: "x",
    cover: "/x.jpg",
    event_date: addDays(berlinDay(now), days),
    location: "L",
    city: "C",
    category: "training",
    ...more,
  };
  const keys = Object.keys(row);
  await query(`INSERT INTO events (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, ...Object.values(row));
  return id;
}
