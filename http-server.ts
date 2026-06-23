import type { Express } from "express";
import type { Server } from "node:http";

import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import express from "express";

import { introspectToken } from "./lib/auth.js";
import { PinpoleClient } from "./lib/client.js";
import { createPinpoleMcpServer } from "./lib/mcp-server.js";

export type CreateMcpAppOptions = {
  baseUrl?: string;
  host?: string;
  allowedHosts?: string[];
};

function parseBearer(req: Request): string | null {
  const h = req.get("authorization") ?? "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m?.[1]?.trim() || null;
}

function pinpoleBaseUrl(): string {
  return process.env.PINPOLE_BASE_URL?.trim() || "https://app.pinpole.cloud";
}

function buildMcpServer(client: PinpoleClient) {
  return createPinpoleMcpServer(client);
}

async function authenticateRequest(req: Request): Promise<PinpoleClient | null> {
  const baseUrl = pinpoleBaseUrl();
  const bearer = parseBearer(req);
  const devUserId = process.env.PINPOLE_DEV_USER_ID?.trim();

  // Local dev: env token matches Bearer (skip introspection when app is offline).
  const envToken = process.env.PINPOLE_API_TOKEN?.trim();
  if (bearer && envToken && bearer === envToken) {
    return new PinpoleClient({ baseUrl, token: envToken, devUserId });
  }

  if (bearer) {
    const intro = await introspectToken(baseUrl, bearer);
    if (intro.active) {
      return new PinpoleClient({ baseUrl, token: bearer, devUserId });
    }
  }

  // Local dev: no Bearer but PINPOLE_DEV_USER_ID set on the HTTP server process.
  if (devUserId) {
    return new PinpoleClient({ baseUrl, devUserId });
  }

  return null;
}

function unauthorized(res: Response) {
  const issuer = pinpoleBaseUrl();
  res.setHeader(
    "WWW-Authenticate",
    `Bearer realm="pinpole-mcp", resource_metadata="${issuer}/.well-known/oauth-protected-resource"`,
  );
  res.status(401).json({ error: "unauthorized" });
}

/**
 * Create an Express app serving POST /mcp with Pinpole backend token introspection.
 * OAuth discovery is served by the Pinpole app (app.pinpole.cloud).
 */
export function createMcpApp(options: CreateMcpAppOptions = {}): Express {
  const host = options.host ?? process.env.MCP_HOST ?? "0.0.0.0";
  const allowedHosts = options.allowedHosts ??
    (process.env.MCP_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const app = createMcpExpressApp({
    host,
    allowedHosts: allowedHosts.length ? allowedHosts : undefined,
  });

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: false, limit: "2mb" }));

  app.get("/", (_req: Request, res: Response) => {
    res
      .status(200)
      .type("text/plain")
      .send("Pinpole MCP server\n\nPOST /mcp\nGET /healthz\n");
  });

  app.get("/healthz", (_req: Request, res: Response) => {
    res.status(200).send("ok");
  });

  app.post("/mcp", async (req: Request, res: Response) => {
    const started = Date.now();
    const client = await authenticateRequest(req);
    if (!client) {
      unauthorized(res);
      return;
    }

    const server = buildMcpServer(client);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ event: "mcp_request", ms: Date.now() - started, ok: true }));
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error(
        JSON.stringify({
          event: "mcp_request",
          ms: Date.now() - started,
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        }),
      );
      if (!res.headersSent) {
        res.status(500).json({ error: "internal_error" });
      }
    }
  });

  return app;
}

export function startMcpHttpServer(): Server {
  const port = Number(process.env.MCP_PORT ?? "3333");
  const host = process.env.MCP_HOST ?? "0.0.0.0";
  const app = createMcpApp({ host });
  const server = app.listen(port, host, () => {
    // eslint-disable-next-line no-console
    console.log(`MCP HTTP server listening on http://${host}:${port}/mcp`);
  });

  const shutdown = (signal: string) => {
    // eslint-disable-next-line no-console
    console.log(`Received ${signal}, shutting down MCP HTTP server`);
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  return server;
}

// Standalone entry when run directly
const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith("http-server.js") || process.argv[1].endsWith("http-server.ts"));

if (isMain) {
  startMcpHttpServer();
}
