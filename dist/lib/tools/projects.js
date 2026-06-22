import { z } from "zod";
import { authErrorResult, requireCredentials, resolveClient } from "../tool-helpers.js";
import { teamIdSchema } from "../schemas/common.js";
import { errText, textAnd } from "../schemas/responses.js";
export function registerProjectTools(server, clientOrFactory) {
    const getClient = () => resolveClient(clientOrFactory);
    server.registerTool("pinpole_list_projects", {
        title: "List Pinpole projects",
        annotations: { readOnlyHint: true },
        inputSchema: { teamId: teamIdSchema },
    }, async ({ teamId }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.listProjects(teamId);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_create_project", {
        title: "Create a Pinpole project",
        annotations: { destructiveHint: false },
        inputSchema: {
            title: z.string().min(1),
            description: z.string().optional(),
            teamId: teamIdSchema,
        },
    }, async ({ title, description, teamId }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = teamId
                ? await client.createProject(title, description, teamId)
                : await client.createProject(title, description);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_project", {
        title: "Get a Pinpole project",
        annotations: { readOnlyHint: true },
        inputSchema: { projectId: z.string(), teamId: teamIdSchema },
    }, async ({ projectId, teamId }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getProject(projectId, teamId);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_update_project", {
        title: "Update a Pinpole project",
        annotations: { destructiveHint: false },
        inputSchema: {
            projectId: z.string(),
            title: z.string().optional(),
            description: z.string().optional(),
            teamId: teamIdSchema,
        },
    }, async ({ projectId, title, description, teamId }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.updateProject(projectId, { title, description }, teamId);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_delete_project", {
        title: "Delete a Pinpole project",
        annotations: { destructiveHint: true },
        inputSchema: { projectId: z.string(), teamId: teamIdSchema },
    }, async ({ projectId, teamId }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.deleteProject(projectId, teamId);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
}
