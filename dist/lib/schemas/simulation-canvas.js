/**
 * Tool results for Pinpole simulation canvas — real embed in chat (no SVG fallback).
 */
export function cursorSimpleBrowserUri(url) {
    return `command:simpleBrowser.show?${encodeURIComponent(JSON.stringify([url]))}`;
}
export function simulationCanvasOpenHints(viewUrl) {
    const simpleBrowserUri = cursorSimpleBrowserUri(viewUrl);
    return {
        browserNavigateUrl: viewUrl,
        simpleBrowserUri,
        simpleBrowserMarkdown: `[Open Pinpole simulation canvas in Cursor](${simpleBrowserUri})`,
        instructions: "The Pinpole simulation canvas should render inline below with the real Simulate controls. " +
            "No Pinpole browser login is required. Click **Open in Cursor** if the embed does not appear.",
    };
}
async function fetchWorkspaceTitle(client, projectId, workspaceId, teamId) {
    try {
        const { workspace } = await client.getWorkspace(projectId, workspaceId, teamId);
        const w = workspace;
        return w.title;
    }
    catch {
        return undefined;
    }
}
export async function simulationCanvasResult(client, projectId, workspaceId, structured, summary, teamId) {
    const canvasUrl = client.canvasUrl(projectId, workspaceId, teamId);
    let embedUrl;
    let embedExpiresAt;
    if (client.hasCredentials) {
        try {
            const link = await client.createEmbedLink(projectId, workspaceId, teamId, undefined, "simulate");
            embedUrl = link.url;
            embedExpiresAt = link.expiresAt;
        }
        catch {
            // fall through
        }
    }
    const viewUrl = embedUrl ?? canvasUrl;
    const hints = simulationCanvasOpenHints(viewUrl);
    const title = await fetchWorkspaceTitle(client, projectId, workspaceId, teamId);
    const payload = {
        ...structured,
        canvasUrl,
        projectId,
        workspaceId,
        ...(title ? { title } : {}),
        capabilities: ["view", "simulate"],
        ...(embedUrl ? { embedUrl, embedExpiresAt } : {}),
        openInCursor: hints,
        message: summary ?? `Pinpole simulation canvas ready: ${viewUrl}`,
    };
    const content = [
        {
            type: "text",
            text: [payload.message, "", hints.instructions, "", hints.simpleBrowserMarkdown].join("\n"),
        },
    ];
    if (embedUrl) {
        content.push({
            type: "resource_link",
            uri: embedUrl,
            name: "Pinpole simulation canvas",
            title: "Pinpole simulation canvas",
            mimeType: "text/html",
            description: "Interactive canvas with live simulation — opens without Pinpole login.",
        });
    }
    content.push({
        type: "resource_link",
        uri: canvasUrl,
        name: "Open interactive canvas in Pinpole",
        title: "Open in Pinpole",
        mimeType: "text/html",
        description: "Full drag-and-drop editor in the Pinpole app.",
    });
    content.push({
        type: "resource_link",
        uri: hints.simpleBrowserUri,
        name: "Open in Cursor Simple Browser",
        title: "Open in Cursor",
        mimeType: "text/html",
        description: "Opens the simulation canvas in a browser panel inside Cursor.",
    });
    return {
        content,
        structuredContent: payload,
    };
}
