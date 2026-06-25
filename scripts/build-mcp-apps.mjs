#!/usr/bin/env node
/**
 * Bundle MCP App HTML for inline chat rendering (Cursor / Claude MCP Apps).
 */
import * as esbuild from "esbuild";
import { readFileSync } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "dist", "mcp-apps");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const MCP_BUILD_MARKER = `Pinpole MCP v${pkg.version}`;

function canvasAppBody(marker, buildVersion) {
  return `
  <div id="status">Loading Pinpole canvas…</div>
  <div id="app-shell" style="display:none">
    <div id="canvas-column">
      <div id="canvas-wrap">
        <div id="canvas-title">Pinpole architecture</div>
        <div id="canvas-viewport">
          <svg id="diagram" role="img" aria-label="Architecture diagram" preserveAspectRatio="none"></svg>
          <div id="zoom-controls">
            <button id="zoom-in" type="button" aria-label="Zoom in" title="Zoom in">+</button>
            <button id="zoom-out" type="button" aria-label="Zoom out" title="Zoom out">−</button>
            <button id="zoom-fit" type="button" aria-label="Fit view" title="Fit view">⊡</button>
          </div>
          <button id="simulate-fab" type="button" style="display:none"><span class="fab-icon">▶</span> Simulate</button>
          <button id="sim-pause-fab" type="button" style="display:none">⏸ Pause</button>
          <div id="sim-toast" style="display:none"></div>
          <div id="pinpole-build-marker" data-build="${buildVersion}" aria-hidden="true">${marker}</div>
        </div>
      </div>
    </div>
    <aside id="sim-sidebar" style="display:none">
      <div class="sim-sidebar-head">
        <span class="sim-title"><span class="sim-pulse">〰</span> Simulation</span>
        <button id="sim-close" type="button" aria-label="Close">✕</button>
      </div>
      <div class="sim-sidebar-body">
        <label class="sim-label-block">Base RPS <span id="sim-rps-value" class="sim-rps-accent">1K</span></label>
        <input id="sim-rps-slider" type="range" min="0" max="700" value="300" />
        <div class="sim-rps-scale"><span>10</span><span>100M</span></div>
        <div id="sim-req-mo" class="sim-rps-hint">~2.6B req/mo</div>
        <div class="sim-section-title">Traffic input</div>
        <div class="sim-input-row">
          <button type="button" data-sim-input="rps" class="active">RPS</button>
          <button type="button" data-sim-input="day">Day</button>
          <button type="button" data-sim-input="week">Week</button>
          <button type="button" data-sim-input="month">Month</button>
        </div>
        <div id="sim-period-row" class="sim-period-row" style="display:none">
          <label id="sim-period-label" class="sim-period-label">Total requests / day</label>
          <input id="sim-period-input" type="number" min="1" step="1" class="sim-period-input" />
          <p id="sim-period-hint" class="sim-period-hint"></p>
        </div>
        <div class="sim-section-title">Traffic Pattern</div>
        <div class="sim-pattern-row">
          <button type="button" data-sim-pattern="constant" class="active">〰 Constant</button>
          <button type="button" data-sim-pattern="ramp">↗ Ramp</button>
          <button type="button" data-sim-pattern="spike">⚡ Spike</button>
          <button type="button" data-sim-pattern="wave">∿ Wave</button>
        </div>
        <p id="sim-edit-hint" class="sim-edit-hint" style="display:none">Pause the simulation to edit traffic, RPS, or request totals.</p>
        <div id="sim-run-controls" class="sim-controls">
          <button id="sim-start-btn" type="button" class="sim-start">▶ Start</button>
        </div>
        <div id="sim-active-controls" class="sim-controls" style="display:none">
          <button id="sim-pause-btn" type="button" class="sim-pause">⏸ Pause</button>
          <button id="sim-stop-btn" type="button" class="sim-stop">■ Stop</button>
        </div>
        <div class="sim-section-title">Live Metrics</div>
        <div class="sim-metrics-grid">
          <div class="sim-metric-card"><div class="sim-metric-label"><span class="sim-metric-icon sim-icon-rps">◉</span> Current RPS</div><div id="sim-metric-rps" class="sim-metric-value">—</div></div>
          <div class="sim-metric-card"><div class="sim-metric-label"><span class="sim-metric-icon sim-icon-time">◷</span> Elapsed</div><div id="sim-metric-elapsed" class="sim-metric-value">0s</div></div>
          <div class="sim-metric-card"><div class="sim-metric-label"><span class="sim-metric-icon sim-icon-cost">$</span> Est. Cost</div><div id="sim-metric-cost" class="sim-metric-value">—</div></div>
          <div class="sim-metric-card"><div class="sim-metric-label"><span class="sim-metric-icon sim-icon-alert">⚠</span> Alerts</div><div id="sim-metric-alerts" class="sim-metric-value">0</div></div>
        </div>
        <button id="sim-ai-btn" type="button" class="sim-ai-btn">✨ Get AI Recommendations</button>
        <div id="sim-ai-result" class="sim-ai-result" style="display:none"></div>
        <div class="sim-section-title">Node Metrics</div>
        <div id="sim-node-list"><div class="sim-node-empty">Start simulation to see node metrics.</div></div>
      </div>
    </aside>
  </div>`;
}

const apps = [
  {
    entry: join(root, "lib", "mcp-apps", "canvas-view.ts"),
    outFile: join(outDir, "canvas.html"),
    title: "Pinpole canvas",
    body: canvasAppBody(MCP_BUILD_MARKER, pkg.version),
    styles: `
    html, body { margin: 0; padding: 0; width: 100%; background: #0f111a; font-family: system-ui, -apple-system, sans-serif; }
    #status {
      display: flex; align-items: center; justify-content: center;
      min-height: 280px; color: #6b7280; font-size: 14px; line-height: 1.4;
      padding: 16px; text-align: center;
    }
    #app-shell { display: none; flex-direction: row; width: 100%; min-height: 480px; }
    #app-shell.sidebar-open #canvas-column { flex: 1; min-width: 0; }
    #canvas-column { flex: 1; min-width: 0; }
    #canvas-wrap { display: block; padding: 0; background: #0f111a; }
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
    #simulate-fab, #sim-pause-fab {
      position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%);
      z-index: 10; display: none; align-items: center; gap: 8px;
      padding: 10px 22px; border-radius: 999px; border: none;
      font-size: 14px; font-weight: 600; cursor: pointer;
      pointer-events: auto; touch-action: manipulation;
      box-shadow: 0 4px 20px rgba(59,130,246,0.45);
    }
    #simulate-fab { background: #3b82f6; color: #fff; }
    #simulate-fab:hover { background: #2563eb; }
    #sim-pause-fab { background: #eab308; color: #111; box-shadow: 0 4px 20px rgba(234,179,8,0.35); }
    .fab-icon { font-size: 12px; }
    #sim-toast {
      position: absolute; left: 50%; bottom: 68px; transform: translateX(-50%);
      z-index: 10; padding: 8px 14px; border-radius: 8px;
      background: rgba(17,24,39,0.92); color: #e5e7eb; font-size: 12px;
      border: 1px solid #374151; white-space: nowrap; pointer-events: none;
    }
    #pinpole-build-marker {
      position: absolute; top: 8px; right: 10px; z-index: 25;
      font-size: 10px; font-weight: 600; letter-spacing: 0.02em;
      color: #9ca3af; background: rgba(15, 17, 26, 0.75);
      border: 1px solid #30363d; border-radius: 6px;
      padding: 3px 8px; pointer-events: none; user-select: none;
    }
    #sim-sidebar {
      width: 340px; flex-shrink: 0; display: none; flex-direction: column;
      background: #0d1117; border-left: 1px solid #30363d; color: #e5e7eb;
    }
    .sim-sidebar-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 12px 14px; font-weight: 600; font-size: 14px;
      border-bottom: 1px solid #30363d;
    }
    .sim-title { display: flex; align-items: center; gap: 8px; }
    .sim-pulse { color: #3b82f6; font-size: 16px; }
    .sim-sidebar-head button { background: none; border: none; color: #9ca3af; cursor: pointer; font-size: 16px; }
    .sim-sidebar-body { padding: 12px 14px; overflow-y: auto; flex: 1; max-height: 520px; }
    .sim-label-block { display: flex; justify-content: space-between; font-size: 12px; color: #9ca3af; margin-bottom: 6px; }
    .sim-rps-accent { color: #60a5fa; font-weight: 700; }
    #sim-rps-slider { width: 100%; accent-color: #3b82f6; margin-bottom: 4px; }
    .sim-rps-scale { display: flex; justify-content: space-between; font-size: 10px; color: #6b7280; }
    .sim-rps-hint { font-size: 10px; color: #6b7280; margin: 4px 0 12px; text-align: center; }
    .sim-section-title { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; margin: 10px 0 8px; font-weight: 600; }
    .sim-input-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 12px; }
    .sim-input-row button {
      padding: 7px 4px; font-size: 11px; border-radius: 8px;
      border: 1px solid #374151; background: #161b22; color: #d1d5db; cursor: pointer;
    }
    .sim-input-row button.active { border-color: #3b82f6; background: rgba(59,130,246,0.12); color: #93c5fd; }
    .sim-input-row button:disabled, .sim-pattern-row button:disabled {
      opacity: 0.45; cursor: not-allowed;
    }
    .sim-period-row { margin-bottom: 12px; }
    .sim-period-label { display: block; font-size: 10px; color: #9ca3af; margin-bottom: 4px; }
    .sim-period-input {
      width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 8px;
      border: 1px solid #374151; background: #161b22; color: #f3f4f6; font-size: 12px;
    }
    .sim-period-hint { font-size: 10px; color: #6b7280; margin: 6px 0 0; line-height: 1.4; }
    .sim-pattern-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 8px; }
    .sim-pattern-row button {
      padding: 8px 2px; font-size: 9px; border-radius: 8px;
      border: 1px solid #374151; background: #161b22; color: #d1d5db; cursor: pointer;
    }
    .sim-pattern-row button.active { border-color: #3b82f6; background: rgba(59,130,246,0.12); color: #93c5fd; }
    .sim-pattern-row button.pattern-locked { opacity: 0.35; cursor: not-allowed; }
    .sim-edit-hint { font-size: 10px; color: #6b7280; margin: 0 0 10px; line-height: 1.4; }
    .sim-controls { display: flex; gap: 8px; margin-bottom: 14px; }
    .sim-start, .sim-pause, .sim-stop { flex: 1; padding: 11px; border-radius: 10px; border: none; font-weight: 600; cursor: pointer; font-size: 13px; }
    .sim-start { background: #3b82f6; color: #fff; }
    .sim-pause { background: #eab308; color: #111; flex: 2; }
    .sim-stop { background: #ef4444; color: #fff; flex: 1; }
    .sim-metrics-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
    .sim-metric-card { background: #161b22; border: 1px solid #30363d; border-radius: 10px; padding: 10px; }
    .sim-metric-label { font-size: 9px; color: #9ca3af; text-transform: uppercase; margin-bottom: 6px; display: flex; align-items: center; gap: 4px; }
    .sim-metric-icon { font-size: 11px; }
    .sim-icon-rps { color: #3b82f6; } .sim-icon-time { color: #a78bfa; } .sim-icon-cost { color: #4ade80; } .sim-icon-alert { color: #fb923c; }
    .sim-metric-value { font-size: 17px; font-weight: 700; color: #f3f4f6; transition: color 0.15s; }
    .sim-metric-value.sim-live-value, .sim-rps-accent.sim-live-value { color: #60a5fa; }
    @keyframes sim-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.82; } }
    .sim-live-value { animation: sim-pulse 1.2s ease-in-out infinite; }
    .sim-ai-btn {
      width: 100%; padding: 10px; margin-bottom: 12px; border-radius: 10px;
      border: 1px solid #7c3aed; background: rgba(124,58,237,0.12); color: #c4b5fd;
      font-weight: 600; font-size: 12px; cursor: pointer;
    }
    .sim-ai-btn:hover { background: rgba(124,58,237,0.22); }
    .sim-ai-result { font-size: 11px; color: #d1d5db; background: #161b22; border-radius: 8px; padding: 8px; margin-bottom: 12px; line-height: 1.45; }
    #sim-node-list { display: flex; flex-direction: column; gap: 8px; }
    .sim-node-empty { font-size: 12px; color: #6b7280; }
    .sim-node-row { background: #161b22; border: 1px solid #30363d; border-radius: 10px; padding: 10px; }
    .sim-node-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 600; margin-bottom: 6px; }
    .sim-badge { font-size: 9px; padding: 2px 6px; border-radius: 4px; text-transform: uppercase; font-weight: 700; }
    .sim-badge.healthy { background: rgba(34,197,94,0.2); color: #4ade80; }
    .sim-badge.hot { background: rgba(239,68,68,0.2); color: #f87171; }
    .sim-node-stats { display: flex; gap: 12px; font-size: 11px; color: #9ca3af; margin-bottom: 8px; }
    .sim-node-bar-row { display: flex; align-items: center; gap: 8px; }
    .sim-node-bar { flex: 1; height: 4px; background: #374151; border-radius: 2px; overflow: hidden; }
    .sim-node-bar-fill { height: 100%; background: #3b82f6; border-radius: 2px; }
    .sim-node-pct { font-size: 10px; color: #9ca3af; min-width: 28px; text-align: right; }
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
  <title>${app.title} — ${MCP_BUILD_MARKER}</title>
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

await copyFile(join(outDir, "canvas.html"), join(outDir, "canvas-simulate.html"));
console.log(`copied canvas.html → canvas-simulate.html`);
