#!/usr/bin/env node
/**
 * E2E smoke checks for remote MCP HTTP mode.
 * Usage: PINPOLE_BASE_URL=https://app.pinpole.cloud node scripts/e2e-http.mjs
 * Optional: PINPOLE_API_TOKEN=pp_live_… for authenticated /mcp probe
 */
const base = (process.env.PINPOLE_BASE_URL ?? "http://127.0.0.1:3333").replace(/\/+$/, "");
const token = process.env.PINPOLE_API_TOKEN?.trim();

async function main() {
  const health = await fetch(`${base}/healthz`);
  if (!health.ok) throw new Error(`healthz failed: ${health.status}`);
  console.log("ok: GET /healthz");

  const wellKnown = await fetch(`${base}/.well-known/oauth-authorization-server`);
  if (!wellKnown.ok) {
    console.warn("skip: oauth-authorization-server (only on app.pinpole.cloud)");
  } else {
    const meta = await wellKnown.json();
    if (!meta.token_endpoint) throw new Error("missing token_endpoint in oauth metadata");
    console.log("ok: oauth-authorization-server");
  }

  if (token) {
    const intro = await fetch(`${base}/api/mcp/introspect`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ token }),
    });
    const body = await intro.json();
    if (!body.active) throw new Error("introspect inactive for provided token");
    console.log("ok: POST /api/mcp/introspect active=true sub=" + body.sub);
  } else {
    console.log("skip: introspect (set PINPOLE_API_TOKEN)");
  }

  console.log("e2e-http checks passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
