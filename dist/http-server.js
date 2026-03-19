"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const express_js_1 = require("@modelcontextprotocol/sdk/server/express.js");
const mcp_js_1 = require("@modelcontextprotocol/sdk/server/mcp.js");
const streamableHttp_js_1 = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const express_1 = __importDefault(require("express"));
const zod_1 = require("zod");
const architecture_js_1 = require("./lib/architecture.js");
const terraform_js_1 = require("./lib/terraform.js");
const REPO_ROOT = process.cwd();
const AWS_SPECS_DIR = node_path_1.default.join(REPO_ROOT, "src", "lib", "service-config", "providers", "aws");
function listAwsSpecFiles() {
    if (!node_fs_1.default.existsSync(AWS_SPECS_DIR))
        return [];
    return node_fs_1.default
        .readdirSync(AWS_SPECS_DIR)
        .filter((f) => f.endsWith(".json"))
        .sort((a, b) => a.localeCompare(b));
}
function readAwsSpecByServiceId(serviceId) {
    const full = node_path_1.default.join(AWS_SPECS_DIR, `${serviceId}.json`);
    if (!node_fs_1.default.existsSync(full))
        return null;
    return JSON.parse(node_fs_1.default.readFileSync(full, "utf8"));
}
function buildServer() {
    const server = new mcp_js_1.McpServer({ name: "cloud-labs", version: "0.1.0" }, { capabilities: { tools: {} } });
    server.registerTool("list_services", {
        title: "List AWS services",
        description: "List AWS service spec JSONs available under src/lib/service-config/providers/aws.",
        inputSchema: zod_1.z.object({}).optional(),
        outputSchema: zod_1.z.object({
            count: zod_1.z.number(),
            services: zod_1.z.array(zod_1.z.object({
                serviceId: zod_1.z.string(),
                serviceName: zod_1.z.string(),
                provider: zod_1.z.string(),
                version: zod_1.z.number(),
                file: zod_1.z.string(),
            })),
        }),
    }, async () => {
        const services = listAwsSpecFiles()
            .map((f) => {
            const spec = JSON.parse(node_fs_1.default.readFileSync(node_path_1.default.join(AWS_SPECS_DIR, f), "utf8"));
            return {
                serviceId: spec.serviceId ?? f.replace(/\.json$/i, ""),
                serviceName: spec.serviceName ?? spec.serviceId ?? f.replace(/\.json$/i, ""),
                provider: spec.provider ?? "aws",
                version: spec.version ?? 1,
                file: `src/lib/service-config/providers/aws/${f}`,
            };
        })
            .sort((a, b) => a.serviceName.localeCompare(b.serviceName));
        const output = { services, count: services.length };
        return {
            content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
            structuredContent: output,
        };
    });
    server.registerTool("get_service_spec", {
        title: "Get service spec",
        description: "Fetch the service-config JSON spec by serviceId (e.g. 'lambda', 'api-gateway').",
        inputSchema: zod_1.z.object({ serviceId: zod_1.z.string().min(1) }),
    }, async ({ serviceId }) => {
        const spec = readAwsSpecByServiceId(serviceId);
        const output = spec ?? { error: "spec_not_found", serviceId };
        return {
            content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        };
    });
    server.registerTool("create_architecture", {
        title: "Create architecture graph",
        description: "Generate an ArchitectureGraph from a natural-language prompt (fan-out, buffering, multi-region, etc.).",
        inputSchema: zod_1.z.object({
            prompt: zod_1.z.string().min(1),
            pattern: zod_1.z
                .enum([
                "fanout",
                "ingest-buffer-process",
                "sync-fastpath-async-backend",
                "multi-region-edge",
            ])
                .optional(),
        }),
    }, async ({ prompt, pattern }) => {
        const graph = (0, architecture_js_1.createArchitectureGraph)({ prompt, pattern });
        return {
            content: [{ type: "text", text: JSON.stringify(graph, null, 2) }],
            structuredContent: graph,
        };
    });
    server.registerTool("export_terraform", {
        title: "Export Terraform",
        description: "Generate Terraform project files from an ArchitectureGraph (CanvasFlow).",
        inputSchema: zod_1.z.object({
            graph: zod_1.z.custom(),
        }),
    }, async ({ graph }) => {
        const out = (0, terraform_js_1.generateTerraformProject)(graph);
        return {
            content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
            structuredContent: out,
        };
    });
    return server;
}
const host = process.env.MCP_HOST ?? "0.0.0.0";
const port = Number(process.env.MCP_PORT ?? "3333");
const allowedHosts = (process.env.MCP_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const app = (0, express_js_1.createMcpExpressApp)({
    host,
    allowedHosts: allowedHosts.length ? allowedHosts : undefined,
});
// Parse both JSON and x-www-form-urlencoded bodies (Claude connector uses form encoding for /token)
app.use(express_1.default.json({ limit: "2mb" }));
app.use(express_1.default.urlencoded({ extended: false, limit: "2mb" }));
const clientsById = new Map();
const codes = new Map();
const tokens = new Set();
function issuerFrom(req) {
    const proto = req.headers["x-forwarded-proto"] ?? req.protocol;
    const hostHeader = req.headers["x-forwarded-host"] ?? req.get("host") ?? `127.0.0.1:${port}`;
    return `${proto}://${hostHeader}`;
}
function requireBearer(req) {
    const h = req.get("authorization") ?? "";
    const m = h.match(/^Bearer\s+(.+)$/i);
    if (!m)
        return null;
    return m[1];
}
app.get("/", (_req, res) => {
    res.status(200).type("text/plain").send("cloud-labs MCP server\n\nPOST /mcp\nGET /healthz\n");
});
app.get("/.well-known/oauth-protected-resource", (req, res) => {
    const issuer = issuerFrom(req);
    res.json({
        resource: `${issuer}/mcp`,
        authorization_servers: [issuer],
    });
});
app.get("/.well-known/oauth-authorization-server", (req, res) => {
    const issuer = issuerFrom(req);
    res.json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        registration_endpoint: `${issuer}/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
    });
});
app.post("/register", (req, res) => {
    const body = (req.body ?? {});
    const redirectUris = Array.isArray(body.redirect_uris)
        ? body.redirect_uris.filter((u) => typeof u === "string")
        : [];
    const client_id = (0, node_crypto_1.randomUUID)();
    const client = { client_id, redirect_uris: redirectUris };
    clientsById.set(client_id, client);
    res.json({
        client_id,
        token_endpoint_auth_method: "none",
        redirect_uris: redirectUris,
    });
});
app.get("/authorize", (req, res) => {
    const q = req.query;
    const client_id = String(q.client_id ?? "");
    const redirect_uri = String(q.redirect_uri ?? "");
    const state = typeof q.state === "string" ? q.state : undefined;
    const scope = typeof q.scope === "string" ? q.scope : undefined;
    const client = clientsById.get(client_id);
    if (!client)
        return res.status(400).send("unknown client_id");
    if (!client.redirect_uris.includes(redirect_uri))
        return res.status(400).send("invalid redirect_uri");
    const code = (0, node_crypto_1.randomUUID)();
    codes.set(code, { clientId: client_id, redirectUri: redirect_uri, scope });
    const u = new URL(redirect_uri);
    u.searchParams.set("code", code);
    if (state)
        u.searchParams.set("state", state);
    return res.redirect(302, u.toString());
});
app.post("/token", (req, res) => {
    const body = (req.body ?? {});
    const grant_type = String(body.grant_type ?? "");
    const code = String(body.code ?? "");
    const client_id = String(body.client_id ?? "");
    const redirect_uri = String(body.redirect_uri ?? "");
    if (grant_type && grant_type !== "authorization_code") {
        return res.status(400).json({ error: "unsupported_grant_type" });
    }
    const entry = codes.get(code);
    if (!entry)
        return res.status(400).json({ error: "invalid_grant", error_description: "unknown code" });
    if (entry.clientId !== client_id)
        return res.status(400).json({ error: "invalid_client" });
    if (entry.redirectUri !== redirect_uri)
        return res.status(400).json({ error: "invalid_grant", error_description: "redirect_uri mismatch" });
    codes.delete(code);
    const access_token = (0, node_crypto_1.randomUUID)();
    tokens.add(access_token);
    res.json({
        access_token,
        token_type: "Bearer",
        expires_in: 3600,
        scope: entry.scope ?? "",
    });
});
// Streamable HTTP endpoint
app.post("/mcp", async (req, res) => {
    const token = requireBearer(req);
    if (!token || !tokens.has(token)) {
        return res.status(401).json({ error: "unauthorized" });
    }
    const server = buildServer();
    const transport = new streamableHttp_js_1.StreamableHTTPServerTransport({
        sessionIdGenerator: undefined, // stateless: easiest for remote "connector" usage
        enableJsonResponse: true, // no SSE required for our tools
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
});
// Some clients accidentally POST to the base URL. Make it behave like /mcp.
app.post("/", async (req, res) => {
    res.redirect(307, "/mcp");
});
// Optional health check
app.get("/healthz", (_req, res) => res.status(200).send("ok"));
app.listen(port, host, () => {
    // eslint-disable-next-line no-console
    console.log(`MCP HTTP server listening on http://${host}:${port}/mcp`);
});
