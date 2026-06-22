import { z } from "zod";
export const teamIdSchema = z
    .string()
    .optional()
    .describe("Team id for team-scoped projects/workspaces");
export const nodeSchema = z.object({
    id: z.string(),
    serviceType: z.string(),
    label: z.string(),
    config: z.record(z.string(), z.unknown()).optional(),
    position: z.object({ x: z.number(), y: z.number() }).optional(),
});
export const edgeSchema = z.object({
    id: z.string().optional(),
    source: z.string(),
    target: z.string(),
    label: z.string().optional(),
});
export const graphSchema = z.object({
    nodes: z.array(nodeSchema),
    edges: z.array(edgeSchema),
});
export const trafficSchema = z.object({
    rps: z.number().positive(),
    durationSeconds: z.number().positive(),
    totalRequests: z.number().positive().optional(),
    pattern: z.enum(["constant", "ramp", "spike", "wave"]).optional(),
});
export const cloudProviderSchema = z.enum(["aws", "azure", "gcp", "cloudflare"]);
