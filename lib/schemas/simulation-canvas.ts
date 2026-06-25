/**
 * Tool results for Pinpole simulation canvas — real embed in chat (no SVG fallback).
 */

import type { PinpoleClient } from "../client.js";
import { mcpIconBaseUrl } from "../mcp-apps/icon-base-url.js";
import { SIMULATION_CANVAS_TOOL_UI_META } from "../register-simulation-canvas-app.js";
import { fetchWorkspaceArchitecture, type CanvasArchitecture } from "./canvas.js";

export type SimulationCanvasOpenHints = {
  browserNavigateUrl: string;
  simpleBrowserUri: string;
  simpleBrowserMarkdown: string;
  instructions: string;
};

type ContentBlock = { type: "text"; text: string };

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
  architecture?: CanvasArchitecture;
  iconBaseUrl?: string;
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
  const workspaceArch = await fetchWorkspaceArchitecture(client, projectId, workspaceId, teamId);
  const title = workspaceArch?.title ?? (await fetchWorkspaceTitle(client, projectId, workspaceId, teamId));
  const architecture = workspaceArch?.architecture ?? { nodes: [], edges: [] };
  const iconBaseUrl = mcpIconBaseUrl(client.baseUrl);

  const payload: SimulationCanvasResultPayload = {
    ...structured,
    canvasUrl,
    projectId,
    workspaceId,
    ...(title ? { title } : {}),
    architecture,
    iconBaseUrl,
    apiBaseUrl: client.baseUrl.replace(/\/+$/, ""),
    defaultTraffic: { rps: 1000, durationSeconds: 60, pattern: "constant" as const },
    capabilities: ["view", "simulate"],
    ...(embedUrl ? { embedUrl, embedExpiresAt } : {}),
    openInCursor: hints,
    message: summary ?? `Pinpole simulation canvas ready: ${viewUrl}`,
  };

  const content: ContentBlock[] = [
    {
      type: "text",
      text: [
        payload.message,
        "",
        hints.instructions,
        "",
        hints.simpleBrowserMarkdown,
        `[Open interactive canvas in Pinpole](${canvasUrl})`,
      ].join("\n"),
    },
  ];

  const result = {
    content,
    structuredContent: payload,
    _meta: SIMULATION_CANVAS_TOOL_UI_META,
  };

  // #region agent log
  fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
    body: JSON.stringify({
      sessionId: "d34ffa",
      runId: "post-fix-3",
      hypothesisId: "H9",
      location: "simulation-canvas.ts:simulationCanvasResult",
      message: "simulation canvas tool result built",
      data: {
        projectId,
        workspaceId,
        hasEmbedUrl: Boolean(embedUrl),
        nodeCount: architecture.nodes.length,
        edgeCount: architecture.edges.length,
        contentBlockTypes: content.map((c) => c.type),
        structuredKeys: Object.keys(payload),
        resultHasMeta: true,
      },
      timestamp: Date.now(),
    }),
  }).catch(() => {});
  // #endregion

  return result;
}
