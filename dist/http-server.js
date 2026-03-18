"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const express_js_1 = require("@modelcontextprotocol/sdk/server/express.js");
const mcp_js_1 = require("@modelcontextprotocol/sdk/server/mcp.js");
const streamableHttp_js_1 = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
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
    const server = new mcp_js_1.McpServer({ name: "cloud-labs", version: "0.1.0" });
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
// Streamable HTTP endpoint
app.post("/mcp", async (req, res) => {
    const server = buildServer();
    const transport = new streamableHttp_js_1.StreamableHTTPServerTransport({
        sessionIdGenerator: undefined, // stateless: easiest for remote "connector" usage
        enableJsonResponse: true, // no SSE required for our tools
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
});
// Optional health check
app.get("/healthz", (_req, res) => res.status(200).send("ok"));
app.listen(port, host, () => {
    // eslint-disable-next-line no-console
    console.log(`MCP HTTP server listening on http://${host}:${port}/mcp`);
});
