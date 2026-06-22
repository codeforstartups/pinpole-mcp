import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PinpoleClient } from "../client.js";
import { authErrorResult, requireCredentials, resolveClient, type ClientFactory } from "../tool-helpers.js";
import { teamIdSchema } from "../schemas/common.js";
import { errText, textAnd } from "../schemas/responses.js";

export function registerAiTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const getClient = () => resolveClient(clientOrFactory);

  server.registerTool(
    "pinpole_ai_chat",
    {
      title: "Multi-cloud AI architect chat",
      annotations: { readOnlyHint: true },
      description: "Multi-turn AI architect for AWS, Azure, or GCP.",
      inputSchema: {
        messages: z.array(
          z.object({
            role: z.enum(["user", "assistant", "system"]),
            content: z.string(),
          }),
        ),
        provider: z.enum(["aws", "azure", "gcp"]).optional(),
        existingNodes: z
          .array(z.object({ serviceType: z.string(), label: z.string() }))
          .optional(),
        teamId: teamIdSchema,
      },
    },
    async ({ messages, provider, existingNodes, teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.aiArchitectChat({
          messages,
          provider: provider ?? "aws",
          existingNodes,
          teamId,
        });
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_ai_vision",
    {
      title: "AI architect from image",
      annotations: { readOnlyHint: true },
      inputSchema: {
        imageBase64: z.string(),
        mimeType: z.string().optional(),
        prompt: z.string().optional(),
      },
    },
    async (body) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.aiArchitectVision(body);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_recommend_connection",
    {
      title: "Validate a connection between two services",
      annotations: { readOnlyHint: true },
      inputSchema: {
        source: z.record(z.string(), z.unknown()),
        target: z.record(z.string(), z.unknown()),
      },
    },
    async ({ source, target }) => {
      try {
        const out = await getClient().recommendConnection(source, target);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );
}
