import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PinpoleClient } from "../client.js";
import { authErrorResult, requireCredentials, resolveClient, type ClientFactory } from "../tool-helpers.js";
import { errText, linkResult, textAnd } from "../schemas/responses.js";

export function registerTeamTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  const getClient = () => resolveClient(clientOrFactory);

  server.registerTool(
    "pinpole_list_teams",
    { title: "List teams", annotations: { readOnlyHint: true }, inputSchema: {} },
    async () => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.listTeams();
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_get_team",
    {
      title: "Get team details",
      annotations: { readOnlyHint: true },
      inputSchema: { teamId: z.string() },
    },
    async ({ teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.getTeam(teamId);
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_list_team_members",
    {
      title: "List team members",
      annotations: { readOnlyHint: true },
      inputSchema: { teamId: z.string() },
    },
    async ({ teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.listTeamMembers(teamId);
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_list_team_invites",
    {
      title: "List team invites",
      annotations: { readOnlyHint: true },
      inputSchema: { teamId: z.string() },
    },
    async ({ teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.listTeamInvites(teamId);
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_create_team_invite",
    {
      title: "Create team invite",
      annotations: { destructiveHint: false },
      inputSchema: {
        teamId: z.string(),
        email: z.string().email(),
        role: z.string().optional(),
      },
    },
    async ({ teamId, email, role }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.createTeamInvite(teamId, { email, role });
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_list_team_projects",
    {
      title: "List team projects",
      annotations: { readOnlyHint: true },
      inputSchema: { teamId: z.string() },
    },
    async ({ teamId }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.listProjects(teamId);
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_create_team_project",
    {
      title: "Create team project",
      annotations: { destructiveHint: false },
      inputSchema: {
        teamId: z.string(),
        title: z.string().min(1),
        description: z.string().optional(),
      },
    },
    async ({ teamId, title, description }) => {
      try {
        const client = getClient();
        const creds = requireCredentials(client);
        if (!creds.ok) return authErrorResult(creds.message);
        const out = await client.createProject(title, description, teamId);
        return textAnd(out, out as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );
}
