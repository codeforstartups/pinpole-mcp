import { z } from "zod";
import { authErrorResult, requireCredentials, resolveClient } from "../tool-helpers.js";
import { teamIdSchema } from "../schemas/common.js";
import { errText, textAnd } from "../schemas/responses.js";
export function registerTemplateTools(server, clientOrFactory) {
    const getClient = () => resolveClient(clientOrFactory);
    server.registerTool("pinpole_list_templates", {
        title: "List architecture templates",
        annotations: { readOnlyHint: true },
        inputSchema: { provider: z.string().optional() },
    }, async ({ provider }) => {
        try {
            const out = await getClient().listTemplates(provider);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_template", {
        title: "Get a template by id",
        annotations: { readOnlyHint: true },
        inputSchema: { templateId: z.string() },
    }, async ({ templateId }) => {
        try {
            const out = await getClient().getTemplate(templateId);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_apply_template", {
        title: "Apply template to workspace",
        annotations: { destructiveHint: false },
        inputSchema: {
            templateId: z.string(),
            projectId: z.string(),
            workspaceId: z.string(),
            teamId: teamIdSchema,
            mode: z.enum(["replace"]).optional(),
        },
    }, async ({ templateId, projectId, workspaceId, teamId, mode }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.applyTemplate(templateId, {
                projectId,
                workspaceId,
                teamId,
                mode,
            });
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_clone_template", {
        title: "Clone a template",
        annotations: { destructiveHint: false },
        inputSchema: { templateId: z.string(), body: z.record(z.string(), z.unknown()).optional() },
    }, async ({ templateId, body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.cloneTemplate(templateId, body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_rollback_template", {
        title: "Rollback a template version",
        annotations: { destructiveHint: true },
        inputSchema: { templateId: z.string(), body: z.record(z.string(), z.unknown()).optional() },
    }, async ({ templateId, body }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.rollbackTemplate(templateId, body);
            return textAnd(out, out);
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_create_template_from_image", {
        title: "Create template from architecture image",
        annotations: { destructiveHint: false },
        description: "Analyze an architecture screenshot with vision AI and create a Pinpole template that mirrors the " +
            "original layout: nested group boxes (VPC, subnets, layers, side panels), service nodes parented " +
            "inside their boxes, Users/actor entry icons, connections, and accurate box sizing. Admin required.",
        inputSchema: {
            imageBase64: z.string().min(1),
            title: z.string().min(1),
            mimeType: z.string().optional(),
            provider: z.enum(["aws", "azure", "gcp"]).optional(),
            slug: z.string().optional(),
            description: z.string().optional(),
            category: z.string().optional(),
            tags: z.array(z.string()).optional(),
            difficulty: z.enum(["beginner", "intermediate", "advanced"]).optional(),
            featured: z.boolean().optional(),
            status: z.enum(["draft", "published"]).optional(),
            prompt: z.string().optional(),
            useImageAsPreview: z.boolean().optional(),
        },
    }, async ({ imageBase64, title, mimeType, provider, slug, description, category, tags, difficulty, featured, status, prompt, useImageAsPreview, }) => {
        try {
            const client = getClient();
            const creds = requireCredentials(client);
            if (!creds.ok)
                return authErrorResult(creds.message);
            const out = await client.createTemplateFromImage({
                imageBase64,
                title,
                mimeType,
                provider,
                slug,
                description,
                category,
                tags,
                difficulty,
                featured,
                status,
                prompt,
                useImageAsPreview,
            });
            const summary = {
                templateId: out.templateId,
                slug: out.slug,
                status: out.status,
                previewImageUrl: out.previewImageUrl,
                nodeCount: out.nodeCount,
                serviceNodeCount: out.serviceNodeCount,
                edgeCount: out.edgeCount,
                unmappedComponents: out.unmappedComponents,
                warnings: out.warnings,
                analysis: out.analysis,
                explanation: out.explanation,
            };
            const text = [
                `Template created: ${out.templateId}`,
                out.slug ? `slug: ${out.slug}` : null,
                `status: ${out.status ?? "draft"}`,
                `nodes: ${out.nodeCount} (${out.serviceNodeCount} services), edges: ${out.edgeCount}`,
                out.previewImageUrl ? `preview: ${out.previewImageUrl}` : null,
                out.unmappedComponents?.length
                    ? `unmapped: ${out.unmappedComponents.join(", ")}`
                    : null,
                out.warnings?.length ? `warnings: ${out.warnings.join("; ")}` : null,
            ]
                .filter(Boolean)
                .join("\n");
            return {
                content: [{ type: "text", text }],
                structuredContent: summary,
            };
        }
        catch (e) {
            return errText(e);
        }
    });
}
