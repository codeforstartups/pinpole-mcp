#!/usr/bin/env node
/**
 * Integration smoke against a running Pinpole backend.
 * Requires PINPOLE_BASE_URL and PINPOLE_API_TOKEN or PINPOLE_DEV_USER_ID.
 */
import { callTool } from "./mcp-rpc.mjs";

const base = process.env.PINPOLE_BASE_URL?.trim();
if (!base) {
  console.error("Set PINPOLE_BASE_URL (e.g. http://localhost:3000)");
  process.exit(1);
}

const hasAuth =
  process.env.PINPOLE_API_TOKEN?.trim() || process.env.PINPOLE_DEV_USER_ID?.trim();
if (!hasAuth) {
  console.error("Set PINPOLE_API_TOKEN or PINPOLE_DEV_USER_ID");
  process.exit(1);
}

async function step(label, fn) {
  process.stdout.write(`${label}... `);
  try {
    await fn();
    console.log("ok");
  } catch (e) {
    console.log("FAILED");
    throw e;
  }
}

await step("list projects", async () => {
  const r = await callTool("pinpole_list_projects", {});
  if (!r?.content) throw new Error("no content");
});

await step("recommend connection", async () => {
  const r = await callTool("pinpole_recommend_connection", {
    source: { serviceType: "api-gateway" },
    target: { serviceType: "lambda" },
  });
  if (!r?.content) throw new Error("no content");
});

console.log("integration-local passed");
