import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getUiCapability } from "@modelcontextprotocol/ext-apps/server";
import { registerPinpoleCanvasApp } from "./register-canvas-app.js";
import { registerPinpoleSimulationCanvasApp } from "./register-simulation-canvas-app.js";
import { registerPinpoleTools } from "./tools.js";
import { PINPOLE_MCP_VERSION } from "./version.js";
export const PINPOLE_MCP_INSTRUCTIONS = `Pinpole MCP — design cloud architectures on the Pinpole canvas.

Canvas in Cursor / Claude (with PINPOLE_API_TOKEN set):
- pinpole_build_architecture and pinpole_draw_on_canvas return the **real Pinpole simulation canvas**
  inline in chat (/embed/simulate) with the Simulate button and live traffic controls.
- pinpole_open_simulation_canvas and pinpole_show_canvas open the same simulation canvas for an
  existing project + workspace. Prefer these when the user asks to show, open, or simulate the canvas in chat.
- pinpole_open_canvas is read-only preview only (SVG / /embed/canvas) — not for live simulation.
- No Pinpole browser login is required for embed URLs. structuredContent.embedUrl is the tokenized link.

Fallback links: **Pinpole canvas**, **Open in Cursor Simple Browser**, **Open interactive canvas in Pinpole**.`;
export function createPinpoleMcpServer(client) {
    const server = new McpServer({ name: "pinpole", version: PINPOLE_MCP_VERSION }, {
        capabilities: { tools: {}, resources: {} },
        instructions: PINPOLE_MCP_INSTRUCTIONS,
    });
    registerPinpoleCanvasApp(server);
    registerPinpoleSimulationCanvasApp(server);
    registerPinpoleTools(server, client);
    // #region agent log
    server.server.oninitialized = () => {
        const clientCaps = server.server.getClientCapabilities();
        const clientVersion = server.server.getClientVersion();
        const uiCap = getUiCapability(clientCaps);
        fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
            body: JSON.stringify({
                sessionId: "d34ffa",
                runId: "pre-fix",
                hypothesisId: "H1",
                location: "mcp-server.ts:oninitialized",
                message: "MCP client initialized — UI extension capability",
                data: {
                    clientName: clientVersion?.name ?? null,
                    hasUiExtension: Boolean(uiCap),
                    uiMimeTypes: uiCap?.mimeTypes ?? null,
                    clientExtensions: clientCaps?.extensions ?? null,
                },
                timestamp: Date.now(),
            }),
        }).catch(() => { });
    };
    // #endregion
    return server;
}
