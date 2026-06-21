import type { ArchitectureGraph } from "./terraform.js";

/**
 * HTTP client for the Pinpole backend (app.pinpole.cloud or a local dev server).
 *
 * Auth precedence mirrors the backend `resolveUserId`:
 *   - PINPOLE_API_TOKEN  → sent as `Authorization: Bearer …` (prod connectors)
 *   - PINPOLE_DEV_USER_ID → sent as `x-pinpole-dev-userid` (local dev only,
 *     requires the server to run with ALLOW_DEV_USER_HEADER=1)
 */

export interface PinpoleClientConfig {
  baseUrl: string;
  token?: string;
  devUserId?: string;
}

/** Flat architecture graph as produced by the AI architect / accepted by tools. */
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
    const baseUrl =
      process.env.PINPOLE_BASE_URL?.trim() || "https://app.pinpole.cloud";
    return new PinpoleClient({
      baseUrl,
      token: process.env.PINPOLE_API_TOKEN?.trim() || undefined,
      devUserId: process.env.PINPOLE_DEV_USER_ID?.trim() || undefined,
    });
  }

  /** True when no credential is configured (tools needing auth should warn). */
  get hasCredentials(): boolean {
    return Boolean(this.token || this.devUserId);
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.token) h["Authorization"] = `Bearer ${this.token}`;
    if (this.devUserId) h["x-pinpole-dev-userid"] = this.devUserId;
    return h;
  }

  private async request<T>(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: init.method ?? "GET",
        headers: this.headers(),
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch (e) {
      throw new PinpoleApiError(
        `Network error calling ${url}: ${e instanceof Error ? e.message : String(e)}. ` +
          `Check PINPOLE_BASE_URL is reachable.`,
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
          `Unauthorized (401) from ${path}. Set PINPOLE_API_TOKEN to a token created in ` +
            `Pinpole → Settings → Developer, or set PINPOLE_DEV_USER_ID against a local ` +
            `dev server started with ALLOW_DEV_USER_HEADER=1.`,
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

  // --- Architecture generation ------------------------------------------------
  async aiArchitect(
    prompt: string,
    existingNodes?: { serviceType: string; label: string }[],
  ): Promise<{ nodes: FlatNode[]; edges: FlatEdge[]; explanation: string }> {
    return this.request("/api/ai-architect", {
      method: "POST",
      body: { prompt, existingNodes },
    });
  }

  // --- Simulation / cost ------------------------------------------------------
  async simulate(
    graph: ArchitectureGraph,
    trafficConfig: TrafficConfig,
  ): Promise<{ simulationId: string; status: string; result: unknown }> {
    return this.request("/api/simulate", {
      method: "POST",
      body: { graph, trafficConfig },
    });
  }

  // --- Projects ---------------------------------------------------------------
  async listProjects(): Promise<{ projects: Array<{ id: string; title: string }> }> {
    return this.request("/api/projects");
  }

  async createProject(
    title: string,
    description?: string,
  ): Promise<{ project: { id: string; title: string } }> {
    return this.request("/api/projects", {
      method: "POST",
      body: { title, description },
    });
  }

  // --- Workspaces -------------------------------------------------------------
  async listWorkspaces(
    projectId: string,
  ): Promise<{ workspaces: Array<{ id: string; title: string }> }> {
    return this.request(`/api/projects/${encodeURIComponent(projectId)}/workspaces`);
  }

  async createWorkspace(
    projectId: string,
    title: string,
    cloudProviders: string[] = ["aws"],
  ): Promise<{ workspace: { id: string; title: string } }> {
    return this.request(`/api/projects/${encodeURIComponent(projectId)}/workspaces`, {
      method: "POST",
      body: { title, cloudProviders },
    });
  }

  async getWorkspace(
    projectId: string,
    workspaceId: string,
  ): Promise<{ workspace: Record<string, unknown> }> {
    return this.request(
      `/api/projects/${encodeURIComponent(projectId)}/workspaces/${encodeURIComponent(workspaceId)}`,
    );
  }

  async patchArchitecture(
    projectId: string,
    workspaceId: string,
    architecture: { nodes: unknown[]; edges: unknown[] },
  ): Promise<{ ok: boolean }> {
    return this.request(
      `/api/projects/${encodeURIComponent(projectId)}/workspaces/${encodeURIComponent(workspaceId)}`,
      { method: "PATCH", body: { architecture } },
    );
  }

  /** Public canvas deep link the user can open to see the drawn architecture. */
  canvasUrl(projectId: string, workspaceId: string): string {
    const params = new URLSearchParams({ project: projectId, workspace: workspaceId });
    return `${this.baseUrl}/canvas?${params.toString()}`;
  }
}
