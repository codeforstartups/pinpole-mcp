import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";

import { PinpoleClient } from "../client.js";
import { toCanvasArchitecture, toFlatGraph, type FlatGraph } from "../graph.js";
import { generateTerraformProject, type ArchitectureGraph } from "../terraform.js";
import {
  authErrorResult,
  requireCredentials,
  resolveClient,
  type ClientFactory,
} from "../tool-helpers.js";
import { graphSchema, teamIdSchema, trafficSchema } from "../schemas/common.js";
import { errText, text, textAnd } from "../schemas/responses.js";
import { canvasResult } from "../schemas/canvas.js";
import { CANVAS_TOOL_UI_META } from "../register-canvas-app.js";
import { SIMULATION_CANVAS_TOOL_UI_META } from "../register-simulation-canvas-app.js";
import { simulationCanvasResultForWorkspace } from "./simulation-canvas.js";
import { buildTraffic, resolveTarget } from "./helpers.js";

export function registerArchitectureTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const getClient = () => resolveClient(clientOrFactory);

  registerAppTool(
    server,
    "pinpole_build_architecture",
    {
      title: "Build architecture (design + draw on canvas)",
      annotations: { destructiveHint: false },
      description:
        "Turn a natural-language description into a cloud architecture and draw it on the Pinpole canvas. " +
        "Returns the real Pinpole simulation canvas inline in chat (when PAT is set) with the Simulate button. " +
        "Use pinpole_open_canvas for a read-only preview only.",
      _meta: SIMULATION_CANVAS_TOOL_UI_META,
      inputSchema: {
        prompt: z.string().min(1),
        title: z.string().optional(),
        projectId: z.string().optional(),
        workspaceId: z.string().optional(),
        teamId: teamIdSchema,
        cloudProviders: z.array(z.string()).optional(),
        simulate: trafficSchema.optional(),
      },
    },
    async ({ prompt, title, projectId, workspaceId, teamId, simulate }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const arch = await client.aiArchitect(prompt, undefined, teamId);
        const graph: FlatGraph = { nodes: arch.nodes, edges: arch.edges };
        const target = await resolveTarget(client, {
          projectId,
          workspaceId,
          title: title ?? prompt.slice(0, 60),
          teamId,
        });
        await client.patchArchitecture(
          target.projectId,
          target.workspaceId,
          toCanvasArchitecture(graph),
          teamId,
        );
        let cost: unknown;
        if (simulate) {
          const sim = await client.simulate(toFlatGraph(graph), buildTraffic(simulate));
          cost = sim.result;
        }
        const out = {
          projectId: target.projectId,
          workspaceId: target.workspaceId,
          nodeCount: graph.nodes.length,
          edgeCount: graph.edges.length,
          explanation: arch.explanation,
          ...(cost ? { simulation: cost } : {}),
        };
        return simulationCanvasResultForWorkspace(
          client,
          target.projectId,
          target.workspaceId,
          out,
          `Architecture drawn (${graph.nodes.length} nodes). Simulation canvas ready inline.`,
          teamId,
        );
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_create_architecture",
    {
      title: "Create architecture graph from a prompt",
      annotations: { readOnlyHint: true },
      description: "Generate architecture JSON from a prompt without drawing on canvas.",
      inputSchema: {
        prompt: z.string().min(1),
        teamId: teamIdSchema,
        existingNodes: z
          .array(z.object({ serviceType: z.string(), label: z.string() }))
          .optional(),
      },
    },
    async ({ prompt, existingNodes, teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const arch = await client.aiArchitect(prompt, existingNodes, teamId);
        return textAnd(arch, arch as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  registerAppTool(
    server,
    "pinpole_draw_on_canvas",
    {
      title: "Draw nodes + connections on the Pinpole canvas",
      annotations: { destructiveHint: false },
      description:
        "Persist an architecture graph to the Pinpole canvas. Returns the real simulation canvas inline in chat when PAT is set.",
      _meta: SIMULATION_CANVAS_TOOL_UI_META,
      inputSchema: {
        graph: graphSchema,
        title: z.string().optional(),
        projectId: z.string().optional(),
        workspaceId: z.string().optional(),
        teamId: teamIdSchema,
      },
    },
    async ({ graph, title, projectId, workspaceId, teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const target = await resolveTarget(client, { projectId, workspaceId, title, teamId });
        const canvasArch = toCanvasArchitecture(graph as FlatGraph);
        await client.patchArchitecture(target.projectId, target.workspaceId, canvasArch, teamId);
        const out = {
          nodeCount: canvasArch.nodes.length,
          edgeCount: canvasArch.edges.length,
        };
        return simulationCanvasResultForWorkspace(
          client,
          target.projectId,
          target.workspaceId,
          out,
          `Canvas updated (${canvasArch.nodes.length} nodes). Simulation canvas ready inline.`,
          teamId,
        );
      } catch (e) {
        return errText(e);
      }
    },
  );

  registerAppTool(
    server,
    "pinpole_open_canvas",
    {
      title: "Open Pinpole canvas in Cursor",
      annotations: { readOnlyHint: true },
      description:
        "Return the Pinpole canvas with an inline read-only embed in chat (PAT required) plus links to open in Cursor or Pinpole.",
      _meta: CANVAS_TOOL_UI_META,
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
        return canvasResult(
          client,
          projectId,
          workspaceId,
          {},
          "Pinpole canvas ready.",
          teamId,
        );
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_export_terraform",
    {
      title: "Export Terraform from an architecture (offline)",
      annotations: { readOnlyHint: true },
      description: "Generate Terraform project files locally without calling the Pinpole API.",
      inputSchema: { graph: graphSchema },
    },
    async ({ graph }) => {
      try {
        const out = generateTerraformProject(toFlatGraph(graph as FlatGraph) as ArchitectureGraph);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );
}
