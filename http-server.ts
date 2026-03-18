import fs from "node:fs";
import path from "node:path";

import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import { z } from "zod";

import { createArchitectureGraph } from "./lib/architecture.js";
import { generateTerraformProject, type ArchitectureGraph } from "./lib/terraform.js";

const REPO_ROOT = process.cwd();
const AWS_SPECS_DIR = path.join(
  REPO_ROOT,
  "src",
  "lib",
  "service-config",
  "providers",
  "aws"
);

function listAwsSpecFiles() {
  if (!fs.existsSync(AWS_SPECS_DIR)) return [];
  return fs
    .readdirSync(AWS_SPECS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b));
}

function readAwsSpecByServiceId(serviceId: string) {
  const full = path.join(AWS_SPECS_DIR, `${serviceId}.json`);
  if (!fs.existsSync(full)) return null;
  return JSON.parse(fs.readFileSync(full, "utf8")) as unknown;
}

function buildServer() {
  const server = new McpServer({ name: "cloud-labs", version: "0.1.0" });

  server.registerTool(
    "list_services",
    {
      title: "List AWS services",
      description:
        "List AWS service spec JSONs available under src/lib/service-config/providers/aws.",
      inputSchema: z.object({}).optional(),
      outputSchema: z.object({
        count: z.number(),
        services: z.array(
          z.object({
            serviceId: z.string(),
            serviceName: z.string(),
            provider: z.string(),
            version: z.number(),
            file: z.string(),
          })
        ),
      }),
    },
    async () => {
      const services = listAwsSpecFiles()
        .map((f) => {
          const spec = JSON.parse(
            fs.readFileSync(path.join(AWS_SPECS_DIR, f), "utf8")
          ) as {
            serviceId?: string;
            serviceName?: string;
            provider?: string;
            version?: number;
          };
          return {
            serviceId: spec.serviceId ?? f.replace(/\.json$/i, ""),
            serviceName:
              spec.serviceName ?? spec.serviceId ?? f.replace(/\.json$/i, ""),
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
    }
  );

  server.registerTool(
    "get_service_spec",
    {
      title: "Get service spec",
      description:
        "Fetch the service-config JSON spec by serviceId (e.g. 'lambda', 'api-gateway').",
      inputSchema: z.object({ serviceId: z.string().min(1) }),
    },
    async ({ serviceId }) => {
      const spec = readAwsSpecByServiceId(serviceId);
      const output =
        spec ?? ({ error: "spec_not_found", serviceId } as const);
      return {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
      };
    }
  );

  server.registerTool(
    "create_architecture",
    {
      title: "Create architecture graph",
      description:
        "Generate an ArchitectureGraph from a natural-language prompt (fan-out, buffering, multi-region, etc.).",
      inputSchema: z.object({
        prompt: z.string().min(1),
        pattern: z
          .enum([
            "fanout",
            "ingest-buffer-process",
            "sync-fastpath-async-backend",
            "multi-region-edge",
          ])
          .optional(),
      }),
    },
    async ({ prompt, pattern }) => {
      const graph = createArchitectureGraph({ prompt, pattern });
      return {
        content: [{ type: "text", text: JSON.stringify(graph, null, 2) }],
        structuredContent: graph as unknown as Record<string, unknown>,
      };
    }
  );

  server.registerTool(
    "export_terraform",
    {
      title: "Export Terraform",
      description:
        "Generate Terraform project files from an ArchitectureGraph (CanvasFlow).",
      inputSchema: z.object({
        graph: z.custom<ArchitectureGraph>(),
      }),
    },
    async ({ graph }) => {
      const out = generateTerraformProject(graph);
      return {
        content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
        structuredContent: out as unknown as Record<string, unknown>,
      };
    }
  );

  return server;
}

const host = process.env.MCP_HOST ?? "0.0.0.0";
const port = Number(process.env.MCP_PORT ?? "3333");
const allowedHosts = (process.env.MCP_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const app = createMcpExpressApp({
  host,
  allowedHosts: allowedHosts.length ? allowedHosts : undefined,
});

// Streamable HTTP endpoint
app.post("/mcp", async (req: Request, res: Response) => {
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: easiest for remote "connector" usage
    enableJsonResponse: true, // no SSE required for our tools
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// Optional health check
app.get("/healthz", (_req: Request, res: Response) => res.status(200).send("ok"));

app.listen(port, host, () => {
  // eslint-disable-next-line no-console
  console.log(`MCP HTTP server listening on http://${host}:${port}/mcp`);
});

