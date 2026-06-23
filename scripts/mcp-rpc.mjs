#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

let nextId = 1;

export function mcpEnv() {
  return {
    ...process.env,
    PINPOLE_BASE_URL: process.env.PINPOLE_BASE_URL ?? "https://app.pinpole.cloud",
  };
}

function parseJsonLines(text) {
  const results = [];
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    try {
      results.push(JSON.parse(t));
    } catch {
      // ignore non-json
    }
  }
  return results;
}

export async function stdioRpc(calls) {
  return new Promise((resolve, reject) => {
    const server = spawn("node", ["dist/server.js"], {
      cwd: ROOT,
      stdio: ["pipe", "pipe", "inherit"],
      env: mcpEnv(),
    });

    let out = "";
    server.stdout.on("data", (chunk) => {
      out += chunk.toString();
    });
    server.on("error", reject);

    const init = [
      {
        jsonrpc: "2.0",
        id: nextId++,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "mcp-rpc", version: "0" },
        },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      ...calls,
    ];

    server.stdin.write(init.map((m) => JSON.stringify(m)).join("\n") + "\n");

    setTimeout(() => {
      server.kill();
      resolve(parseJsonLines(out));
    }, 8000);
  });
}

export async function httpRpc(calls, baseUrl) {
  const url = `${baseUrl.replace(/\/+$/, "")}/mcp`;
  const token = process.env.PINPOLE_API_TOKEN?.trim();
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const results = [];
  for (const call of calls) {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(call),
    });
    const text = await res.text();
    try {
      results.push(JSON.parse(text));
    } catch {
      results.push({ error: text, status: res.status });
    }
  }
  return results;
}

export async function mcpCall(method, params = {}) {
  const callId = nextId++;
  const call = { jsonrpc: "2.0", id: callId, method, params };
  const httpBase = process.env.MCP_HTTP_URL?.trim();
  if (httpBase) {
    // Stateless HTTP: each POST is independent (no initialize handshake required).
    const responses = await httpRpc([call], httpBase);
    const match = responses.find((r) => r.id === callId);
    if (!match) throw new Error(`No response for ${method}: ${JSON.stringify(responses)}`);
    if (match.error) throw new Error(match.error.message ?? JSON.stringify(match.error));
    return match.result;
  }

  const responses = await stdioRpc([call]);
  const match = responses.find((r) => r.id === callId);
  if (!match) throw new Error(`No response for ${method}: ${JSON.stringify(responses)}`);
  if (match.error) throw new Error(match.error.message ?? JSON.stringify(match.error));
  return match.result;
}

export async function listTools() {
  const result = await mcpCall("tools/list", {});
  return result.tools ?? [];
}

export async function callTool(name, args = {}) {
  return mcpCall("tools/call", { name, arguments: args });
}
