/** Stands in for the module `cloudflare:workers` in unit tests; tests/helpers/db.ts fills it. */
export const env = {} as Record<string, unknown>;
export const waitUntil = (promise: Promise<unknown>) => void promise;
/** The Worker's own entrypoints; a test puts in what it needs. */
export const exports = {} as Record<string, unknown>;
export class WorkerEntrypoint {
  constructor(
    readonly ctx: unknown = {},
    readonly env: unknown = {},
  ) {}
}
