import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import fs from "node:fs";
import path from "node:path";
import { generateTerraformProject, type ArchitectureGraph } from "./lib/terraform.js";

type ToolResponse = {
  content: Array<{ type: "text"; text: string }>;
};

function jsonText(data: unknown): ToolResponse {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function requireObject(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${name} must be an object`);
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${name} must be a non-empty string`);
  }
  return value;
}

const server = new Server(
  { name: "canvasflow-infra", version: "0.1.0" },
  { capabilities: { tools: {} } }
);

const REPO_ROOT = process.cwd();
const AWS_SPECS_DIR = path.join(REPO_ROOT, "src", "lib", "service-config", "providers", "aws");

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "export_terraform",
        description:
          "Generate Terraform project files from a CanvasFlow architecture graph.",
        inputSchema: {
          type: "object",
          properties: {
            graph: {
              type: "object",
              description:
                "ArchitectureGraph { nodes: [{id, serviceType, label, config, position}], edges: [{id, source, target, label?}] }",
            },
          },
          required: ["graph"],
        },
      },
      {
        name: "list_services",
        description:
          "List AWS service specs available in src/lib/service-config/providers/aws.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_service_spec",
        description:
          "Fetch the service-config JSON spec for a given serviceId (if available).",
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

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "export_terraform") {
    const a = requireObject(args, "arguments");
    const graphObj = requireObject(a.graph, "graph");
    const graph = graphObj as unknown as ArchitectureGraph;

    const out = generateTerraformProject(graph);
    return jsonText(out);
  }

  if (name === "list_services") {
    const files = fs
      .readdirSync(AWS_SPECS_DIR)
      .filter((f) => f.endsWith(".json"))
      .sort((a, b) => a.localeCompare(b));

    const services = files
      .map((f) => {
        const full = path.join(AWS_SPECS_DIR, f);
        const raw = fs.readFileSync(full, "utf8");
        const spec = JSON.parse(raw) as { serviceId?: string; serviceName?: string; provider?: string; version?: number };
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
    const full = path.join(AWS_SPECS_DIR, filename);
    if (!fs.existsSync(full)) return jsonText({ error: "spec_not_found", serviceId });
    const raw = fs.readFileSync(full, "utf8");
    return jsonText(JSON.parse(raw));
  }

  throw new Error(`Unknown tool: ${name}`);
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});

