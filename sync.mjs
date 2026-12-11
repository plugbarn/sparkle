// Copies Sparkle's files, unchanged, from the PlugBarn site's last commit (git HEAD, never unsaved work) into src/
// and refuses to finish if anything looks like a secret. The site is the one source of truth: never edit src/ by hand,
// change the site, deploy, then run this again.
// Usage: node sync.mjs <path to websites/plugbarn>
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const FILES = [
  // the MCP endpoint and its sign-in metadata
  "app/mcp/route.ts",
  "app/.well-known/oauth-protected-resource/route.ts",
  "app/.well-known/oauth-protected-resource/mcp/route.ts",
  "app/.well-known/oauth-authorization-server/route.ts",
  // the consent screen (Allow / Deny) and disconnect
  "app/oauth/consent/page.tsx",
  "components/ConsentForm.tsx",
  "app/api/oauth/decision/route.ts",
  "app/api/oauth/disconnect/route.ts",
  // tools and what they read
  "lib/mcp.ts",
  "lib/connector.ts",
  "lib/oauth-meta.ts",
  "lib/auth.ts",
  "lib/db.ts",
  "lib/rate.ts",
  "lib/store.ts",
  "lib/fresh.ts",
  "lib/merged.ts",
  "lib/set.ts",
  "lib/instances.ts",
  "lib/filter.ts",
  "lib/install.ts",
  "lib/guard.ts",
  "lib/claude-facts.ts",
  "lib/ais.ts",
  "lib/types.ts",
  "lib/site.ts",
  // tests for the logic above
  "lib/connector.test.ts",
  "lib/instances.test.ts",
  "lib/set.test.ts",
  // the tables Sparkle reads and writes, with their row-level security
  "supabase/migrations/0006_account.sql",
  "supabase/migrations/0007_profiles_instances.sql",
  "supabase/migrations/0008_connections.sql",
];

// Anything that looks like a credential.
export const SECRET = [
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // JWT (Supabase anon/service keys)
  /sb_(secret|publishable)_[A-Za-z0-9_-]{10,}/,
  /\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]{10,}/,
  /gh[pousr]_[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/,
  /AIza[0-9A-Za-z_-]{30,}/,
  /sk-(ant|proj)-[A-Za-z0-9_-]{10,}/,
  /GOCSPX-[A-Za-z0-9_-]{10,}/,
  /whsec_[A-Za-z0-9]{10,}/,
  /hooks\.slack\.com\/services\//,
  /postgres(ql)?:\/\/[^\s"'`]*:[^\s"'`@]+@/, // connection string with a password
  /[a-z]{20}\.supabase\.co/, // the project's own address
  /(KEY|SECRET|PASSWORD|TOKEN)\s*[:=]\s*["'`][^"'`$]{8,}/i, // a hard-coded value, not process.env
];

// Public by design: the IndexNow key is served at /<key>.txt so Bing can confirm the site.
const ALLOW = [/^export const INDEXNOW_KEY = "[0-9a-f]{32}";$/];

export function scan(dir) {
  const hits = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      if (f === ".git" || f === "node_modules" || f === "sync.mjs") continue; // sync.mjs holds the patterns themselves
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else readFileSync(p, "utf8").split("\n").forEach((line, i) => SECRET.some((r) => r.test(line)) && !ALLOW.some((r) => r.test(line.trim())) && hits.push(`${p}:${i + 1}`));
    }
  };
  walk(dir);
  return hits;
}

if (process.argv[1]?.endsWith("sync.mjs")) {
  const from = process.argv[2];
  if (!from || !existsSync(join(from, "lib/mcp.ts"))) {
    console.error("Usage: node sync.mjs <path to websites/plugbarn>");
    process.exit(1);
  }
  const here = import.meta.dirname; // never touch the folder it happens to be run from
  rmSync(join(here, "src"), { recursive: true, force: true });
  for (const f of FILES) {
    const out = join(here, "src", f);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, execFileSync("git", ["-C", from, "show", `HEAD:./${f}`]));
  }
  const hits = scan(here);
  if (hits.length) {
    console.error("Looks like a secret, fix before committing:\n" + hits.join("\n"));
    process.exit(1);
  }
  console.log(`Copied ${FILES.length} files from the site's last commit into src/. Secret scan: clean.`);
}
