import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { PinpoleClient } from "./lib/client.js";
import { registerPinpoleTools } from "./lib/tools.js";

/**
 * Pinpole MCP server (stdio transport) for Cursor, Claude Code, and Codex.
 *
 * Configuration (environment variables):
 *   PINPOLE_BASE_URL    Pinpole app URL (default https://app.pinpole.cloud)
 *   PINPOLE_API_TOKEN   Personal Access Token from Pinpole → Settings → Developer
 *   PINPOLE_DEV_USER_ID Local-dev only: user id for the x-pinpole-dev-userid header
 */
async function main() {
  const client = PinpoleClient.fromEnv();
  const server = new McpServer(
    { name: "pinpole", version: "0.2.0" },
    { capabilities: { tools: {} } },
  );

  registerPinpoleTools(server, client);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
