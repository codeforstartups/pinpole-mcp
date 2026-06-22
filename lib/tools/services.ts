import fs from "node:fs";
import path from "node:path";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import bundledAws from "../data/aws-services.json" with { type: "json" };
import type { PinpoleClient } from "../client.js";
import { resolveClient, type ClientFactory } from "../tool-helpers.js";
import { cloudProviderSchema } from "../schemas/common.js";
import { errText, text, textAnd } from "../schemas/responses.js";

const PROVIDER_DIRS: Record<string, string> = {
  aws: path.join(process.cwd(), "src", "lib", "service-config", "providers", "aws"),
  azure: path.join(process.cwd(), "src", "lib", "service-config", "providers", "azure"),
  gcp: path.join(process.cwd(), "src", "lib", "service-config", "providers", "gpc"),
  cloudflare: path.join(process.cwd(), "src", "lib", "service-config", "providers", "cloudflare"),
};

function listFromDir(dir: string, provider: string) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const spec = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as {
        serviceId?: string;
        serviceName?: string;
        provider?: string;
      };
      return {
        serviceId: spec.serviceId ?? f.replace(/\.json$/i, ""),
        serviceName: spec.serviceName ?? spec.serviceId ?? f.replace(/\.json$/i, ""),
        provider: spec.provider ?? provider,
      };
    })
    .sort((a, b) => a.serviceName.localeCompare(b.serviceName));
}

export function registerServiceTools(
  server: McpServer,
  clientOrFactory: PinpoleClient | ClientFactory,
): void {
  void clientOrFactory;

  server.registerTool(
    "pinpole_list_services",
    {
      title: "List cloud service specs",
      annotations: { readOnlyHint: true },
      inputSchema: { provider: cloudProviderSchema.optional() },
    },
    async ({ provider }) => {
      try {
        const p = provider ?? "aws";
        if (p === "aws" && bundledAws.services?.length) {
          return textAnd(
            { services: bundledAws.services, count: bundledAws.services.length, provider: p },
            { services: bundledAws.services, count: bundledAws.services.length },
          );
        }
        const dir = PROVIDER_DIRS[p];
        const services = listFromDir(dir, p);
        return textAnd({ services, count: services.length, provider: p }, { services, count: services.length });
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_get_service_spec",
    {
      title: "Get service spec JSON",
      annotations: { readOnlyHint: true },
      inputSchema: {
        serviceId: z.string(),
        provider: cloudProviderSchema.optional(),
      },
    },
    async ({ serviceId, provider }) => {
      try {
        const p = provider ?? "aws";
        const dir = PROVIDER_DIRS[p];
        const file = path.join(dir, `${serviceId}.json`);
        if (!fs.existsSync(file)) {
          return text({ error: "spec_not_found", serviceId, provider: p });
        }
        const spec = JSON.parse(fs.readFileSync(file, "utf8"));
        return textAnd({ spec }, { spec });
      } catch (e) {
        return errText(e);
      }
    },
  );
}
