export function projectsBase(teamId) {
    return teamId ? `/api/teams/${encodeURIComponent(teamId)}/projects` : "/api/projects";
}
export function projectPath(projectId, teamId) {
    return `${projectsBase(teamId)}/${encodeURIComponent(projectId)}`;
}
export function workspacesPath(projectId, teamId) {
    return `${projectPath(projectId, teamId)}/workspaces`;
}
export function workspacePath(projectId, workspaceId, teamId) {
    return `${workspacesPath(projectId, teamId)}/${encodeURIComponent(workspaceId)}`;
}
export function teamPath(teamId, suffix = "") {
    return `/api/teams/${encodeURIComponent(teamId)}${suffix}`;
}
