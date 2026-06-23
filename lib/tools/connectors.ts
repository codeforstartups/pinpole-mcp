import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PinpoleClient } from "../client.js";
import { authErrorResult, requireCredentials, resolveClient, type ClientFactory } from "../tool-helpers.js";
import { errText, linkResult, textAnd } from "../schemas/responses.js";

export function registerConnectorTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const getClient = () => resolveClient(clientOrFactory);

  server.registerTool(
    "pinpole_list_accounts",
    { title: "List connected cloud accounts", annotations: { readOnlyHint: true }, inputSchema: {} },
    async () => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.listAccounts();
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_list_connectors",
    { title: "List connectors", annotations: { readOnlyHint: true }, inputSchema: {} },
    async () => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.listConnectors();
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_github_repos",
    {
      title: "List GitHub repos",
      annotations: { readOnlyHint: true },
      inputSchema: { teamId: z.string().optional() },
    },
    async (q) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.githubRepos(q as Record<string, string>);
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_github_lambda_functions",
    {
      title: "List GitHub-linked Lambda functions",
      annotations: { readOnlyHint: true },
      inputSchema: { repo: z.string().optional() },
    },
    async (q) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.githubLambdaFunctions(q as Record<string, string>);
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_start_github_connect",
    {
      title: "Start GitHub connector OAuth",
      annotations: { readOnlyHint: true },
      inputSchema: { teamId: z.string().optional() },
    },
    async (q) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = (await client.startGithubConnect(q as Record<string, string>)) as Record<string, unknown>;
        const url = String(out.url ?? out.authUrl ?? "");
        if (url) return linkResult(url, "Open in browser to connect GitHub.", out);
        return textAnd(out, out);
      } catch (e) {
        return errText(e);
      }
    },
  );
}
