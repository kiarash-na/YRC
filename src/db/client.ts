import { env } from "cloudflare:workers";

/**
 * The one way to the database. Nothing in src/db/ imports anything from Next,
 * and nothing outside src/db/ writes SQL.
 *
 * Lists of ids go in as one JSON value (`IN (SELECT value FROM json_each(?1))`),
 * because D1 takes at most 100 values per query.
 */
export type Value = string | number | null;

/** The present moment in the form of our time columns, by the clock of the database. */
export const NOW = "(strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z')";

/**
 * A prepared statement. Values are numbered (?1, ?2 …), so statements of one
 * batch can share a list: values a statement doesn't use are left out.
 */
export function sql(text: string, values: readonly Value[] = []): D1PreparedStatement {
  const highest = Math.max(0, ...[...text.matchAll(/\?(\d+)/g)].map((match) => Number(match[1])));
  return env.DB.prepare(text).bind(...values.slice(0, highest));
}

export async function all<T>(text: string, values?: readonly Value[]): Promise<T[]> {
  return (await sql(text, values).all<T>()).results;
}

export async function first<T>(text: string, values?: readonly Value[]): Promise<T | null> {
  return sql(text, values).first<T>();
}

/** Writes and says how many rows the statement itself changed. */
export async function run(text: string, values?: readonly Value[]): Promise<number> {
  return (await sql(text, values).all()).meta.changes;
}

/** All or nothing, one after the other, with nobody in between. */
export async function batch(...statements: D1PreparedStatement[]): Promise<Record<string, unknown>[][]> {
  return (await env.DB.batch<Record<string, unknown>>(statements)).map((result) => result.results);
}

export const list = (values: readonly (string | number)[]): string => JSON.stringify([...new Set(values)]);

/** Columns a caller may set; every other name is a mistake in the code. */
type Row = Record<string, unknown>;

/** JSON columns take objects and lists, yes/no columns take booleans. */
export function toValue(value: unknown): Value {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" || typeof value === "number") return value;
  return JSON.stringify(value);
}

function names(row: Row, allowed: readonly string[]): string[] {
  const keys = Object.keys(row).filter((key) => row[key] !== undefined);
  const unknown = keys.filter((key) => !allowed.includes(key));
  if (unknown.length) throw new Error(`Unknown column: ${unknown.join(", ")}`);
  return keys;
}

export function insert(table: string, allowed: readonly string[], row: Row, end = ""): D1PreparedStatement {
  const keys = names(row, allowed);
  return sql(
    `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map((_, i) => `?${i + 1}`).join(", ")}) ${end}`,
    keys.map((key) => toValue(row[key])),
  );
}

/** `where` uses ?1 for `id`. */
export function update(table: string, allowed: readonly string[], id: Value, row: Row, end = "WHERE id = ?1"): D1PreparedStatement {
  const keys = names(row, allowed);
  return sql(`UPDATE ${table} SET ${keys.map((key, i) => `${key} = ?${i + 2}`).join(", ")} ${end}`, [
    id,
    ...keys.map((key) => toValue(row[key])),
  ]);
}

/** Which unique rule or check a failed write broke, for the messages in the forms. */
export function isDuplicate(error: unknown): boolean {
  return /UNIQUE constraint failed/.test(String((error as Error)?.message ?? error));
}

/** What a caller gets back: yes/no as booleans, lists and objects as such. */
export function decode<T>(row: Record<string, unknown>, shape: { flags?: readonly string[]; json?: readonly string[] }): T {
  const out = { ...row };
  for (const key of shape.flags ?? []) if (key in out && out[key] !== null) out[key] = out[key] === 1;
  for (const key of shape.json ?? []) if (typeof out[key] === "string") out[key] = JSON.parse(out[key] as string);
  return out as T;
}
