import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PinpoleClient } from "../client.js";
import { authErrorResult, requireCredentials, resolveClient, type ClientFactory } from "../tool-helpers.js";
import { cloudProviderSchema, graphSchema, teamIdSchema } from "../schemas/common.js";
import { errText, textAnd } from "../schemas/responses.js";

export function registerWorkspaceTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const getClient = () => resolveClient(clientOrFactory);

  server.registerTool(
    "pinpole_list_workspaces",
    {
      title: "List workspaces in a project",
      annotations: { readOnlyHint: true },
      inputSchema: { projectId: z.string(), teamId: teamIdSchema },
    },
    async ({ projectId, teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.listWorkspaces(projectId, teamId);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_get_workspace",
    {
      title: "Get workspace including architecture",
      annotations: { readOnlyHint: true },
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
        const out = await client.getWorkspace(projectId, workspaceId, teamId);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_create_workspace",
    {
      title: "Create a workspace",
      annotations: { destructiveHint: false },
      inputSchema: {
        projectId: z.string(),
        title: z.string().min(1),
        cloudProviders: z.array(cloudProviderSchema).optional(),
        teamId: teamIdSchema,
      },
    },
    async ({ projectId, title, cloudProviders, teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.createWorkspace(
          projectId,
          title,
          cloudProviders ?? ["aws"],
          teamId,
        );
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_update_workspace",
    {
      title: "Update workspace metadata or architecture",
      annotations: { destructiveHint: false },
      inputSchema: {
        projectId: z.string(),
        workspaceId: z.string(),
        title: z.string().optional(),
        description: z.string().optional(),
        graph: graphSchema.optional(),
        cloudProviders: z.array(cloudProviderSchema).optional(),
        teamId: teamIdSchema,
      },
    },
    async ({ projectId, workspaceId, title, description, graph, cloudProviders, teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.updateWorkspace(
          projectId,
          workspaceId,
          {
            title,
            description,
            architecture: graph,
            cloudProviders,
          },
          teamId,
        );
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_delete_workspace",
    {
      title: "Delete a workspace",
      annotations: { destructiveHint: true },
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
        const out = await client.deleteWorkspace(projectId, workspaceId, teamId);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );
}
