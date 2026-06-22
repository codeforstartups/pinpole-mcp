import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PinpoleClient } from "../client.js";
import { toFlatGraph, type FlatGraph } from "../graph.js";
import { authErrorResult, requireCredentials, resolveClient, type ClientFactory } from "../tool-helpers.js";
import { graphSchema, teamIdSchema, trafficSchema } from "../schemas/common.js";
import { errText, textAnd } from "../schemas/responses.js";
import { buildTraffic } from "./helpers.js";

export function registerSimulationTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const getClient = () => resolveClient(clientOrFactory);

  server.registerTool(
    "pinpole_simulate_cost",
    {
      title: "Run a traffic simulation and get cost",
      annotations: { readOnlyHint: true },
      inputSchema: { graph: graphSchema, traffic: trafficSchema, teamId: teamIdSchema },
    },
    async ({ graph, traffic }) => {
      try {
        const sim = await getClient().simulate(toFlatGraph(graph as FlatGraph), buildTraffic(traffic));
        return textAnd(sim, sim as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_simulation_recommendations",
    {
      title: "Get simulation recommendations",
      annotations: { readOnlyHint: true },
      inputSchema: {
        graph: graphSchema,
        trafficConfig: trafficSchema,
        nodeMetrics: z.array(z.record(z.string(), z.unknown())).optional(),
        alerts: z.array(z.record(z.string(), z.unknown())).optional(),
        currentRps: z.number().optional(),
        totalCostPerSec: z.number().optional(),
      },
    },
    async (body) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.simulationRecommendations(body);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_run_simulation",
    {
      title: "Record a simulation run",
      annotations: { destructiveHint: false },
      inputSchema: { runId: z.string(), teamId: teamIdSchema },
    },
    async ({ runId, teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.runSimulation(runId, teamId);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_get_simulation",
    {
      title: "Get simulation by id",
      annotations: { readOnlyHint: true },
      inputSchema: { id: z.string() },
    },
    async ({ id }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.getSimulation(id);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_list_simulations",
    {
      title: "List simulation executions for a workspace",
      annotations: { readOnlyHint: true },
      inputSchema: { projectId: z.string(), workspaceId: z.string() },
    },
    async ({ projectId, workspaceId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.listSimulations(projectId, workspaceId);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );
}
