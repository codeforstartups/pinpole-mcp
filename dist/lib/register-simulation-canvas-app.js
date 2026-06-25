import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResource, RESOURCE_MIME_TYPE, RESOURCE_URI_META_KEY, } from "@modelcontextprotocol/ext-apps/server";
/** MCP App resource for interactive simulation canvas in chat. */
export const PINPOLE_SIMULATION_CANVAS_UI_URI = "ui://pinpole/canvas/simulate";
/** Attach to pinpole_open_simulation_canvas. */
export const SIMULATION_CANVAS_TOOL_UI_META = {
    ui: { resourceUri: PINPOLE_SIMULATION_CANVAS_UI_URI },
    [RESOURCE_URI_META_KEY]: PINPOLE_SIMULATION_CANVAS_UI_URI,
};
const SIMULATION_CANVAS_APP_CSP = {
    connectDomains: [
        "http://localhost:3000",
        "https://app.pinpole.cloud",
        "http://127.0.0.1:7917",
        "https://*.trycloudflare.com",
    ],
    frameDomains: [
        "http://localhost:3000",
        "https://app.pinpole.cloud",
        "https://*.trycloudflare.com",
    ],
    resourceDomains: [
        "http://localhost:3000",
        "https://app.pinpole.cloud",
        "https://*.trycloudflare.com",
        "data:",
    ],
};
function loadSimulationCanvasAppHtml() {
    const here = dirname(fileURLToPath(import.meta.url));
    const path = join(here, "..", "mcp-apps", "canvas.html");
    return readFileSync(path, "utf8");
}
let cachedHtml;
function simulationCanvasAppHtml() {
    if (!cachedHtml)
        cachedHtml = loadSimulationCanvasAppHtml();
    return cachedHtml;
}
/** Register the Pinpole simulation canvas MCP App HTML resource. */
export function registerPinpoleSimulationCanvasApp(server) {
    registerAppResource(server, "Pinpole simulation canvas", PINPOLE_SIMULATION_CANVAS_UI_URI, {
        description: "Interactive Pinpole architecture canvas with live simulation for inline chat display.",
        _meta: { ui: { csp: SIMULATION_CANVAS_APP_CSP, prefersBorder: true } },
    }, async () => {
        const html = simulationCanvasAppHtml();
        // #region agent log
        fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
            body: JSON.stringify({
                sessionId: "d34ffa",
                runId: "pre-fix",
                hypothesisId: "H4",
                location: "register-simulation-canvas-app.ts:read",
                message: "MCP App resource read",
                data: {
                    uri: PINPOLE_SIMULATION_CANVAS_UI_URI,
                    htmlLength: html.length,
                    mimeType: RESOURCE_MIME_TYPE,
                },
                timestamp: Date.now(),
            }),
        }).catch(() => { });
        // #endregion
        return {
            contents: [
                {
                    uri: PINPOLE_SIMULATION_CANVAS_UI_URI,
                    mimeType: RESOURCE_MIME_TYPE,
                    text: html,
                    _meta: { ui: { csp: SIMULATION_CANVAS_APP_CSP } },
                },
            ],
        };
    });
}
