import type { PinpoleClient } from "../client.js";
import type { TrafficConfig } from "../client.js";
import type { z } from "zod";
import type { trafficSchema } from "../schemas/common.js";

export async function resolveTarget(
  client: PinpoleClient,
  opts: { projectId?: string; workspaceId?: string; title?: string; teamId?: string },
): Promise<{ projectId: string; workspaceId: string }> {
  const title = opts.title?.trim() || "MCP Architecture";
  let projectId = opts.projectId;
  if (!projectId) {
    const { project } = await client.createProject(title, undefined, opts.teamId);
    projectId = project.id;
  }
  let workspaceId = opts.workspaceId;
  if (!workspaceId) {
    const { workspace } = await client.createWorkspace(projectId, title, ["aws"], opts.teamId);
    workspaceId = workspace.id;
  }
  return { projectId, workspaceId };
}

export function buildTraffic(t: z.infer<typeof trafficSchema>): TrafficConfig {
  return {
    rps: t.rps,
    durationSeconds: t.durationSeconds,
    totalRequests: t.totalRequests ?? Math.round(t.rps * t.durationSeconds),
    pattern: t.pattern ?? "constant",
  };
}
