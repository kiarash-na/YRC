/**
 * Which site a build is. Workers Builds sets WORKERS_CI_BRANCH; only a build
 * of exactly `main` is the real one, everything else is the test version.
 * Read by cloudflare.config.ts, next.config.ts and vite.config.ts.
 */
export const IS_MAIN_BUILD = process.env.WORKERS_CI_BRANCH === "main";
