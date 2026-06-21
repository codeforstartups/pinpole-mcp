export class PinpoleApiError extends Error {
    status;
    body;
    constructor(message, status, body) {
        super(message);
        this.name = "PinpoleApiError";
        this.status = status;
        this.body = body;
    }
}
export class PinpoleClient {
    baseUrl;
    token;
    devUserId;
    constructor(config) {
        this.baseUrl = config.baseUrl.replace(/\/+$/, "");
        this.token = config.token;
        this.devUserId = config.devUserId;
    }
    static fromEnv() {
        const baseUrl = process.env.PINPOLE_BASE_URL?.trim() || "https://app.pinpole.cloud";
        return new PinpoleClient({
            baseUrl,
            token: process.env.PINPOLE_API_TOKEN?.trim() || undefined,
            devUserId: process.env.PINPOLE_DEV_USER_ID?.trim() || undefined,
        });
    }
    /** True when no credential is configured (tools needing auth should warn). */
    get hasCredentials() {
        return Boolean(this.token || this.devUserId);
    }
    headers() {
        const h = { "Content-Type": "application/json" };
        if (this.token)
            h["Authorization"] = `Bearer ${this.token}`;
        if (this.devUserId)
            h["x-pinpole-dev-userid"] = this.devUserId;
        return h;
    }
    async request(path, init = {}) {
        const url = `${this.baseUrl}${path}`;
        let res;
        try {
            res = await fetch(url, {
                method: init.method ?? "GET",
                headers: this.headers(),
                body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
            });
        }
        catch (e) {
            throw new PinpoleApiError(`Network error calling ${url}: ${e instanceof Error ? e.message : String(e)}. ` +
                `Check PINPOLE_BASE_URL is reachable.`, 0, null);
        }
        const text = await res.text();
        let json = null;
        try {
            json = text ? JSON.parse(text) : null;
        }
        catch {
            json = text;
        }
        if (!res.ok) {
            if (res.status === 401) {
                throw new PinpoleApiError(`Unauthorized (401) from ${path}. Set PINPOLE_API_TOKEN to a token created in ` +
                    `Pinpole → Settings → Developer, or set PINPOLE_DEV_USER_ID against a local ` +
                    `dev server started with ALLOW_DEV_USER_HEADER=1.`, 401, json);
            }
            const detail = json && typeof json === "object" && "error" in json
                ? String(json.error)
                : res.statusText;
            throw new PinpoleApiError(`${path} failed (${res.status}): ${detail}`, res.status, json);
        }
        return json;
    }
    // --- Architecture generation ------------------------------------------------
    async aiArchitect(prompt, existingNodes) {
        return this.request("/api/ai-architect", {
            method: "POST",
            body: { prompt, existingNodes },
        });
    }
    // --- Simulation / cost ------------------------------------------------------
    async simulate(graph, trafficConfig) {
        return this.request("/api/simulate", {
            method: "POST",
            body: { graph, trafficConfig },
        });
    }
    // --- Projects ---------------------------------------------------------------
    async listProjects() {
        return this.request("/api/projects");
    }
    async createProject(title, description) {
        return this.request("/api/projects", {
            method: "POST",
            body: { title, description },
        });
    }
    // --- Workspaces -------------------------------------------------------------
    async listWorkspaces(projectId) {
        return this.request(`/api/projects/${encodeURIComponent(projectId)}/workspaces`);
    }
    async createWorkspace(projectId, title, cloudProviders = ["aws"]) {
        return this.request(`/api/projects/${encodeURIComponent(projectId)}/workspaces`, {
            method: "POST",
            body: { title, cloudProviders },
        });
    }
    async getWorkspace(projectId, workspaceId) {
        return this.request(`/api/projects/${encodeURIComponent(projectId)}/workspaces/${encodeURIComponent(workspaceId)}`);
    }
    async patchArchitecture(projectId, workspaceId, architecture) {
        return this.request(`/api/projects/${encodeURIComponent(projectId)}/workspaces/${encodeURIComponent(workspaceId)}`, { method: "PATCH", body: { architecture } });
    }
    /** Public canvas deep link the user can open to see the drawn architecture. */
    canvasUrl(projectId, workspaceId) {
        const params = new URLSearchParams({ project: projectId, workspace: workspaceId });
        return `${this.baseUrl}/canvas?${params.toString()}`;
    }
}
