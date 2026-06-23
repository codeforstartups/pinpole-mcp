import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { PinpoleClient } from "./client.js";

export type ClientFactory = () => PinpoleClient;

export function resolveClient(
  clientOrFactory: PinpoleClient | ClientFactory,
): PinpoleClient {
  return typeof clientOrFactory === "function" ? clientOrFactory() : clientOrFactory;
}

const AUTH_REQUIRED_MSG =
  "Pinpole credentials required. Set PINPOLE_API_TOKEN (pp_live_… from Pinpole → Settings → Developer) " +
  "or authenticate via the remote MCP connector OAuth flow.";

export function requireCredentials(client: PinpoleClient): { ok: true } | { ok: false; message: string } {
  if (!client.hasCredentials) {
    return { ok: false, message: AUTH_REQUIRED_MSG };
  }
  return { ok: true };
}

export type ToolAnnotations = {
  title: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
};

export function authErrorResult(message: string) {
  return {
    content: [{ type: "text" as const, text: `Error: ${message}` }],
    isError: true,
  };
}

export type { McpServer };
