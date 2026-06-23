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

const apps = [
  {
    entry: join(root, "lib", "mcp-apps", "canvas-view.ts"),
    outFile: join(outDir, "canvas.html"),
    title: "Pinpole canvas",
    body: `
  <div id="status">Loading Pinpole canvas…</div>
  <div id="canvas-wrap">
    <div id="canvas-title">Pinpole architecture</div>
    <div id="canvas-viewport">
      <svg id="diagram" role="img" aria-label="Architecture diagram" preserveAspectRatio="none"></svg>
      <div id="zoom-controls">
        <button id="zoom-in" type="button" aria-label="Zoom in" title="Zoom in">+</button>
        <button id="zoom-out" type="button" aria-label="Zoom out" title="Zoom out">−</button>
        <button id="zoom-fit" type="button" aria-label="Fit view" title="Fit view">⊡</button>
      </div>
    </div>
  </div>`,
    styles: `
    html, body { margin: 0; padding: 0; width: 100%; background: #fafafa; font-family: system-ui, sans-serif; }
    #status {
      display: flex; align-items: center; justify-content: center;
      min-height: 280px; color: #6b7280; font-size: 14px; line-height: 1.4;
      padding: 16px; text-align: center;
    }
    #canvas-wrap { display: none; padding: 0 0 8px; background: #0f111a; }
    #canvas-title {
      padding: 10px 14px 6px; font-size: 13px; font-weight: 600;
      border-bottom: 1px solid #30363d; background: #161b22; color: #f3f4f6;
    }
    #canvas-viewport {
      position: relative; min-height: 420px; height: 420px; width: 100%;
      overflow: hidden; cursor: grab; touch-action: none;
      background-color: #0f111a;
    }
    #canvas-viewport.is-panning { cursor: grabbing; }
    #diagram {
      position: absolute; inset: 0; width: 100%; height: 100%;
      display: block; background: transparent;
      z-index: 1; pointer-events: none;
    }
    #zoom-controls {
      position: absolute; right: 12px; bottom: 12px; z-index: 2;
      display: flex; flex-direction: column; gap: 4px;
      border-radius: 8px; overflow: hidden;
      box-shadow: 0 1px 4px rgba(0,0,0,0.25);
      pointer-events: auto;
    }
    #zoom-controls button {
      width: 28px; height: 28px; border: none; padding: 0;
      font-size: 16px; line-height: 1; cursor: pointer;
      background: #161b22; color: #e5e7eb;
      border-bottom: 1px solid #30363d;
      pointer-events: auto; touch-action: manipulation;
    }
    #zoom-controls button:last-child { border-bottom: none; }
    #zoom-controls button:hover { background: #1f2937; }
`,
  },
  {
    entry: join(root, "lib", "mcp-apps", "canvas-simulate-view.ts"),
    outFile: join(outDir, "canvas-simulate.html"),
    title: "Pinpole simulation canvas",
    body: `
  <div id="status">Loading Pinpole simulation canvas…</div>`,
    styles: `
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #0f111a; font-family: system-ui, sans-serif; }
    #status {
      display: flex; align-items: center; justify-content: center;
      min-height: 200px; color: #9ca3af; font-size: 14px; line-height: 1.4;
      padding: 16px; text-align: center;
    }
`,
  },
];

await mkdir(outDir, { recursive: true });

for (const app of apps) {
  const built = await esbuild.build({
    entryPoints: [app.entry],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    write: false,
  });

  const js = built.outputFiles[0].text;
  const inlined = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${app.title}</title>
  <style>${app.styles}</style>
</head>
<body>
${app.body}
  <script>${js}<\/script>
</body>
</html>`;

  await writeFile(app.outFile, inlined);
  console.log(`built MCP app: ${app.outFile} (${inlined.length} bytes)`);
}
