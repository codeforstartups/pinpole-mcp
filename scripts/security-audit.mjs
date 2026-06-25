#!/usr/bin/env node
/**
 * Pinpole MCP — local security audit (automated checks).
 *
 * Usage:
 *   node scripts/security-audit.mjs
 *   PINPOLE_APP_URL=https://app.pinpole.cloud node scripts/security-audit.mjs
 *
 * Optional env:
 *   PINPOLE_APP_URL — run production OAuth/MCP probes (cloud-labs verify checks)
 *   PINPOLE_API_TOKEN — include introspect probe (never commit this token)
 */
import { execSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "..", "..");
const appUrl = process.env.PINPOLE_APP_URL?.trim()?.replace(/\/+$/, "");

let failures = 0;
let warnings = 0;

function fail(msg) {
  console.error(`FAIL  ${msg}`);
  failures++;
}

function warn(msg) {
  console.warn(`WARN  ${msg}`);
  warnings++;
}

function ok(msg) {
  console.log(`OK    ${msg}`);
}

function section(title) {
  console.log(`\n── ${title} ──`);
}

/** Recursively collect .ts/.mjs source files (exclude node_modules, dist). */
function sourceFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) sourceFiles(p, out);
    else if (/\.(ts|mjs)$/.test(name) && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

section("1. Dependency audit (npm audit)");
try {
  const raw = execSync("npm audit --json", { cwd: root, encoding: "utf8" });
  const report = JSON.parse(raw);
  const v = report.metadata?.vulnerabilities ?? {};
  const total = v.total ?? 0;
  if (total > 0) {
    fail(`npm audit found ${total} vulnerabilities (critical=${v.critical ?? 0}, high=${v.high ?? 0})`);
  } else {
    ok("npm audit — 0 known vulnerabilities in dependency tree");
  }
} catch (e) {
  const out = e.stdout?.toString() ?? e.message;
  if (out.includes("vulnerabilities")) fail("npm audit reported vulnerabilities — run: npm audit");
  else fail(`npm audit failed: ${out}`);
}

section("2. Hardcoded secrets scan (source only)");
const secretPatterns = [
  { name: "pp_live PAT literal", re: /pp_live_[a-zA-Z0-9]{8,}/ },
  { name: "ppmcp_at OAuth token literal", re: /ppmcp_at_[a-zA-Z0-9]{8,}/ },
  { name: "generic api_key assignment", re: /(?:api[_-]?key|secret)\s*[:=]\s*['"][^'"]{12,}['"]/i },
  { name: "private key block", re: /-----BEGIN (?:RSA )?PRIVATE KEY-----/ },
];

const files = sourceFiles(root);
let secretHits = 0;
for (const file of files) {
  const rel = relative(root, file);
  if (rel.startsWith("scripts/security-audit")) continue;
  const text = readFileSync(file, "utf8");
  for (const { name, re } of secretPatterns) {
    if (re.test(text)) {
      fail(`${rel}: possible ${name}`);
      secretHits++;
    }
  }
}
if (secretHits === 0) ok(`No hardcoded secret patterns in ${files.length} source files`);

section("3. Auth & dev-bypass review");
const httpServer = readFileSync(join(root, "http-server.ts"), "utf8");
if (httpServer.includes("PINPOLE_DEV_USER_ID") && httpServer.includes("authenticateRequest")) {
  ok("HTTP auth uses introspection; dev bypass documented in authenticateRequest");
  warn("Ensure PINPOLE_DEV_USER_ID is never set in production HTTP deployments");
}
const client = readFileSync(join(root, "lib/client.ts"), "utf8");
if (client.includes("x-pinpole-dev-userid")) {
  warn("Dev header x-pinpole-dev-userid exists — production app must gate with ALLOW_DEV_USER_HEADER=1");
}

section("4. Package metadata (registry readiness)");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (!pkg.mcpName) {
  warn("package.json missing mcpName (required for official MCP Registry ownership proof)");
}
if (!pkg.repository?.url) {
  fail("package.json missing repository.url");
} else {
  ok(`repository: ${pkg.repository.url}`);
}
if (pkg.version) ok(`version: ${pkg.version}`);

section("5. Smoke tests");
try {
  execSync("node scripts/smoke-test.mjs", { cwd: root, stdio: "pipe", encoding: "utf8" });
  ok("stdio smoke test (tools/list) passed");
} catch (e) {
  fail(`smoke test failed — run: npm test\n${e.stderr ?? e.message}`);
}

section("6. Production OAuth / MCP probes (optional)");
if (!appUrl) {
  warn("Set PINPOLE_APP_URL=https://app.pinpole.cloud to run remote auth checks");
} else {
  async function remoteChecks() {
    async function assertStatus(label, url, init, expectStatus) {
      const res = await fetch(url, { ...init, redirect: "manual" });
      const loc = res.headers.get("location") ?? "";
      if (res.status >= 300 && res.status < 400 && loc.includes("/login")) {
        fail(`${label}: redirect to login (${res.status}) — OAuth discovery blocked`);
        return;
      }
      if (expectStatus !== undefined && res.status !== expectStatus) {
        fail(`${label}: expected HTTP ${expectStatus}, got ${res.status}`);
        return;
      }
      ok(`${label}: HTTP ${res.status}`);
    }

    await assertStatus(
      "POST /mcp unauthenticated",
      `${appUrl}/mcp`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
      401,
    );

    const prm = await fetch(`${appUrl}/.well-known/oauth-protected-resource`, {
      headers: { Accept: "application/json" },
      redirect: "manual",
    });
    if (!prm.ok) fail(`PRM: HTTP ${prm.status}`);
    else {
      const body = await prm.json();
      if (!body.resource?.endsWith("/mcp")) fail(`PRM resource must end with /mcp`);
      else ok(`PRM resource=${body.resource}`);
    }

    const token = process.env.PINPOLE_API_TOKEN?.trim();
    if (token) {
      const intro = await fetch(`${appUrl}/api/mcp/introspect`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ token }),
      });
      const body = await intro.json();
      if (!body.active) fail("token introspection returned active=false");
      else ok(`introspection active sub=${body.sub}`);
    } else {
      warn("Set PINPOLE_API_TOKEN to verify introspection (do not log or commit the token)");
    }
  }

  await remoteChecks();
}

section("Summary");
console.log(`Failures: ${failures}  Warnings: ${warnings}`);
if (failures > 0) {
  console.log("\nManual follow-ups:");
  console.log("  • Review cloud-labs OAuth: node ../cloud-labs/scripts/verify-mcp-oauth.mjs <app-url>");
  console.log("  • Manifest scan: mcp-registry-risk-scanner on server.json before registry publish");
  console.log("  • Source audit: https://github.com/ModelContextProtocol-Security/mcpserver-audit");
  process.exit(1);
}
console.log("\nAutomated checks passed. Complete manual review (see docs/SECURITY_AUDIT.md).");
process.exit(warnings > 0 ? 0 : 0);
