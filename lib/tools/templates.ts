import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PinpoleClient } from "../client.js";
import { authErrorResult, requireCredentials, resolveClient, type ClientFactory } from "../tool-helpers.js";
import { teamIdSchema } from "../schemas/common.js";
import { errText, textAnd } from "../schemas/responses.js";

export function registerTemplateTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const getClient = () => resolveClient(clientOrFactory);

  server.registerTool(
    "pinpole_list_templates",
    {
      title: "List architecture templates",
      annotations: { readOnlyHint: true },
      inputSchema: { provider: z.string().optional() },
    },
    async ({ provider }) => {
      try {
        const out = await getClient().listTemplates(provider);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_get_template",
    {
      title: "Get a template by id",
      annotations: { readOnlyHint: true },
      inputSchema: { templateId: z.string() },
    },
    async ({ templateId }) => {
      try {
        const out = await getClient().getTemplate(templateId);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_apply_template",
    {
      title: "Apply template to workspace",
      annotations: { destructiveHint: false },
      inputSchema: {
        templateId: z.string(),
        projectId: z.string(),
        workspaceId: z.string(),
        teamId: teamIdSchema,
        mode: z.enum(["replace"]).optional(),
      },
    },
    async ({ templateId, projectId, workspaceId, teamId, mode }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.applyTemplate(templateId, {
          projectId,
          workspaceId,
          teamId,
          mode,
        });
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_clone_template",
    {
      title: "Clone a template",
      annotations: { destructiveHint: false },
      inputSchema: { templateId: z.string(), body: z.record(z.string(), z.unknown()).optional() },
    },
    async ({ templateId, body }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.cloneTemplate(templateId, body);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_rollback_template",
    {
      title: "Rollback a template version",
      annotations: { destructiveHint: true },
      inputSchema: { templateId: z.string(), body: z.record(z.string(), z.unknown()).optional() },
    },
    async ({ templateId, body }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.rollbackTemplate(templateId, body);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );
}
