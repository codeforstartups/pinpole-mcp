import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  registerAppResource,
  RESOURCE_MIME_TYPE,
  RESOURCE_URI_META_KEY,
} from "@modelcontextprotocol/ext-apps/server";

/** Shared MCP App resource for all canvas tools. */
export const PINPOLE_CANVAS_UI_URI = "ui://pinpole/canvas";

/** Attach to canvas tools so Cursor renders the MCP App inline in chat. */
export const CANVAS_TOOL_UI_META = {
  ui: { resourceUri: PINPOLE_CANVAS_UI_URI },
  [RESOURCE_URI_META_KEY]: PINPOLE_CANVAS_UI_URI,
} as const;

/** Embed iframe (frameDomains) + API fetch fallback (connectDomains). */
const CANVAS_APP_CSP = {
  connectDomains: [
    "http://localhost:3000",
    "https://app.pinpole.cloud",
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

function loadCanvasAppHtml(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const path = join(here, "..", "mcp-apps", "canvas.html");
  return readFileSync(path, "utf8");
}

let cachedHtml: string | undefined;

function canvasAppHtml(): string {
  if (!cachedHtml) cachedHtml = loadCanvasAppHtml();
  return cachedHtml;
}

/** Register the Pinpole canvas MCP App HTML resource. */
export function registerPinpoleCanvasApp(server: McpServer): void {
  registerAppResource(
    server,
    "Pinpole canvas",
    PINPOLE_CANVAS_UI_URI,
    {
      description: "Read-only Pinpole architecture canvas for inline chat display.",
      _meta: { ui: { csp: CANVAS_APP_CSP, prefersBorder: true } },
    },
    async () => ({
      contents: [
        {
          uri: PINPOLE_CANVAS_UI_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: canvasAppHtml(),
          _meta: { ui: { csp: CANVAS_APP_CSP } },
        },
      ],
    }),
  );
}
