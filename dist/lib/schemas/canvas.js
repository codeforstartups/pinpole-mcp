/**
 * Tool results for Pinpole canvas — inline embed in chat (MCP App) + link fallbacks.
 *
 * When the user has PINPOLE_API_TOKEN set, we mint a short-lived embed URL
 * (`/embed/canvas?t=…`) so Cursor can render the read-only canvas inline without
 * loading the full Pinpole app or requiring browser login.
 */
import { mcpIconBaseUrl } from "../mcp-apps/icon-base-url.js";
/** VS Code Simple Browser: opens a URL in an editor panel inside Cursor. */
export function cursorSimpleBrowserUri(url) {
    return `command:simpleBrowser.show?${encodeURIComponent(JSON.stringify([url]))}`;
}
export function canvasOpenHints(viewUrl, hasEmbed) {
    const simpleBrowserUri = cursorSimpleBrowserUri(viewUrl);
    const embedNote = hasEmbed
        ? "The canvas should render inline below (read-only). No Pinpole login required."
        : "Sign in to Pinpole in the browser if prompted.";
    return {
        browserNavigateUrl: viewUrl,
        simpleBrowserUri,
        simpleBrowserMarkdown: `[Open Pinpole canvas in Cursor](${simpleBrowserUri})`,
        instructions: `${embedNote} ` +
            "You can also click **Pinpole canvas** or **Open in Cursor Simple Browser**. " +
            "For the full interactive editor (drag-and-drop), use **Open interactive canvas in Pinpole**.",
    };
}
export async function fetchWorkspaceArchitecture(client, projectId, workspaceId, teamId) {
    try {
        const { workspace } = await client.getWorkspace(projectId, workspaceId, teamId);
        const w = workspace;
        return {
            title: w.title,
            architecture: {
                nodes: w.architecture?.nodes ?? [],
                edges: w.architecture?.edges ?? [],
            },
        };
    }
    catch {
        return undefined;
    }
}
/**
 * Build a tool result with inline canvas (MCP UI resource) when embed link minting
 * succeeds, plus link fallbacks for hosts without UI support.
 */
export async function canvasResult(client, projectId, workspaceId, structured, summary, teamId) {
    const canvasUrl = client.canvasUrl(projectId, workspaceId, teamId);
    let embedUrl;
    let embedExpiresAt;
    if (client.hasCredentials) {
        try {
            const link = await client.createEmbedLink(projectId, workspaceId, teamId);
            embedUrl = link.url;
            embedExpiresAt = link.expiresAt;
        }
        catch {
            // best-effort: fall back to full-app deep link
        }
    }
    const viewUrl = embedUrl ?? canvasUrl;
    const hints = canvasOpenHints(viewUrl, Boolean(embedUrl));
    const workspaceArch = await fetchWorkspaceArchitecture(client, projectId, workspaceId, teamId);
    const architecture = workspaceArch?.architecture ?? { nodes: [], edges: [] };
    const iconBaseUrl = mcpIconBaseUrl(client.baseUrl);
    const payload = {
        ...structured,
        canvasUrl,
        projectId,
        workspaceId,
        ...(workspaceArch?.title ? { title: workspaceArch.title } : {}),
        architecture,
        iconBaseUrl,
        ...(embedUrl ? { embedUrl, embedExpiresAt } : {}),
        openInCursor: hints,
        message: summary ?? `Pinpole canvas ready: ${viewUrl}`,
    };
    const content = [
        {
            type: "text",
            text: [payload.message, "", hints.instructions, "", hints.simpleBrowserMarkdown].join("\n"),
        },
    ];
    if (embedUrl) {
        // MCP Apps: embedUrl is delivered via structuredContent; the registered
        // ui://pinpole/canvas resource renders it in a sandboxed iframe in chat.
    }
    content.push({
        type: "resource_link",
        uri: viewUrl,
        name: "Pinpole canvas",
        title: "Pinpole canvas",
        mimeType: "text/html",
        description: embedUrl
            ? "Read-only architecture canvas — opens without Pinpole login."
            : "Interactive cloud architecture canvas.",
    });
    if (embedUrl) {
        content.push({
            type: "resource_link",
            uri: canvasUrl,
            name: "Open interactive canvas in Pinpole",
            title: "Open in Pinpole",
            mimeType: "text/html",
            description: "Full drag-and-drop editor at app.pinpole.cloud (requires sign-in).",
        });
    }
    content.push({
        type: "resource_link",
        uri: hints.simpleBrowserUri,
        name: "Open in Cursor Simple Browser",
        title: "Open in Cursor",
        mimeType: "text/html",
        description: "Opens the canvas in a browser panel inside the Cursor editor window.",
    });
    return {
        content,
        structuredContent: payload,
    };
}
