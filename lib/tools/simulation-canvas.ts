import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";

import type { PinpoleClient } from "../client.js";
import { simulationCanvasResult } from "../schemas/simulation-canvas.js";
import { authErrorResult, requireCredentials, resolveClient, type ClientFactory } from "../tool-helpers.js";
import { teamIdSchema } from "../schemas/common.js";
import { errText } from "../schemas/responses.js";
import { SIMULATION_CANVAS_TOOL_UI_META } from "../register-simulation-canvas-app.js";

export function registerSimulationCanvasTool(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const getClient = () => resolveClient(clientOrFactory);

  registerAppTool(
    server,
    "pinpole_open_simulation_canvas",
    {
      title: "Open Pinpole simulation canvas in Cursor",
      annotations: { readOnlyHint: true },
      description:
        "Open the real Pinpole canvas inline in chat with live simulation (Simulate button, traffic controls, metrics). " +
        "Requires PINPOLE_API_TOKEN. Not a diagram preview — loads the Pinpole embed surface.",
      _meta: SIMULATION_CANVAS_TOOL_UI_META,
      inputSchema: {
        projectId: z.string(),
        workspaceId: z.string(),
        teamId: teamIdSchema,
      },
    },
    async ({ projectId, workspaceId, teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        return simulationCanvasResult(
          client,
          projectId,
          workspaceId,
          {},
          "Pinpole simulation canvas ready.",
          teamId,
        );
      } catch (e) {
        return errText(e);
      }
    },
  );
}
