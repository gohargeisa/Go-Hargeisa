#!/usr/bin/env node
/**
 * Starts the website against the LOCAL Supabase test database only.
 *
 *   npm run dev:local-test            -> http://localhost:3006
 *   npm run dev:local-test -- --check -> validate the environment and exit
 *
 * How it stays off production:
 *   1. NODE_ENV=test: Next.js then loads .env.test.local and NEVER .env.local
 *      (the file that holds the production URL, keys and RESEND_API_KEY).
 *   2. Every SUPABASE / RESEND / VERCEL / database variable inherited from the
 *      shell is dropped before Next.js starts, so nothing can leak in.
 *   3. scripts/local-test-guard.mjs validates the result here AND again inside
 *      next.config.mjs (GH_LOCAL_TEST=1), after Next.js has loaded its env
 *      files: a non-local Supabase URL, a hosted-project key or any
 *      RESEND_API_KEY stops the server before it serves a single request.
 *   4. Builds go to .next-test, so this can run next to a normal `next dev`.
 *
 * The production environment files are never read or changed by this script.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { localTestEnvProblems } from "./local-test-guard.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
const portArg = args.find((a) => /^--port=\d+$/.test(a));
const port = portArg ? portArg.split("=")[1] : "3006";

function parseEnvFile(file) {
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

const testEnvFile = path.join(root, ".env.test.local");
if (!existsSync(testEnvFile)) {
  console.error("Missing .env.test.local — copy scripts/env.test.local.example and fill it from `npx supabase status -o env`.");
  process.exit(1);
}

// Files Next.js loads in test mode, in its own order: .env.test.local, .env.test, .env.
const fileEnv = {};
for (const name of [".env", ".env.test", ".env.test.local"]) {
  const file = path.join(root, name);
  if (existsSync(file)) Object.assign(fileEnv, parseEnvFile(file));
}

const childEnv = {};
for (const [key, value] of Object.entries(process.env)) {
  if (/SUPABASE|RESEND|VERCEL|DATABASE_URL|POSTGRES|GA_MEASUREMENT/i.test(key)) continue;
  childEnv[key] = value;
}
childEnv.NODE_ENV = "test";
childEnv.GH_LOCAL_TEST = "1";

const problems = localTestEnvProblems({ ...fileEnv, ...childEnv });
if (problems.length) {
  console.error("Refusing to start in local booking-test mode:\n  - " + problems.join("\n  - "));
  process.exit(1);
}
console.log(`Local test environment OK (Supabase: local; email: disabled). Port ${port}.`);
if (checkOnly) process.exit(0);

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, "dev", "-p", port], { cwd: root, env: childEnv, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
