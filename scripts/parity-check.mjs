#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { listTools } from "./mcp-rpc.mjs";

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
if (!expected.length) {
  console.error("parity-check FAILED — no MCP_TOOL rows in docs/PARITY.md");
  process.exit(1);
}

const tools = await listTools();
const actual = new Set(tools.map((t) => t.name));

const missing = expected.filter((n) => !actual.has(n));
const extra = [...actual].filter((n) => !expected.includes(n) && n.startsWith("pinpole_"));

if (missing.length) {
  console.error("parity-check FAILED — missing tools:");
  for (const m of missing) console.error(`  - ${m}`);
  process.exit(1);
}

console.log(`parity-check passed: ${expected.length} expected tools registered (from docs/PARITY.md)`);
if (extra.length) {
  console.log(`note: ${extra.length} additional pinpole_ tools: ${extra.join(", ")}`);
}
