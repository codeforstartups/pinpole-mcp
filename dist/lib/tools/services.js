import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import bundledAws from "../data/aws-services.json" with { type: "json" };
import { cloudProviderSchema } from "../schemas/common.js";
import { errText, text, textAnd } from "../schemas/responses.js";
const PROVIDER_DIRS = {
    aws: path.join(process.cwd(), "src", "lib", "service-config", "providers", "aws"),
    azure: path.join(process.cwd(), "src", "lib", "service-config", "providers", "azure"),
    gcp: path.join(process.cwd(), "src", "lib", "service-config", "providers", "gpc"),
    cloudflare: path.join(process.cwd(), "src", "lib", "service-config", "providers", "cloudflare"),
};
function listFromDir(dir, provider) {
    if (!fs.existsSync(dir))
        return [];
    return fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => {
        const spec = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        return {
            serviceId: spec.serviceId ?? f.replace(/\.json$/i, ""),
            serviceName: spec.serviceName ?? spec.serviceId ?? f.replace(/\.json$/i, ""),
            provider: spec.provider ?? provider,
        };
    })
        .sort((a, b) => a.serviceName.localeCompare(b.serviceName));
}
export function registerServiceTools(server, clientOrFactory) {
    void clientOrFactory;
    server.registerTool("pinpole_list_services", {
        title: "List cloud service specs",
        annotations: { readOnlyHint: true },
        inputSchema: { provider: cloudProviderSchema.optional() },
    }, async ({ provider }) => {
        try {
            const p = provider ?? "aws";
            if (p === "aws" && bundledAws.services?.length) {
                return textAnd({ services: bundledAws.services, count: bundledAws.services.length, provider: p }, { services: bundledAws.services, count: bundledAws.services.length });
            }
            const dir = PROVIDER_DIRS[p];
            const services = listFromDir(dir, p);
            return textAnd({ services, count: services.length, provider: p }, { services, count: services.length });
        }
        catch (e) {
            return errText(e);
        }
    });
    server.registerTool("pinpole_get_service_spec", {
        title: "Get service spec JSON",
        annotations: { readOnlyHint: true },
        inputSchema: {
            serviceId: z.string(),
            provider: cloudProviderSchema.optional(),
        },
    }, async ({ serviceId, provider }) => {
        try {
            const p = provider ?? "aws";
            const dir = PROVIDER_DIRS[p];
            const file = path.join(dir, `${serviceId}.json`);
            if (!fs.existsSync(file)) {
                return text({ error: "spec_not_found", serviceId, provider: p });
            }
            const spec = JSON.parse(fs.readFileSync(file, "utf8"));
            return textAnd({ spec }, { spec });
        }
        catch (e) {
            return errText(e);
        }
    });
}
