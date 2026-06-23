#!/usr/bin/env node
/**
 * Bundle MCP App HTML for inline chat rendering (Cursor / Claude MCP Apps).
 */
import * as esbuild from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "dist", "mcp-apps");
const outFile = join(outDir, "canvas.html");

const shellStyles = `
    html, body { margin: 0; padding: 0; width: 100%; background: #fafafa; font-family: system-ui, sans-serif; }
    #status {
      display: flex; align-items: center; justify-content: center;
      min-height: 280px; color: #6b7280; font-size: 14px; line-height: 1.4;
      padding: 16px; text-align: center;
    }
    #canvas-wrap { display: none; padding: 0 0 8px; }
    #canvas-title {
      padding: 10px 14px 6px; font-size: 13px; font-weight: 600; color: #374151;
      border-bottom: 1px solid #e5e7eb; background: #fff;
    }
    #diagram { display: block; width: 100%; background: #fafafa; }
`;

const shellBody = `
  <div id="status">Loading Pinpole canvas…</div>
  <div id="canvas-wrap">
    <div id="canvas-title">Pinpole architecture</div>
    <svg id="diagram" role="img" aria-label="Architecture diagram"></svg>
  </div>`;

// Inline the bundle for a single-file MCP resource (hosts fetch one HTML document).
const built = await esbuild.build({
  entryPoints: [join(root, "lib", "mcp-apps", "canvas-view.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  write: false,
});

await mkdir(outDir, { recursive: true });

const js = built.outputFiles[0].text;
const inlined = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Pinpole canvas</title>
  <style>${shellStyles}</style>
</head>
<body>
${shellBody}
  <script>${js}<\/script>
</body>
</html>`;

await writeFile(outFile, inlined);
console.log(`built MCP app: ${outFile} (${inlined.length} bytes)`);
