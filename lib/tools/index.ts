import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { PinpoleClient } from "../client.js";
import type { ClientFactory } from "../tool-helpers.js";
import { registerArchitectureTools } from "./architecture.js";
import { registerAiTools } from "./ai.js";
import { registerConnectorTools } from "./connectors.js";
import { registerDeployTools } from "./deploy.js";
import { registerProjectTools } from "./projects.js";
import { registerServiceTools } from "./services.js";
import { registerSettingsTools } from "./settings.js";
import { registerSimulationTools } from "./simulation.js";
import { registerSimulationCanvasTool } from "./simulation-canvas.js";
import { registerTeamTools } from "./teams.js";
import { registerTemplateTools } from "./templates.js";
import { registerWorkspaceTools } from "./workspaces.js";

export function registerPinpoleTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  registerArchitectureTools(server, clientOrFactory);
  registerProjectTools(server, clientOrFactory);
  registerWorkspaceTools(server, clientOrFactory);
  registerAiTools(server, clientOrFactory);
  registerSimulationTools(server, clientOrFactory);
  registerSimulationCanvasTool(server, clientOrFactory);
  registerServiceTools(server, clientOrFactory);
  registerDeployTools(server, clientOrFactory);
  registerTemplateTools(server, clientOrFactory);
  registerTeamTools(server, clientOrFactory);
  registerConnectorTools(server, clientOrFactory);
  registerSettingsTools(server, clientOrFactory);
}

export { PinpoleClient };
