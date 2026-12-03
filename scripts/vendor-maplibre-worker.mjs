#!/usr/bin/env node
/**
 * Copies MapLibre's web worker into public/vendor/ so route maps load it from
 * our own origin instead of unpkg.com (no third-party request; see
 * /terms#cookies). Runs before `dev`, `dev:https` and `build`
 * (package.json); public/vendor/ is gitignored. Idempotent.
 *
 * The worker is a self-contained ES module (MapLibre starts it as a module
 * worker). It is served as .js so it gets a JavaScript MIME type (we send
 * X-Content-Type-Options: nosniff). Its sourceMappingURL line is stripped
 * because the .map file isn't copied.
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const pkgDir = path.dirname(require.resolve("maplibre-gl/package.json"));
const { version } = JSON.parse(await readFile(path.join(pkgDir, "package.json"), "utf8"));

const source = path.join(pkgDir, "dist", "maplibre-gl-worker.mjs");
const outDir = path.join(root, "public", "vendor");
const name = `maplibre-gl-worker-${version}.js`;
const target = path.join(outDir, name);

const code = (await readFile(source, "utf8")).replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, "\n");

await mkdir(outDir, { recursive: true });
for (const file of await readdir(outDir)) {
  if (/^maplibre-gl-worker-.+\.js$/.test(file) && file !== name) {
    await rm(path.join(outDir, file));
  }
}

let current = null;
try {
  current = await readFile(target, "utf8");
} catch {
  // Not there yet.
}
if (current !== code) await writeFile(target, code);
console.log(`vendor-maplibre-worker: public/vendor/${name}${current === code ? " (up to date)" : ""}`);
