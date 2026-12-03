#!/usr/bin/env node
/**
 * Docs link check (`pnpm docs:check`, run in CI): every relative link in
 * every Markdown file must point at a file or folder that exists, and every
 * `@file.md` import line (CLAUDE.md → AGENTS.md) must resolve. Web links,
 * mailto: and #anchors are not checked; fenced code blocks are skipped.
 * Exits 1 and lists the broken links if there are any.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set(["node_modules", "test-results", "playwright-report", "certificates", "public"]);
const LINK = /\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\)/g;
const IMPORT = /^@(\S+\.md)\s*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

function* markdownFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    // Dot-folders (.git, .next, .claude, .agents) hold no project docs.
    if (entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* markdownFiles(path);
    } else if (entry.name.endsWith(".md")) {
      yield path;
    }
  }
}

function targets(text) {
  const found = [];
  let fence = null;
  text.split("\n").forEach((line, i) => {
    const marker = line.match(FENCE)?.[1];
    if (marker) {
      if (fence === null) fence = marker[0];
      else if (marker[0] === fence) fence = null;
      return;
    }
    if (fence !== null) return;
    const imported = line.match(IMPORT);
    if (imported) found.push({ line: i + 1, target: imported[1] });
    // Inline code can hold link-shaped text that isn't a link.
    for (const match of line.replace(/`[^`]*`/g, "").matchAll(LINK)) {
      found.push({ line: i + 1, target: match[1].replace(/^<|>$/g, "") });
    }
  });
  return found;
}

const broken = [];
let checked = 0;
for (const file of markdownFiles(ROOT)) {
  for (const { line, target } of targets(readFileSync(file, "utf8"))) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
    const path = decodeURIComponent(target.split("#")[0].split("?")[0]);
    if (!path) continue;
    checked += 1;
    const absolute = path.startsWith("/") ? join(ROOT, path) : resolve(dirname(file), path);
    if (!existsSync(absolute)) broken.push(`${relative(ROOT, file)}:${line} → ${target}`);
  }
}

if (broken.length > 0) {
  console.error(`Broken doc links (${broken.length}):\n${broken.map((b) => `  ${b}`).join("\n")}`);
  process.exit(1);
}
console.log(`Doc links OK (${checked} checked).`);
