#!/usr/bin/env node
/**
 * Smoke test: simulate embed link minting + pinpole_open_simulation_canvas tool.
 *
 * Requires PINPOLE_BASE_URL and PINPOLE_API_TOKEN or PINPOLE_DEV_USER_ID.
 * Optional: PROJECT_ID + WORKSPACE_ID to skip create/list steps.
 *
 * Usage:
 *   node scripts/test-simulation-canvas.mjs
 *   PROJECT_ID=… WORKSPACE_ID=… node scripts/test-simulation-canvas.mjs
 */
import { callTool } from "./mcp-rpc.mjs";

const base = (process.env.PINPOLE_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const token = process.env.PINPOLE_API_TOKEN?.trim();
const devUserId = process.env.PINPOLE_DEV_USER_ID?.trim();

if (!token && !devUserId) {
  console.error("Set PINPOLE_API_TOKEN or PINPOLE_DEV_USER_ID");
  process.exit(1);
}

const headers = { "Content-Type": "application/json" };
if (token) headers.Authorization = `Bearer ${token}`;
else headers["x-pinpole-dev-userid"] = devUserId;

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

let projectId = process.env.PROJECT_ID?.trim();
let workspaceId = process.env.WORKSPACE_ID?.trim();

await step("POST /api/embed/canvas-link mode=simulate", async () => {
  if (!projectId || !workspaceId) return;
  const res = await fetch(`${base}/api/embed/canvas-link`, {
    method: "POST",
    headers,
    body: JSON.stringify({ projectId, workspaceId, mode: "simulate" }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  if (!body.url?.includes("/embed/simulate")) {
    throw new Error(`expected /embed/simulate URL, got ${body.url}`);
  }
});

if (!projectId || !workspaceId) {
  await step("resolve project + workspace", async () => {
    const list = await callTool("pinpole_list_projects", {});
    const structured = list?.structuredContent ?? {};
    const projects = structured.projects ?? structured;
    const first = Array.isArray(projects) ? projects[0] : null;
    if (!first?.id) throw new Error("no projects — create one in Pinpole first");
    projectId = first.id;

    const ws = await callTool("pinpole_list_workspaces", { projectId });
    const wsList = ws?.structuredContent?.workspaces ?? ws?.structuredContent;
    const firstWs = Array.isArray(wsList) ? wsList[0] : null;
    if (!firstWs?.id) throw new Error("no workspaces — create one first");
    workspaceId = firstWs.id;
  });

  await step("POST /api/embed/canvas-link mode=simulate", async () => {
    const res = await fetch(`${base}/api/embed/canvas-link`, {
      method: "POST",
      headers,
      body: JSON.stringify({ projectId, workspaceId, mode: "simulate" }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? res.statusText);
    if (!body.url?.includes("/embed/simulate")) {
      throw new Error(`expected /embed/simulate URL, got ${body.url}`);
    }
  });
}

await step("pinpole_open_simulation_canvas", async () => {
  const r = await callTool("pinpole_open_simulation_canvas", { projectId, workspaceId });
  if (r?.isError) throw new Error(r.content?.[0]?.text ?? "tool error");
  const embedUrl = r?.structuredContent?.embedUrl;
  if (!embedUrl || !String(embedUrl).includes("/embed/simulate")) {
    throw new Error(`missing simulate embedUrl in structuredContent`);
  }
  if (!r.structuredContent?.capabilities?.includes("simulate")) {
    throw new Error("missing simulate capability in structuredContent");
  }
});

await step("pinpole_show_canvas alias", async () => {
  const r = await callTool("pinpole_show_canvas", { projectId, workspaceId });
  if (r?.isError) throw new Error(r.content?.[0]?.text ?? "tool error");
  if (!r?.structuredContent?.embedUrl?.includes("/embed/simulate")) {
    throw new Error("pinpole_show_canvas missing simulate embedUrl");
  }
});

console.log(`test-simulation-canvas passed (project=${projectId}, workspace=${workspaceId})`);
