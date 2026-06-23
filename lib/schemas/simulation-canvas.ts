/**
 * Tool results for Pinpole simulation canvas — real embed in chat (no SVG fallback).
 */

import type { PinpoleClient } from "../client.js";

export type SimulationCanvasOpenHints = {
  browserNavigateUrl: string;
  simpleBrowserUri: string;
  simpleBrowserMarkdown: string;
  instructions: string;
};

type ContentBlock =
  | { type: "text"; text: string }
  | {
      type: "resource_link";
      uri: string;
      name: string;
      title?: string;
      mimeType: string;
      description?: string;
    };

export function cursorSimpleBrowserUri(url: string): string {
  return `command:simpleBrowser.show?${encodeURIComponent(JSON.stringify([url]))}`;
}

export function simulationCanvasOpenHints(viewUrl: string): SimulationCanvasOpenHints {
  const simpleBrowserUri = cursorSimpleBrowserUri(viewUrl);
  return {
    browserNavigateUrl: viewUrl,
    simpleBrowserUri,
    simpleBrowserMarkdown: `[Open Pinpole simulation canvas in Cursor](${simpleBrowserUri})`,
    instructions:
      "The Pinpole simulation canvas should render inline below with the real Simulate controls. " +
      "No Pinpole browser login is required. Click **Open in Cursor** if the embed does not appear.",
  };
}

export type SimulationCanvasResultPayload = Record<string, unknown> & {
  canvasUrl: string;
  projectId: string;
  workspaceId: string;
  title?: string;
  embedUrl?: string;
  embedExpiresAt?: number;
  capabilities: string[];
  openInCursor: SimulationCanvasOpenHints;
  message: string;
};

async function fetchWorkspaceTitle(
  client: PinpoleClient,
  projectId: string,
  workspaceId: string,
  teamId?: string,
): Promise<string | undefined> {
  try {
    const { workspace } = await client.getWorkspace(projectId, workspaceId, teamId);
    const w = workspace as { title?: string };
    return w.title;
  } catch {
    return undefined;
  }
}

export async function simulationCanvasResult(
  client: PinpoleClient,
  projectId: string,
  workspaceId: string,
  structured: Record<string, unknown>,
  summary?: string,
  teamId?: string,
) {
  const canvasUrl = client.canvasUrl(projectId, workspaceId, teamId);
  let embedUrl: string | undefined;
  let embedExpiresAt: number | undefined;

  if (client.hasCredentials) {
    try {
      const link = await client.createEmbedLink(projectId, workspaceId, teamId, undefined, "simulate");
      embedUrl = link.url;
      embedExpiresAt = link.expiresAt;
    } catch {
      // fall through
    }
  }

  const viewUrl = embedUrl ?? canvasUrl;
  const hints = simulationCanvasOpenHints(viewUrl);
  const title = await fetchWorkspaceTitle(client, projectId, workspaceId, teamId);

  const payload: SimulationCanvasResultPayload = {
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

  const content: ContentBlock[] = [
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
