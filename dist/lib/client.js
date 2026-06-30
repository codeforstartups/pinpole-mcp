import { projectPath, projectsBase, teamPath, workspacePath, workspacesPath, } from "./client/paths.js";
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
        let url = `${this.baseUrl}${path}`;
        if (init.query) {
            const qs = new URLSearchParams();
            for (const [k, v] of Object.entries(init.query)) {
                if (v !== undefined && v !== "")
                    qs.set(k, String(v));
            }
            const q = qs.toString();
            if (q)
                url += `?${q}`;
        }
        let res;
        try {
            res = await fetch(url, {
                method: init.method ?? "GET",
                headers: this.headers(),
                body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
            });
        }
        catch (e) {
            throw new PinpoleApiError(`Network error calling ${url}: ${e instanceof Error ? e.message : String(e)}`, 0, null);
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
                throw new PinpoleApiError(`Unauthorized (401) from ${path}. Set PINPOLE_API_TOKEN or PINPOLE_DEV_USER_ID.`, 401, json);
            }
            const detail = json && typeof json === "object" && "error" in json
                ? String(json.error)
                : res.statusText;
            throw new PinpoleApiError(`${path} failed (${res.status}): ${detail}`, res.status, json);
        }
        return json;
    }
    canvasUrl(projectId, workspaceId, teamId) {
        const params = new URLSearchParams({ project: projectId, workspace: workspaceId });
        if (teamId)
            params.set("team", teamId);
        return `${this.baseUrl}/canvas?${params.toString()}`;
    }
    /**
     * Mint a short-lived, read-only embed URL for rendering the canvas in chat
     * (MCP App iframe) without loading the full Pinpole app or browser login.
     * Requires PINPOLE_API_TOKEN (or dev header).
     */
    async createEmbedLink(projectId, workspaceId, teamId, ttlSeconds, mode = "readonly") {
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
    async aiArchitect(prompt, existingNodes, teamId) {
        return this.request("/api/ai-architect", { method: "POST", body: { prompt, existingNodes, teamId } });
    }
    async aiArchitectChat(body) {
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
        const nodes = [];
        const edges = [];
        let explanation = "";
        for (const line of text.split("\n")) {
            if (!line.startsWith("data: "))
                continue;
            try {
                const ev = JSON.parse(line.slice(6));
                if (ev.type === "architecture_node" && ev.data)
                    nodes.push(ev.data);
                if (ev.type === "architecture_edge" && ev.data)
                    edges.push(ev.data);
                if (ev.type === "architecture_explanation" && typeof ev.data === "string")
                    explanation = ev.data;
            }
            catch {
                // skip
            }
        }
        return { nodes, edges, explanation, raw: text };
    }
    async aiArchitectVision(body) {
        return this.request("/api/ai-architect/vision", { method: "POST", body });
    }
    async recommendConnection(source, target) {
        return this.request("/api/recommend-connection", {
            method: "POST",
            body: { source, target },
        });
    }
    // --- Simulation -----------------------------------------------------------
    async simulate(graph, trafficConfig) {
        return this.request("/api/simulate", {
            method: "POST",
            body: { graph, trafficConfig },
        });
    }
    async simulationRecommendations(body) {
        return this.request("/api/simulation/recommendations", { method: "POST", body });
    }
    async runSimulation(runId, teamId) {
        return this.request("/api/simulation/run", {
            method: "POST",
            body: { runId, teamId },
        });
    }
    async getSimulation(id) {
        return this.request(`/api/simulation/${encodeURIComponent(id)}`);
    }
    async listSimulations(projectId, workspaceId) {
        return this.request("/api/simulation/executions", {
            query: { projectId, workspaceId },
        });
    }
    // --- Projects -------------------------------------------------------------
    async listProjects(teamId) {
        return this.request(projectsBase(teamId));
    }
    async getProject(projectId, teamId) {
        return this.request(projectPath(projectId, teamId));
    }
    async createProject(title, description, teamId) {
        return this.request(projectsBase(teamId), {
            method: "POST",
            body: { title, description },
        });
    }
    async updateProject(projectId, body, teamId) {
        return this.request(projectPath(projectId, teamId), { method: "PATCH", body });
    }
    async deleteProject(projectId, teamId) {
        return this.request(projectPath(projectId, teamId), { method: "DELETE" });
    }
    // --- Workspaces -----------------------------------------------------------
    async listWorkspaces(projectId, teamId) {
        return this.request(workspacesPath(projectId, teamId));
    }
    async getWorkspace(projectId, workspaceId, teamId) {
        return this.request(workspacePath(projectId, workspaceId, teamId));
    }
    async createWorkspace(projectId, title, cloudProviders = ["aws"], teamId) {
        return this.request(workspacesPath(projectId, teamId), { method: "POST", body: { title, cloudProviders } });
    }
    async updateWorkspace(projectId, workspaceId, body, teamId) {
        return this.request(workspacePath(projectId, workspaceId, teamId), {
            method: "PATCH",
            body,
        });
    }
    async patchArchitecture(projectId, workspaceId, architecture, teamId) {
        return this.updateWorkspace(projectId, workspaceId, { architecture }, teamId);
    }
    async deleteWorkspace(projectId, workspaceId, teamId) {
        return this.request(workspacePath(projectId, workspaceId, teamId), {
            method: "DELETE",
        });
    }
    // --- Deploy ---------------------------------------------------------------
    async listDeployments(query) {
        return this.request("/api/deploy/deployments", { query });
    }
    async getDeployStatus(deploymentId) {
        return this.request("/api/deploy/status", { query: { deploymentId } });
    }
    async getDeployLatest(query) {
        return this.request("/api/deploy/latest", { query });
    }
    async getDrift(body) {
        return this.request("/api/deploy/drift", { method: "POST", body });
    }
    async getGcpDrift(body) {
        return this.request("/api/deploy/gcp/drift", { method: "POST", body });
    }
    async getResourceInfo(body) {
        return this.request("/api/deploy/resource-info", { method: "POST", body });
    }
    async deployExecute(body) {
        return this.request("/api/deploy/execute", { method: "POST", body });
    }
    async deployGcpExecute(body) {
        return this.request("/api/deploy/gcp/execute", { method: "POST", body });
    }
    async deployApplyChanges(body) {
        return this.request("/api/deploy/apply-changes", { method: "POST", body });
    }
    async deployCancel(deploymentId, reason) {
        return this.request("/api/deploy/cancel", {
            method: "POST",
            body: { deploymentId, reason },
        });
    }
    async canvasSync(body) {
        return this.request("/api/canvas/sync", { method: "POST", body });
    }
    async startAwsConnect(body) {
        return this.request("/api/deploy/connect", { method: "POST", body });
    }
    async startGcpConnect(query) {
        return this.request("/api/deploy/gcp/oauth/start", { query });
    }
    async startCloudflareConnect(body) {
        return this.request("/api/deploy/cloudflare/connect", { method: "POST", body });
    }
    // --- Templates ------------------------------------------------------------
    async listTemplates(provider) {
        return this.request("/api/templates", { query: { provider } });
    }
    async getTemplate(templateId) {
        return this.request(`/api/templates/${encodeURIComponent(templateId)}`);
    }
    async applyTemplate(templateId, body) {
        return this.request(`/api/templates/${encodeURIComponent(templateId)}/apply`, {
            method: "POST",
            body,
        });
    }
    async cloneTemplate(templateId, body) {
        return this.request(`/api/templates/${encodeURIComponent(templateId)}/clone`, {
            method: "POST",
            body: body ?? {},
        });
    }
    async rollbackTemplate(templateId, body) {
        return this.request(`/api/templates/${encodeURIComponent(templateId)}/rollback`, {
            method: "POST",
            body: body ?? {},
        });
    }
    async createTemplateFromImage(body) {
        return this.request("/api/templates/from-image", { method: "POST", body });
    }
    // --- Teams ----------------------------------------------------------------
    async listTeams() {
        return this.request("/api/teams");
    }
    async getTeam(teamId) {
        return this.request(teamPath(teamId));
    }
    async listTeamMembers(teamId) {
        return this.request(teamPath(teamId, "/members"));
    }
    async listTeamInvites(teamId) {
        return this.request(teamPath(teamId, "/invites"));
    }
    async createTeamInvite(teamId, body) {
        return this.request(teamPath(teamId, "/invites"), { method: "POST", body });
    }
    // --- Accounts & connectors ------------------------------------------------
    async listAccounts() {
        return this.request("/api/accounts");
    }
    async listConnectors() {
        return this.request("/api/connectors");
    }
    async githubRepos(query) {
        return this.request("/api/connectors/github/repos", { query });
    }
    async githubLambdaFunctions(query) {
        return this.request("/api/connectors/github/lambda-functions", { query });
    }
    async startGithubConnect(query) {
        return this.request("/api/connectors/github/start", { query });
    }
    // --- Settings & billing ---------------------------------------------------
    async getMe() {
        return this.request("/api/auth/me");
    }
    async listApiTokens() {
        return this.request("/api/settings/api-tokens");
    }
    async createApiToken(label) {
        return this.request("/api/settings/api-tokens", {
            method: "POST",
            body: { label },
        });
    }
    async revokeApiToken(tokenId) {
        return this.request(`/api/settings/api-tokens/${encodeURIComponent(tokenId)}`, {
            method: "DELETE",
        });
    }
    async getSubscription() {
        return this.request("/api/subscription");
    }
    async getUsage() {
        return this.request("/api/usage");
    }
    async openBillingPortal() {
        return this.request("/api/stripe/portal", { method: "POST", body: {} });
    }
    async listNotifications() {
        return this.request("/api/notifications");
    }
    async getTheme() {
        return this.request("/api/settings/theme");
    }
    async setTheme(theme) {
        return this.request("/api/settings/theme", {
            method: "PUT",
            body: { theme },
        });
    }
    // --- Export ---------------------------------------------------------------
    async exportTerraformServer(graph) {
        return this.request("/api/export/terraform", { method: "POST", body: { graph } });
    }
    async exportGifShare(body) {
        return this.request("/api/export/gif/share", { method: "POST", body });
    }
}
