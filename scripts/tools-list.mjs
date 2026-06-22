#!/usr/bin/env node
import { listTools } from "./mcp-rpc.mjs";

const tools = await listTools();
const names = tools.map((t) => t.name).sort();
console.log(`Registered tools (${names.length}):`);
for (const n of names) console.log(`  - ${n}`);
