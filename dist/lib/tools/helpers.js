export async function resolveTarget(client, opts) {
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
export function buildTraffic(t) {
    return {
        rps: t.rps,
        durationSeconds: t.durationSeconds,
        totalRequests: t.totalRequests ?? Math.round(t.rps * t.durationSeconds),
        pattern: t.pattern ?? "constant",
    };
}
