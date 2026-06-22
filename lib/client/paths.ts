export function projectsBase(teamId?: string): string {
  return teamId ? `/api/teams/${encodeURIComponent(teamId)}/projects` : "/api/projects";
}

export function projectPath(projectId: string, teamId?: string): string {
  return `${projectsBase(teamId)}/${encodeURIComponent(projectId)}`;
}

export function workspacesPath(projectId: string, teamId?: string): string {
  return `${projectPath(projectId, teamId)}/workspaces`;
}

export function workspacePath(projectId: string, workspaceId: string, teamId?: string): string {
  return `${workspacesPath(projectId, teamId)}/${encodeURIComponent(workspaceId)}`;
}

export function teamPath(teamId: string, suffix = ""): string {
  return `/api/teams/${encodeURIComponent(teamId)}${suffix}`;
}
