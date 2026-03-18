"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("@modelcontextprotocol/sdk/server/index.js");
const stdio_js_1 = require("@modelcontextprotocol/sdk/server/stdio.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const terraform_js_1 = require("./lib/terraform.js");
function jsonText(data) {
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}
function requireObject(value, name) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`${name} must be an object`);
    }
    return value;
}
function requireString(value, name) {
    if (typeof value !== "string" || !value.trim()) {
        throw new Error(`${name} must be a non-empty string`);
    }
    return value;
}
const server = new index_js_1.Server({ name: "canvasflow-infra", version: "0.1.0" }, { capabilities: { tools: {} } });
const REPO_ROOT = process.cwd();
const AWS_SPECS_DIR = node_path_1.default.join(REPO_ROOT, "src", "lib", "service-config", "providers", "aws");
server.setRequestHandler(types_js_1.ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: "export_terraform",
                description: "Generate Terraform project files from a CanvasFlow architecture graph.",
                inputSchema: {
                    type: "object",
                    properties: {
                        graph: {
                            type: "object",
                            description: "ArchitectureGraph { nodes: [{id, serviceType, label, config, position}], edges: [{id, source, target, label?}] }",
                        },
                    },
                    required: ["graph"],
                },
            },
            {
                name: "list_services",
                description: "List AWS service specs available in src/lib/service-config/providers/aws.",
                inputSchema: { type: "object", properties: {} },
            },
            {
                name: "get_service_spec",
                description: "Fetch the service-config JSON spec for a given serviceId (if available).",
                inputSchema: {
                    type: "object",
                    properties: {
                        serviceId: { type: "string" },
                    },
                    required: ["serviceId"],
                },
            },
        ],
    };
});
server.setRequestHandler(types_js_1.CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    if (name === "export_terraform") {
        const a = requireObject(args, "arguments");
        const graphObj = requireObject(a.graph, "graph");
        const graph = graphObj;
        const out = (0, terraform_js_1.generateTerraformProject)(graph);
        return jsonText(out);
    }
    if (name === "list_services") {
        const files = node_fs_1.default
            .readdirSync(AWS_SPECS_DIR)
            .filter((f) => f.endsWith(".json"))
            .sort((a, b) => a.localeCompare(b));
        const services = files
            .map((f) => {
            const full = node_path_1.default.join(AWS_SPECS_DIR, f);
            const raw = node_fs_1.default.readFileSync(full, "utf8");
            const spec = JSON.parse(raw);
            return {
                serviceId: spec.serviceId ?? f.replace(/\.json$/i, ""),
                serviceName: spec.serviceName ?? spec.serviceId ?? f.replace(/\.json$/i, ""),
                provider: spec.provider ?? "aws",
                version: spec.version ?? 1,
                file: `src/lib/service-config/providers/aws/${f}`,
            };
        })
            .sort((a, b) => a.serviceName.localeCompare(b.serviceName));
        return jsonText({ services, count: services.length });
    }
    if (name === "get_service_spec") {
        const a = requireObject(args, "arguments");
        const serviceId = requireString(a.serviceId, "serviceId");
        const filename = `${serviceId}.json`;
        const full = node_path_1.default.join(AWS_SPECS_DIR, filename);
        if (!node_fs_1.default.existsSync(full))
            return jsonText({ error: "spec_not_found", serviceId });
        const raw = node_fs_1.default.readFileSync(full, "utf8");
        return jsonText(JSON.parse(raw));
    }
    throw new Error(`Unknown tool: ${name}`);
});
async function main() {
    const transport = new stdio_js_1.StdioServerTransport();
    await server.connect(transport);
}
main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
});
