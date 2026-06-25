import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";

import type { PinpoleClient } from "../client.js";
import { simulationCanvasResult } from "../schemas/simulation-canvas.js";
import { authErrorResult, requireCredentials, resolveClient, type ClientFactory } from "../tool-helpers.js";
import { teamIdSchema } from "../schemas/common.js";
import { errText } from "../schemas/responses.js";
import { SIMULATION_CANVAS_TOOL_UI_META } from "../register-simulation-canvas-app.js";

const simulationCanvasInputSchema = {
  projectId: z.string(),
  workspaceId: z.string(),
  teamId: teamIdSchema,
};

const SIMULATION_CANVAS_DESCRIPTION =
  "Open the real Pinpole ReactFlow canvas inline in chat (AWS nodes, SmartEdge connections, dotted grid) " +
  "with the Simulate button and live traffic simulation sidebar. Requires PINPOLE_API_TOKEN. " +
  "Not an SVG preview — loads /embed/simulate. The user clicks Simulate and Start Simulation inside the embed; " +
  "do not call pinpole_run_simulation separately for inline UI.";

async function handleSimulationCanvas(
  clientOrFactory: PinpoleClient | ClientFactory,
  projectId: string,
  workspaceId: string,
  teamId: string | undefined,
  summary: string,
  structured: Record<string, unknown> = {},
) {
  const client = resolveClient(clientOrFactory);
  const creds = requireCredentials(client);
  if (!creds.ok) return authErrorResult(creds.message);
  return simulationCanvasResult(client, projectId, workspaceId, structured, summary, teamId);
}

export function registerSimulationCanvasTool(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const openHandler = async ({
    projectId,
    workspaceId,
    teamId,
  }: {
    projectId: string;
    workspaceId: string;
    teamId?: string;
  }) => {
    try {
      return await handleSimulationCanvas(
        clientOrFactory,
        projectId,
        workspaceId,
        teamId,
        "Pinpole simulation canvas ready.",
      );
    } catch (e) {
      return errText(e);
    }
  };

  registerAppTool(
    server,
    "pinpole_open_simulation_canvas",
    {
      title: "Open Pinpole simulation canvas in Cursor",
      annotations: { readOnlyHint: true },
      description: SIMULATION_CANVAS_DESCRIPTION,
      _meta: SIMULATION_CANVAS_TOOL_UI_META,
      inputSchema: simulationCanvasInputSchema,
    },
    openHandler,
  );

  registerAppTool(
    server,
    "pinpole_show_canvas",
    {
      title: "Show Pinpole canvas inline in chat",
      annotations: { readOnlyHint: true },
      description:
        "Show the exact Pinpole architecture canvas inline in chat with the Simulate button. " +
        "Alias of pinpole_open_simulation_canvas — use when the user asks to show or open the canvas in chat.",
      _meta: SIMULATION_CANVAS_TOOL_UI_META,
      inputSchema: simulationCanvasInputSchema,
    },
    openHandler,
  );
}

/** Shared helper for build/draw tools that return the simulation embed after persisting. */
export async function simulationCanvasResultForWorkspace(
  clientOrFactory: PinpoleClient | ClientFactory,
  projectId: string,
  workspaceId: string,
  structured: Record<string, unknown>,
  summary: string,
  teamId?: string,
) {
  try {
    return await handleSimulationCanvas(clientOrFactory, projectId, workspaceId, teamId, summary, structured);
  } catch (e) {
    return errText(e);
  }
}
