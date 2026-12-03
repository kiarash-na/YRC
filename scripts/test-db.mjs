#!/usr/bin/env node
/**
 * Database tests (supabase/tests/*.test.sql) against the linked Supabase
 * project, through the Management API's SQL endpoint.
 *
 *   pnpm test:db                                   run every test file
 *   pnpm test:db -- --dry-run-migration supabase/migrations/0014_x.sql
 *                                                  apply a migration first,
 *                                                  inside the same aborted
 *                                                  transaction (try before apply)
 *
 * Never persists anything: each test file is one DO block that always ends
 * by raising an exception (TESTS PASSED / TESTS FAILED + a log), which rolls
 * the whole request back — including a dry-run migration.
 *
 * Needs SUPABASE_ACCESS_TOKEN (a personal access token). The project ref
 * defaults to the one in .mcp.json; override with SUPABASE_PROJECT_REF.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error("SUPABASE_ACCESS_TOKEN is not set — skipping database tests.");
  process.exit(process.env.CI ? 1 : 0);
}

function projectRef() {
  if (process.env.SUPABASE_PROJECT_REF) return process.env.SUPABASE_PROJECT_REF;
  const mcp = JSON.parse(readFileSync(".mcp.json", "utf8"));
  const url = new URL(mcp.mcpServers.supabase.url);
  return url.searchParams.get("project_ref");
}

const args = process.argv.slice(2).filter((a) => a !== "--");
let migration = "";
const files = [];
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--dry-run-migration") migration = readFileSync(args[++i], "utf8");
  else files.push(args[i]);
}
const testFiles = files.length
  ? files
  : readdirSync("supabase/tests")
      .filter((f) => f.endsWith(".test.sql"))
      .sort()
      .map((f) => join("supabase/tests", f));

const ref = projectRef();
let failed = 0;
for (const file of testFiles) {
  const sql = readFileSync(file, "utf8");
  const query = migration ? `begin;\n${migration}\n${sql}` : sql;
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  let message = text;
  try {
    message = JSON.parse(text).message ?? text;
  } catch {
    // not JSON — keep the raw body
  }
  const report = message.replace(/^Failed to run sql query: ERROR:\s+P0001:\s*/, "").replace(/\nCONTEXT:[\s\S]*$/, "");
  const passed = report.startsWith("TESTS PASSED");
  if (!passed) failed += 1;
  console.log(`\n${passed ? "✓" : "✗"} ${file}\n${report}`);
}

process.exit(failed ? 1 : 0);
