import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  registerAppResource,
  RESOURCE_MIME_TYPE,
  RESOURCE_URI_META_KEY,
} from "@modelcontextprotocol/ext-apps/server";

/** MCP App resource for interactive simulation canvas in chat. */
export const PINPOLE_SIMULATION_CANVAS_UI_URI = "ui://pinpole/canvas/simulate";

/** Attach to pinpole_open_simulation_canvas. */
export const SIMULATION_CANVAS_TOOL_UI_META = {
  ui: { resourceUri: PINPOLE_SIMULATION_CANVAS_UI_URI },
  [RESOURCE_URI_META_KEY]: PINPOLE_SIMULATION_CANVAS_UI_URI,
} as const;

const SIMULATION_CANVAS_APP_CSP = {
  connectDomains: ["http://localhost:3000", "https://app.pinpole.cloud"],
  frameDomains: ["http://localhost:3000", "https://app.pinpole.cloud"],
  resourceDomains: ["http://localhost:3000", "https://app.pinpole.cloud"],
};

function loadSimulationCanvasAppHtml(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const path = join(here, "..", "mcp-apps", "canvas-simulate.html");
  return readFileSync(path, "utf8");
}

let cachedHtml: string | undefined;

function simulationCanvasAppHtml(): string {
  if (!cachedHtml) cachedHtml = loadSimulationCanvasAppHtml();
  return cachedHtml;
}

/** Register the Pinpole simulation canvas MCP App HTML resource. */
export function registerPinpoleSimulationCanvasApp(server: McpServer): void {
  registerAppResource(
    server,
    "Pinpole simulation canvas",
    PINPOLE_SIMULATION_CANVAS_UI_URI,
    {
      description:
        "Interactive Pinpole architecture canvas with live simulation for inline chat display.",
      _meta: { ui: { csp: SIMULATION_CANVAS_APP_CSP, prefersBorder: true } },
    },
    async () => ({
      contents: [
        {
          uri: PINPOLE_SIMULATION_CANVAS_UI_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: simulationCanvasAppHtml(),
          _meta: { ui: { csp: SIMULATION_CANVAS_APP_CSP } },
        },
      ],
    }),
  );
}
