import { z } from "zod";
import { authErrorResult, requireCredentials, resolveClient } from "../tool-helpers.js";
import { errText, linkResult, textAnd } from "../schemas/responses.js";
export function registerDeployTools(server, clientOrFactory) {
    const getClient = () => resolveClient(clientOrFactory);
    server.registerTool("pinpole_list_deployments", {
        title: "List deployments for a workspace",
        annotations: { readOnlyHint: true },
        inputSchema: {
            projectId: z.string(),
            workspaceId: z.string(),
            provider: z.string().optional(),
            limit: z.number().optional(),
        },
    }, async (q) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.listDeployments(q);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_deploy_status", {
        title: "Get deployment status",
        annotations: { readOnlyHint: true },
        inputSchema: { deploymentId: z.string() },
    }, async ({ deploymentId }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getDeployStatus(deploymentId);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_deploy_latest", {
        title: "Get latest deployment for workspace",
        annotations: { readOnlyHint: true },
        inputSchema: { projectId: z.string(), workspaceId: z.string() },
    }, async (q) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getDeployLatest(q);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_drift", {
        title: "Check AWS deploy drift",
        annotations: { readOnlyHint: true },
        inputSchema: {
            accountId: z.string(),
            region: z.string(),
            nodes: z.array(z.record(z.string(), z.unknown())),
            stackName: z.string().optional(),
            projectId: z.string().optional(),
            workspaceId: z.string().optional(),
        },
    }, async (body) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getDrift(body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_gcp_drift", {
        title: "Check GCP deploy drift",
        annotations: { readOnlyHint: true },
        inputSchema: { body: z.record(z.string(), z.unknown()) },
    }, async ({ body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getGcpDrift(body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_resource_info", {
        title: "Get deployed resource info",
        annotations: { readOnlyHint: true },
        inputSchema: {
            deploymentId: z.string().optional(),
            projectId: z.string().optional(),
            workspaceId: z.string().optional(),
            accountId: z.string().optional(),
            region: z.string().optional(),
        },
    }, async (q) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getResourceInfo(q);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_deploy_execute", {
        title: "Execute AWS deployment",
        annotations: { destructiveHint: true },
        inputSchema: {
            accountId: z.string(),
            projectId: z.string(),
            workspaceId: z.string(),
            nodes: z.array(z.record(z.string(), z.unknown())),
            edges: z.array(z.record(z.string(), z.unknown())).optional(),
            region: z.string().optional(),
        },
    }, async (body) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.deployExecute(body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_deploy_gcp_execute", {
        title: "Execute GCP deployment",
        annotations: { destructiveHint: true },
        inputSchema: { body: z.record(z.string(), z.unknown()) },
    }, async ({ body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.deployGcpExecute(body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_deploy_apply_changes", {
        title: "Apply incremental deploy changes",
        annotations: { destructiveHint: true },
        inputSchema: { body: z.record(z.string(), z.unknown()) },
    }, async ({ body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.deployApplyChanges(body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_deploy_cancel", {
        title: "Cancel a deployment",
        annotations: { destructiveHint: true },
        inputSchema: { deploymentId: z.string(), reason: z.string().optional() },
    }, async ({ deploymentId, reason }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.deployCancel(deploymentId, reason);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_canvas_sync", {
        title: "Sync canvas to cloud",
        annotations: { destructiveHint: true },
        inputSchema: { body: z.record(z.string(), z.unknown()) },
    }, async ({ body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.canvasSync(body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_start_aws_connect", {
        title: "Start AWS account connection",
        annotations: { readOnlyHint: true },
        inputSchema: { body: z.record(z.string(), z.unknown()).optional() },
    }, async ({ body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = (await client.startAwsConnect(body ?? {}));
            const url = String(out.url ?? out.onboardingUrl ?? out.consoleUrl ?? "");
            if (url)
                return linkResult(url, "Open in browser to connect AWS.", out);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_start_gcp_connect", {
        title: "Start GCP OAuth connection",
        annotations: { readOnlyHint: true },
        inputSchema: { projectId: z.string().optional(), workspaceId: z.string().optional() },
    }, async (q) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = (await client.startGcpConnect(q));
            const url = String(out.url ?? out.authUrl ?? "");
            if (url)
                return linkResult(url, "Open in browser to connect GCP.", out);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_start_cloudflare_connect", {
        title: "Start Cloudflare connection",
        annotations: { readOnlyHint: true },
        inputSchema: { body: z.record(z.string(), z.unknown()).optional() },
    }, async ({ body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = (await client.startCloudflareConnect(body ?? {}));
            const url = String(out.url ?? "");
            if (url)
                return linkResult(url, "Open in browser to connect Cloudflare.", out);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
}
