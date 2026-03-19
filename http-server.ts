import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import express from "express";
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
  const server = new McpServer(
    { name: "cloud-labs", version: "0.1.0" },
    { capabilities: { tools: {} } }
  );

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

// Parse both JSON and x-www-form-urlencoded bodies (Claude connector uses form encoding for /token)
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false, limit: "2mb" }));

// --- Minimal OAuth2 (for Claude "Custom connector") --------------------------
// Claude's remote connector probes:
// - /.well-known/oauth-protected-resource
// - /.well-known/oauth-authorization-server
// - POST /register (dynamic client registration)
// Then it performs an auth code flow (PKCE). We implement a minimal in-memory
// auth server that auto-approves.

type Client = { client_id: string; redirect_uris: string[] };
const clientsById = new Map<string, Client>();
const codes = new Map<string, { clientId: string; redirectUri: string; scope?: string }>();
const tokens = new Set<string>();

function issuerFrom(req: Request) {
  const proto = (req.headers["x-forwarded-proto"] as string | undefined) ?? req.protocol;
  const hostHeader = (req.headers["x-forwarded-host"] as string | undefined) ?? req.get("host") ?? `127.0.0.1:${port}`;
  return `${proto}://${hostHeader}`;
}

function requireBearer(req: Request) {
  const h = req.get("authorization") ?? "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  return m[1];
}

app.get("/", (_req: Request, res: Response) => {
  res.status(200).type("text/plain").send("cloud-labs MCP server\n\nPOST /mcp\nGET /healthz\n");
});

app.get("/.well-known/oauth-protected-resource", (req: Request, res: Response) => {
  const issuer = issuerFrom(req);
  res.json({
    resource: `${issuer}/mcp`,
    authorization_servers: [issuer],
  });
});

app.get("/.well-known/oauth-authorization-server", (req: Request, res: Response) => {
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

app.post("/register", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const redirectUris = Array.isArray(body.redirect_uris)
    ? (body.redirect_uris.filter((u) => typeof u === "string") as string[])
    : [];
  const client_id = randomUUID();
  const client: Client = { client_id, redirect_uris: redirectUris };
  clientsById.set(client_id, client);
  res.json({
    client_id,
    token_endpoint_auth_method: "none",
    redirect_uris: redirectUris,
  });
});

app.get("/authorize", (req: Request, res: Response) => {
  const q = req.query as Record<string, unknown>;
  const client_id = String(q.client_id ?? "");
  const redirect_uri = String(q.redirect_uri ?? "");
  const state = typeof q.state === "string" ? q.state : undefined;
  const scope = typeof q.scope === "string" ? q.scope : undefined;

  const client = clientsById.get(client_id);
  if (!client) return res.status(400).send("unknown client_id");
  if (!client.redirect_uris.includes(redirect_uri))
    return res.status(400).send("invalid redirect_uri");

  const code = randomUUID();
  codes.set(code, { clientId: client_id, redirectUri: redirect_uri, scope });

  const u = new URL(redirect_uri);
  u.searchParams.set("code", code);
  if (state) u.searchParams.set("state", state);
  return res.redirect(302, u.toString());
});

app.post("/token", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const grant_type = String(body.grant_type ?? "");
  const code = String(body.code ?? "");
  const client_id = String(body.client_id ?? "");
  const redirect_uri = String(body.redirect_uri ?? "");

  if (grant_type && grant_type !== "authorization_code") {
    return res.status(400).json({ error: "unsupported_grant_type" });
  }

  const entry = codes.get(code);
  if (!entry) return res.status(400).json({ error: "invalid_grant", error_description: "unknown code" });
  if (entry.clientId !== client_id)
    return res.status(400).json({ error: "invalid_client" });
  if (entry.redirectUri !== redirect_uri)
    return res.status(400).json({ error: "invalid_grant", error_description: "redirect_uri mismatch" });

  codes.delete(code);
  const access_token = randomUUID();
  tokens.add(access_token);

  res.json({
    access_token,
    token_type: "Bearer",
    expires_in: 3600,
    scope: entry.scope ?? "",
  });
});

// Streamable HTTP endpoint
app.post("/mcp", async (req: Request, res: Response) => {
  const token = requireBearer(req);
  if (!token || !tokens.has(token)) {
    return res.status(401).json({ error: "unauthorized" });
  }
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: easiest for remote "connector" usage
    enableJsonResponse: true, // no SSE required for our tools
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// Some clients accidentally POST to the base URL. Make it behave like /mcp.
app.post("/", async (req: Request, res: Response) => {
  res.redirect(307, "/mcp");
});

// Optional health check
app.get("/healthz", (_req: Request, res: Response) => res.status(200).send("ok"));

app.listen(port, host, () => {
  // eslint-disable-next-line no-console
  console.log(`MCP HTTP server listening on http://${host}:${port}/mcp`);
});

