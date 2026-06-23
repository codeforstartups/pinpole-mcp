import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { getCanvasUiTheme, setCanvasUiTheme } from "../canvas-theme.js";
import { CANVAS_TOOL_UI_META } from "../register-canvas-app.js";
import { toFlatGraph } from "../graph.js";
import { authErrorResult, requireCredentials, resolveClient } from "../tool-helpers.js";
import { graphSchema } from "../schemas/common.js";
import { errText, linkResult, textAnd } from "../schemas/responses.js";
export function registerSettingsTools(server, clientOrFactory) {
    const getClient = () => resolveClient(clientOrFactory);
    server.registerTool("pinpole_get_me", { title: "Get current user", annotations: { readOnlyHint: true }, inputSchema: {} }, async () => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getMe();
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_list_api_tokens", { title: "List API tokens", annotations: { readOnlyHint: true }, inputSchema: {} }, async () => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.listApiTokens();
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_create_api_token", {
        title: "Create API token",
        annotations: { destructiveHint: false },
        inputSchema: { label: z.string().optional() },
    }, async ({ label }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.createApiToken(label);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_revoke_api_token", {
        title: "Revoke API token",
        annotations: { destructiveHint: true },
        inputSchema: { tokenId: z.string() },
    }, async ({ tokenId }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.revokeApiToken(tokenId);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_subscription", { title: "Get subscription plan", annotations: { readOnlyHint: true }, inputSchema: {} }, async () => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getSubscription();
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_usage", { title: "Get usage quotas", annotations: { readOnlyHint: true }, inputSchema: {} }, async () => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.getUsage();
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_open_billing_portal", {
        title: "Open Stripe billing portal",
        annotations: { readOnlyHint: true },
        inputSchema: {},
    }, async () => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = (await client.openBillingPortal());
            const url = String(out.url ?? "");
            if (url)
                return linkResult(url, "Open billing portal in browser.", out);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_export_terraform_server", {
        title: "Export Terraform via Pinpole API",
        annotations: { readOnlyHint: true },
        inputSchema: { graph: graphSchema },
    }, async ({ graph }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.exportTerraformServer(toFlatGraph(graph));
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_export_gif_share", {
        title: "Share architecture GIF",
        annotations: { readOnlyHint: true },
        inputSchema: { body: z.record(z.string(), z.unknown()) },
    }, async ({ body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.exportGifShare(body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    registerAppTool(server, "pinpole_toggle_theme", {
        title: "Toggle Pinpole theme",
        annotations: { destructiveHint: false },
        description: "Toggle dark/light theme for the Pinpole MCP canvas in chat. " +
            "Pass theme to set explicitly instead of toggling.",
        _meta: CANVAS_TOOL_UI_META,
        inputSchema: {
            theme: z.enum(["light", "dark"]).optional(),
        },
    }, async ({ theme }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            let previous = getCanvasUiTheme();
            if (creds.ok) {
                try {
                    const remote = await client.getTheme();
                    if (remote.theme === "light" || remote.theme === "dark") {
                        previous = remote.theme;
                        setCanvasUiTheme(previous);
                    }
                }
                catch {
                    // best-effort: use in-memory MCP canvas theme
                }
            }
            const next = theme ?? (previous === "light" ? "dark" : "light");
            setCanvasUiTheme(next);
            if (creds.ok) {
                try {
                    await client.setTheme(next);
                }
                catch {
                    // MCP canvas theme still updates in chat
                }
            }
            const toggled = !theme && next !== previous;
            const payload = { theme: next, previous, toggled };
            return {
                content: [
                    {
                        type: "text",
                        text: `Pinpole theme ${toggled ? "toggled" : "set"} to ${next}.`,
                    },
                ],
                structuredContent: payload,
            };
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_list_notifications", { title: "List notifications", annotations: { readOnlyHint: true }, inputSchema: {} }, async () => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.listNotifications();
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
}
