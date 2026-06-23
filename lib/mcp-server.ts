import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getUiCapability } from "@modelcontextprotocol/ext-apps/server";

import { PinpoleClient } from "./client.js";
import { registerPinpoleCanvasApp } from "./register-canvas-app.js";
import { registerPinpoleTools } from "./tools.js";
import { PINPOLE_MCP_VERSION } from "./version.js";

export const PINPOLE_MCP_INSTRUCTIONS = `Pinpole MCP — design cloud architectures on the Pinpole canvas.

Canvas in Cursor (with PINPOLE_API_TOKEN set):
- Canvas tools mint a short-lived embed URL and return an inline read-only canvas in chat
  (MCP App / iframe). No Pinpole browser login is required for the embed.
- Fallback links: **Pinpole canvas**, **Open in Cursor Simple Browser**, and
  **Open interactive canvas in Pinpole** (full drag-and-drop editor; requires sign-in).
- structuredContent.embedUrl is the tokenized /embed/canvas link; prefer it for browser_navigate.

Canvas tools: pinpole_build_architecture, pinpole_draw_on_canvas, pinpole_open_canvas.`;

export function createPinpoleMcpServer(client: PinpoleClient): McpServer {
  const server = new McpServer(
    { name: "pinpole", version: PINPOLE_MCP_VERSION },
    {
      capabilities: { tools: {}, resources: {} },
      instructions: PINPOLE_MCP_INSTRUCTIONS,
    },
  );
  registerPinpoleCanvasApp(server);
  registerPinpoleTools(server, client);

  server.server.oninitialized = () => {
    const uiCap = getUiCapability(server.server.getClientCapabilities());
    console.error(
      `[pinpole-mcp] Client MCP Apps support: ${
        uiCap?.mimeTypes?.includes("text/html;profile=mcp-app") ? "yes" : "no"
      }`,
    );
  };

  return server;
}
