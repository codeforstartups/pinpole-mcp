#!/usr/bin/env node
import { callTool } from "./mcp-rpc.mjs";

const name = process.argv[2];
const argsJson = process.argv[3] ?? "{}";

if (!name) {
  console.error("Usage: node scripts/tool-call.mjs <tool_name> '<json_args>'");
  process.exit(1);
}

let args;
try {
  args = JSON.parse(argsJson);
} catch (e) {
  console.error("Invalid JSON args:", e.message);
  process.exit(1);
}

const result = await callTool(name, args);
console.log(JSON.stringify(result, null, 2));
