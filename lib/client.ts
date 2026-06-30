import type { ArchitectureGraph } from "./terraform.js";
import {
  projectPath,
  projectsBase,
  teamPath,
  workspacePath,
  workspacesPath,
} from "./client/paths.js";

export interface PinpoleClientConfig {
  baseUrl: string;
  token?: string;
  devUserId?: string;
}

export interface FlatNode {
  id: string;
  serviceType: string;
  label: string;
  config?: Record<string, unknown>;
  position?: { x: number; y: number };
}
export interface FlatEdge {
  id?: string;
  source: string;
  target: string;
  label?: string;
}
export interface FlatGraph {
  nodes: FlatNode[];
  edges: FlatEdge[];
}

export interface TrafficConfig {
  totalRequests: number;
  rps: number;
  durationSeconds: number;
  pattern: "constant" | "ramp" | "spike" | "wave";
}

export class PinpoleApiError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "PinpoleApiError";
    this.status = status;
    this.body = body;
  }
}

type RequestInit = {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
};

export class PinpoleClient {
  readonly baseUrl: string;
  private readonly token?: string;
  private readonly devUserId?: string;

  constructor(config: PinpoleClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.token = config.token;
    this.devUserId = config.devUserId;
  }

  static fromEnv(): PinpoleClient {
    const baseUrl = process.env.PINPOLE_BASE_URL?.trim() || "https://app.pinpole.cloud";
    return new PinpoleClient({
      baseUrl,
      token: process.env.PINPOLE_API_TOKEN?.trim() || undefined,
      devUserId: process.env.PINPOLE_DEV_USER_ID?.trim() || undefined,
    });
  }

  get hasCredentials(): boolean {
    return Boolean(this.token || this.devUserId);
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.token) h["Authorization"] = `Bearer ${this.token}`;
    if (this.devUserId) h["x-pinpole-dev-userid"] = this.devUserId;
    return h;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    let url = `${this.baseUrl}${path}`;
    if (init.query) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(init.query)) {
        if (v !== undefined && v !== "") qs.set(k, String(v));
      }
      const q = qs.toString();
      if (q) url += `?${q}`;
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method: init.method ?? "GET",
        headers: this.headers(),
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch (e) {
      throw new PinpoleApiError(
        `Network error calling ${url}: ${e instanceof Error ? e.message : String(e)}`,
        0,
        null,
      );
    }

    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }

    if (!res.ok) {
      if (res.status === 401) {
        throw new PinpoleApiError(
          `Unauthorized (401) from ${path}. Set PINPOLE_API_TOKEN or PINPOLE_DEV_USER_ID.`,
          401,
          json,
        );
      }
      const detail =
        json && typeof json === "object" && "error" in json
          ? String((json as { error: unknown }).error)
          : res.statusText;
      throw new PinpoleApiError(`${path} failed (${res.status}): ${detail}`, res.status, json);
    }

    return json as T;
  }

  canvasUrl(projectId: string, workspaceId: string, teamId?: string): string {
    const params = new URLSearchParams({ project: projectId, workspace: workspaceId });
    if (teamId) params.set("team", teamId);
    return `${this.baseUrl}/canvas?${params.toString()}`;
  }

  /**
   * Mint a short-lived, read-only embed URL for rendering the canvas in chat
   * (MCP App iframe) without loading the full Pinpole app or browser login.
   * Requires PINPOLE_API_TOKEN (or dev header).
   */
  async createEmbedLink(
    projectId: string,
    workspaceId: string,
    teamId?: string,
    ttlSeconds?: number,
    mode: "readonly" | "simulate" = "readonly",
  ): Promise<{ url: string; expiresAt: number; mode?: string }> {
    return this.request("/api/embed/canvas-link", {
      method: "POST",
      body: {
        projectId,
        workspaceId,
        ...(teamId ? { teamId } : {}),
        ...(ttlSeconds !== undefined ? { ttlSeconds } : {}),
        mode,
      },
    });
  }

  // --- AI -------------------------------------------------------------------
  async aiArchitect(
    prompt: string,
    existingNodes?: { serviceType: string; label: string }[],
    teamId?: string,
  ) {
    return this.request<{ nodes: FlatNode[]; edges: FlatEdge[]; explanation: string }>(
      "/api/ai-architect",
      { method: "POST", body: { prompt, existingNodes, teamId } },
    );
  }

  async aiArchitectChat(body: {
    messages: Array<{ role: string; content: string }>;
    provider?: string;
    existingNodes?: Array<{ serviceType: string; label: string }>;
    teamId?: string;
  }) {
    const url = `${this.baseUrl}/api/ai-architect/chat`;
    const res = await fetch(url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new PinpoleApiError(`ai-architect/chat failed (${res.status})`, res.status, text);
    }

    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("text/event-stream")) {
      return res.json();
    }

    const text = await res.text();
    const nodes: FlatNode[] = [];
    const edges: FlatEdge[] = [];
    let explanation = "";
    for (const line of text.split("\n")) {
      if (!line.startsWith("data: ")) continue;
      try {
        const ev = JSON.parse(line.slice(6)) as { type?: string; data?: unknown };
        if (ev.type === "architecture_node" && ev.data) nodes.push(ev.data as FlatNode);
        if (ev.type === "architecture_edge" && ev.data) edges.push(ev.data as FlatEdge);
        if (ev.type === "architecture_explanation" && typeof ev.data === "string") explanation = ev.data;
      } catch {
        // skip
      }
    }
    return { nodes, edges, explanation, raw: text };
  }

  async aiArchitectVision(body: { imageBase64: string; mimeType?: string; prompt?: string }) {
    return this.request<unknown>("/api/ai-architect/vision", { method: "POST", body });
  }

  async recommendConnection(source: Record<string, unknown>, target: Record<string, unknown>) {
    return this.request<unknown>("/api/recommend-connection", {
      method: "POST",
      body: { source, target },
    });
  }

  // --- Simulation -----------------------------------------------------------
  async simulate(graph: ArchitectureGraph, trafficConfig: TrafficConfig) {
    return this.request<{ simulationId: string; status: string; result: unknown }>("/api/simulate", {
      method: "POST",
      body: { graph, trafficConfig },
    });
  }

  async simulationRecommendations(body: Record<string, unknown>) {
    return this.request<unknown>("/api/simulation/recommendations", { method: "POST", body });
  }

  async runSimulation(runId: string, teamId?: string) {
    return this.request<unknown>("/api/simulation/run", {
      method: "POST",
      body: { runId, teamId },
    });
  }

  async getSimulation(id: string) {
    return this.request<unknown>(`/api/simulation/${encodeURIComponent(id)}`);
  }

  async listSimulations(projectId: string, workspaceId: string) {
    return this.request<unknown>("/api/simulation/executions", {
      query: { projectId, workspaceId },
    });
  }

  // --- Projects -------------------------------------------------------------
  async listProjects(teamId?: string) {
    return this.request<{ projects: Array<{ id: string; title: string }> }>(projectsBase(teamId));
  }

  async getProject(projectId: string, teamId?: string) {
    return this.request<{ project: Record<string, unknown> }>(projectPath(projectId, teamId));
  }

  async createProject(title: string, description?: string, teamId?: string) {
    return this.request<{ project: { id: string; title: string } }>(projectsBase(teamId), {
      method: "POST",
      body: { title, description },
    });
  }

  async updateProject(projectId: string, body: { title?: string; description?: string }, teamId?: string) {
    return this.request<{ ok: boolean }>(projectPath(projectId, teamId), { method: "PATCH", body });
  }

  async deleteProject(projectId: string, teamId?: string) {
    return this.request<{ ok: boolean }>(projectPath(projectId, teamId), { method: "DELETE" });
  }

  // --- Workspaces -----------------------------------------------------------
  async listWorkspaces(projectId: string, teamId?: string) {
    return this.request<{ workspaces: Array<{ id: string; title: string }> }>(
      workspacesPath(projectId, teamId),
    );
  }

  async getWorkspace(projectId: string, workspaceId: string, teamId?: string) {
    return this.request<{ workspace: Record<string, unknown> }>(
      workspacePath(projectId, workspaceId, teamId),
    );
  }

  async createWorkspace(
    projectId: string,
    title: string,
    cloudProviders: string[] = ["aws"],
    teamId?: string,
  ) {
    return this.request<{ workspace: { id: string; title: string } }>(
      workspacesPath(projectId, teamId),
      { method: "POST", body: { title, cloudProviders } },
    );
  }

  async updateWorkspace(
    projectId: string,
    workspaceId: string,
    body: {
      title?: string;
      description?: string;
      architecture?: { nodes: unknown[]; edges: unknown[] };
      cloudProviders?: string[];
    },
    teamId?: string,
  ) {
    return this.request<{ ok: boolean }>(workspacePath(projectId, workspaceId, teamId), {
      method: "PATCH",
      body,
    });
  }

  async patchArchitecture(
    projectId: string,
    workspaceId: string,
    architecture: { nodes: unknown[]; edges: unknown[] },
    teamId?: string,
  ) {
    return this.updateWorkspace(projectId, workspaceId, { architecture }, teamId);
  }

  async deleteWorkspace(projectId: string, workspaceId: string, teamId?: string) {
    return this.request<{ ok: boolean }>(workspacePath(projectId, workspaceId, teamId), {
      method: "DELETE",
    });
  }

  // --- Deploy ---------------------------------------------------------------
  async listDeployments(query: {
    projectId: string;
    workspaceId: string;
    provider?: string;
    limit?: number;
  }) {
    return this.request<unknown>("/api/deploy/deployments", { query });
  }

  async getDeployStatus(deploymentId: string) {
    return this.request<unknown>("/api/deploy/status", { query: { deploymentId } });
  }

  async getDeployLatest(query: { projectId: string; workspaceId: string }) {
    return this.request<unknown>("/api/deploy/latest", { query });
  }

  async getDrift(body: Record<string, unknown>) {
    return this.request<unknown>("/api/deploy/drift", { method: "POST", body });
  }

  async getGcpDrift(body: Record<string, unknown>) {
    return this.request<unknown>("/api/deploy/gcp/drift", { method: "POST", body });
  }

  async getResourceInfo(body: Record<string, unknown>) {
    return this.request<unknown>("/api/deploy/resource-info", { method: "POST", body });
  }

  async deployExecute(body: Record<string, unknown>) {
    return this.request<unknown>("/api/deploy/execute", { method: "POST", body });
  }

  async deployGcpExecute(body: Record<string, unknown>) {
    return this.request<unknown>("/api/deploy/gcp/execute", { method: "POST", body });
  }

  async deployApplyChanges(body: Record<string, unknown>) {
    return this.request<unknown>("/api/deploy/apply-changes", { method: "POST", body });
  }

  async deployCancel(deploymentId: string, reason?: string) {
    return this.request<unknown>("/api/deploy/cancel", {
      method: "POST",
      body: { deploymentId, reason },
    });
  }

  async canvasSync(body: Record<string, unknown>) {
    return this.request<unknown>("/api/canvas/sync", { method: "POST", body });
  }

  async startAwsConnect(body: Record<string, unknown>) {
    return this.request<unknown>("/api/deploy/connect", { method: "POST", body });
  }

  async startGcpConnect(query: Record<string, string>) {
    return this.request<unknown>("/api/deploy/gcp/oauth/start", { query });
  }

  async startCloudflareConnect(body: Record<string, unknown>) {
    return this.request<unknown>("/api/deploy/cloudflare/connect", { method: "POST", body });
  }

  // --- Templates ------------------------------------------------------------
  async listTemplates(provider?: string) {
    return this.request<unknown>("/api/templates", { query: { provider } });
  }

  async getTemplate(templateId: string) {
    return this.request<unknown>(`/api/templates/${encodeURIComponent(templateId)}`);
  }

  async applyTemplate(templateId: string, body: Record<string, unknown>) {
    return this.request<unknown>(`/api/templates/${encodeURIComponent(templateId)}/apply`, {
      method: "POST",
      body,
    });
  }

  async cloneTemplate(templateId: string, body?: Record<string, unknown>) {
    return this.request<unknown>(`/api/templates/${encodeURIComponent(templateId)}/clone`, {
      method: "POST",
      body: body ?? {},
    });
  }

  async rollbackTemplate(templateId: string, body?: Record<string, unknown>) {
    return this.request<unknown>(`/api/templates/${encodeURIComponent(templateId)}/rollback`, {
      method: "POST",
      body: body ?? {},
    });
  }

  async createTemplateFromImage(body: {
    imageBase64: string;
    title: string;
    mimeType?: string;
    provider?: string;
    slug?: string;
    description?: string;
    category?: string;
    tags?: string[];
    difficulty?: string;
    featured?: boolean;
    status?: "draft" | "published";
    prompt?: string;
    useImageAsPreview?: boolean;
  }) {
    return this.request<{
      template: unknown;
      templateId: string;
      slug?: string;
      status?: string;
      previewImageUrl?: string;
      nodeCount: number;
      serviceNodeCount: number;
      edgeCount: number;
      unmappedComponents: string[];
      warnings: string[];
      analysis?: string;
      explanation?: string;
    }>("/api/templates/from-image", { method: "POST", body });
  }

  // --- Teams ----------------------------------------------------------------
  async listTeams() {
    return this.request<unknown>("/api/teams");
  }

  async getTeam(teamId: string) {
    return this.request<unknown>(teamPath(teamId));
  }

  async listTeamMembers(teamId: string) {
    return this.request<unknown>(teamPath(teamId, "/members"));
  }

  async listTeamInvites(teamId: string) {
    return this.request<unknown>(teamPath(teamId, "/invites"));
  }

  async createTeamInvite(teamId: string, body: Record<string, unknown>) {
    return this.request<unknown>(teamPath(teamId, "/invites"), { method: "POST", body });
  }

  // --- Accounts & connectors ------------------------------------------------
  async listAccounts() {
    return this.request<unknown>("/api/accounts");
  }

  async listConnectors() {
    return this.request<unknown>("/api/connectors");
  }

  async githubRepos(query?: Record<string, string>) {
    return this.request<unknown>("/api/connectors/github/repos", { query });
  }

  async githubLambdaFunctions(query?: Record<string, string>) {
    return this.request<unknown>("/api/connectors/github/lambda-functions", { query });
  }

  async startGithubConnect(query?: Record<string, string>) {
    return this.request<unknown>("/api/connectors/github/start", { query });
  }

  // --- Settings & billing ---------------------------------------------------
  async getMe() {
    return this.request<unknown>("/api/auth/me");
  }

  async listApiTokens() {
    return this.request<unknown>("/api/settings/api-tokens");
  }

  async createApiToken(label?: string) {
    return this.request<unknown>("/api/settings/api-tokens", {
      method: "POST",
      body: { label },
    });
  }

  async revokeApiToken(tokenId: string) {
    return this.request<unknown>(`/api/settings/api-tokens/${encodeURIComponent(tokenId)}`, {
      method: "DELETE",
    });
  }

  async getSubscription() {
    return this.request<unknown>("/api/subscription");
  }

  async getUsage() {
    return this.request<unknown>("/api/usage");
  }

  async openBillingPortal() {
    return this.request<unknown>("/api/stripe/portal", { method: "POST", body: {} });
  }

  async listNotifications() {
    return this.request<unknown>("/api/notifications");
  }

  async getTheme(): Promise<{ theme: "light" | "dark" | null }> {
    return this.request<{ theme: "light" | "dark" | null }>("/api/settings/theme");
  }

  async setTheme(theme: "light" | "dark"): Promise<{ theme: "light" | "dark"; updated: boolean }> {
    return this.request<{ theme: "light" | "dark"; updated: boolean }>("/api/settings/theme", {
      method: "PUT",
      body: { theme },
    });
  }

  // --- Export ---------------------------------------------------------------
  async exportTerraformServer(graph: ArchitectureGraph) {
    return this.request<unknown>("/api/export/terraform", { method: "POST", body: { graph } });
  }

  async exportGifShare(body: Record<string, unknown>) {
    return this.request<unknown>("/api/export/gif/share", { method: "POST", body });
  }
}
