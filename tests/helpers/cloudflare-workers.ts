/** Stands in for the module `cloudflare:workers` in unit tests; tests/helpers/db.ts fills it. */
export const env = {} as Record<string, unknown>;
export const waitUntil = (promise: Promise<unknown>) => void promise;
export class WorkerEntrypoint {}
