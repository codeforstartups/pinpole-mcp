#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function expectedFromParityMd() {
  const md = readFileSync(path.join(__dirname, "../docs/PARITY.md"), "utf8");
  const tools = [];
  for (const line of md.split("\n")) {
    if (!line.includes("|") || !line.includes("MCP_TOOL")) continue;
    const cols = line.split("|").map((c) => c.trim().replace(/^`|`$/g, ""));
    const toolCol = cols[2];
    if (toolCol?.startsWith("pinpole_")) tools.push(toolCol);
  }
  return tools;
}

const expected = expectedFromParityMd();

const server = spawn("node", ["dist/server.js"], {
  cwd: path.resolve(__dirname, ".."),
  stdio: ["pipe", "pipe", "inherit"],
  env: { ...process.env, PINPOLE_BASE_URL: "https://app.pinpole.cloud" },
});

const messages = [
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}',
  '{"jsonrpc":"2.0","method":"notifications/initialized"}',
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}',
];

let out = "";
server.stdout.on("data", (chunk) => {
  out += chunk.toString();
});

server.stdin.write(messages.join("\n") + "\n");

setTimeout(() => {
  server.kill();
  const missing = expected.filter((name) => !out.includes(`"${name}"`));
  if (missing.length) {
    console.error("smoke test failed: missing tools in tools/list:");
    for (const m of missing) console.error(`  - ${m}`);
    process.exit(1);
  }
  console.log(`smoke test passed: ${expected.length} tools registered`);
}, 5000);
