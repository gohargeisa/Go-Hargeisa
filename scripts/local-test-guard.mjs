/**
 * Local booking-test guard.
 *
 * Used by next.config.mjs (when GH_LOCAL_TEST=1) and by
 * scripts/dev-local-test.mjs. It refuses to run the app in test mode unless
 * every Supabase setting points at the LOCAL Docker stack and no email
 * provider key is present, so a test can never write to production or send a
 * real email. It never prints a key or URL value.
 *
 * Plain JavaScript (no imports) so next.config.mjs can load it directly.
 */

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

/** Base64url JWT payload, or null when the value is not a JWT. */
function jwtPayload(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * Returns a list of problems (empty when the environment is safe for local
 * booking tests). Messages name the variable, never its value.
 */
export function localTestEnvProblems(env) {
  const problems = [];

  if (env.NODE_ENV !== "test") {
    problems.push(
      "NODE_ENV must be \"test\" — only then does Next.js skip .env.local (which holds the production settings).",
    );
  }

  const url = env.NEXT_PUBLIC_SUPABASE_URL || "";
  let parsed = null;
  try {
    parsed = new URL(url);
  } catch {
    problems.push("NEXT_PUBLIC_SUPABASE_URL is missing or not a URL.");
  }
  if (parsed && (!LOCAL_HOSTS.has(parsed.hostname) || parsed.protocol !== "http:")) {
    problems.push("NEXT_PUBLIC_SUPABASE_URL is not a local http://127.0.0.1 / localhost address.");
  }

  for (const [name, value] of Object.entries(env)) {
    if (/SUPABASE|DATABASE_URL|POSTGRES/i.test(name) && /supabase\.(co|com|net)|pooler\./i.test(String(value))) {
      problems.push(`${name} refers to a hosted Supabase project.`);
    }
  }

  // Local CLI keys are JWTs issued by "supabase-demo"; hosted project keys
  // carry the project "ref" (and a different issuer).
  for (const name of ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) {
    const value = env[name];
    if (!value) {
      problems.push(`${name} is missing.`);
      continue;
    }
    const payload = jwtPayload(value);
    if (!payload || payload.iss !== "supabase-demo" || payload.ref) {
      problems.push(`${name} is not a local Supabase CLI key.`);
    }
  }

  if (env.RESEND_API_KEY) {
    problems.push("RESEND_API_KEY is set — emails could really be sent. Test mode never loads an email key.");
  }
  if (env.VERCEL_OIDC_TOKEN || env.NEXT_PUBLIC_GA_MEASUREMENT_ID) {
    problems.push("Production-only variables are present (VERCEL_OIDC_TOKEN / NEXT_PUBLIC_GA_MEASUREMENT_ID) — .env.local appears to have been loaded.");
  }

  return problems;
}

/** Throws (with every problem listed) unless the environment is local-only. */
export function assertLocalTestEnv(env) {
  const problems = localTestEnvProblems(env);
  if (problems.length) {
    throw new Error(
      "Refusing to start in local booking-test mode:\n  - " +
        problems.join("\n  - ") +
        "\nSee scripts/env.test.local.example.",
    );
  }
}
