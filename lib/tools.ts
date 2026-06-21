import fs from "node:fs";
import path from "node:path";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { PinpoleClient, PinpoleApiError, type TrafficConfig } from "./client.js";
import { toCanvasArchitecture, toFlatGraph, type FlatGraph } from "./graph.js";
import { generateTerraformProject, type ArchitectureGraph } from "./terraform.js";

const AWS_SPECS_DIR = path.join(
  process.cwd(),
  "src",
  "lib",
  "service-config",
  "providers",
  "aws",
);

// --- shared zod shapes -------------------------------------------------------
const nodeSchema = z.object({
  id: z.string(),
  serviceType: z
    .string()
    .describe("Service id, e.g. 'lambda', 'api-gateway', 'dynamodb', 's3'"),
  label: z.string().describe("Human-readable node label"),
  config: z.record(z.string(), z.unknown()).optional(),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
});
const edgeSchema = z.object({
  id: z.string().optional(),
  source: z.string().describe("Source node id"),
  target: z.string().describe("Target node id"),
  label: z.string().optional(),
});
const graphSchema = z.object({
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
});
const trafficSchema = z.object({
  rps: z.number().positive().describe("Requests per second at the entry point"),
  durationSeconds: z.number().positive().describe("Simulated duration in seconds"),
  totalRequests: z
    .number()
    .positive()
    .optional()
    .describe("Total requests; defaults to rps × durationSeconds"),
  pattern: z
    .enum(["constant", "ramp", "spike", "wave"])
    .optional()
    .describe("Traffic shape (default 'constant')"),
});

function text(data: unknown) {
  return {
    content: [{ type: "text" as const, text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }],
  };
}
function textAnd(data: unknown, structured: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: structured,
  };
}
function errText(e: unknown) {
  const msg =
    e instanceof PinpoleApiError
      ? e.message
      : e instanceof Error
        ? e.message
        : String(e);
  return { content: [{ type: "text" as const, text: `Error: ${msg}` }], isError: true };
}

function buildTraffic(t: z.infer<typeof trafficSchema>): TrafficConfig {
  return {
    rps: t.rps,
    durationSeconds: t.durationSeconds,
    totalRequests: t.totalRequests ?? Math.round(t.rps * t.durationSeconds),
    pattern: t.pattern ?? "constant",
  };
}

/** Resolve (or lazily create) a project + workspace to draw into. */
async function resolveTarget(
  client: PinpoleClient,
  opts: { projectId?: string; workspaceId?: string; title?: string },
): Promise<{ projectId: string; workspaceId: string }> {
  const title = opts.title?.trim() || "MCP Architecture";

  let projectId = opts.projectId;
  if (!projectId) {
    const { project } = await client.createProject(title);
    projectId = project.id;
  }

  let workspaceId = opts.workspaceId;
  if (!workspaceId) {
    const { workspace } = await client.createWorkspace(projectId, title);
    workspaceId = workspace.id;
  }

  return { projectId, workspaceId };
}

/**
 * Register every Pinpole tool on an McpServer instance. Shared by the stdio
 * and HTTP transports so the tool surface stays identical.
 */
export function registerPinpoleTools(server: McpServer, client: PinpoleClient): void {
  // 1) Flagship: design from a prompt AND draw it on the user's canvas ---------
  server.registerTool(
    "pinpole_build_architecture",
    {
      title: "Build architecture (design + draw on canvas)",
      description:
        "Turn a natural-language system description into a validated cloud architecture and " +
        "draw it on the user's Pinpole canvas. Returns a canvas URL the user can open to see " +
        "and edit the live ReactFlow diagram (a draw.io replacement). Optionally runs a cost " +
        "simulation. Use this when the user wants to design or visualize a system/architecture.",
      inputSchema: {
        prompt: z.string().min(1).describe("What to build, e.g. 'a serverless image upload pipeline with thumbnailing'"),
        title: z.string().optional().describe("Title for the new project/workspace"),
        projectId: z.string().optional().describe("Draw into an existing project instead of creating one"),
        workspaceId: z.string().optional().describe("Draw into an existing workspace instead of creating one"),
        simulate: trafficSchema.optional().describe("If provided, also run a cost simulation"),
      },
    },
    async ({ prompt, title, projectId, workspaceId, simulate }) => {
      try {
        const arch = await client.aiArchitect(prompt);
        const graph: FlatGraph = { nodes: arch.nodes, edges: arch.edges };
        const target = await resolveTarget(client, { projectId, workspaceId, title: title ?? prompt.slice(0, 60) });
        const canvasArch = toCanvasArchitecture(graph);
        await client.patchArchitecture(target.projectId, target.workspaceId, canvasArch);

        let cost: unknown = undefined;
        if (simulate) {
          const sim = await client.simulate(toFlatGraph(graph), buildTraffic(simulate));
          cost = sim.result;
        }

        const canvasUrl = client.canvasUrl(target.projectId, target.workspaceId);
        const out = {
          canvasUrl,
          projectId: target.projectId,
          workspaceId: target.workspaceId,
          nodeCount: canvasArch.nodes.length,
          edgeCount: canvasArch.edges.length,
          explanation: arch.explanation,
          ...(cost ? { simulation: cost } : {}),
        };
        return textAnd(
          { ...out, message: `Drew ${canvasArch.nodes.length} nodes on the canvas. Open: ${canvasUrl}` },
          out,
        );
      } catch (e) {
        return errText(e);
      }
    },
  );

  // 2) Generate architecture only (no drawing) --------------------------------
  server.registerTool(
    "pinpole_create_architecture",
    {
      title: "Create architecture graph from a prompt",
      description:
        "Generate a validated {nodes, edges} cloud architecture from a description using Pinpole's " +
        "AWS Well-Architected model. Does NOT draw it — pass the result to pinpole_draw_on_canvas " +
        "or pinpole_simulate_cost. Use pinpole_build_architecture to do both in one step.",
      inputSchema: {
        prompt: z.string().min(1),
        existingNodes: z
          .array(z.object({ serviceType: z.string(), label: z.string() }))
          .optional()
          .describe("Existing canvas nodes to extend around"),
      },
    },
    async ({ prompt, existingNodes }) => {
      try {
        const arch = await client.aiArchitect(prompt, existingNodes);
        return textAnd(arch, arch as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  // 3) Simulate cost / performance --------------------------------------------
  server.registerTool(
    "pinpole_simulate_cost",
    {
      title: "Run a traffic simulation and get cost",
      description:
        "Run Pinpole's simulation engine over an architecture graph at a given traffic level and " +
        "return per-node + total estimated monthly cost, latency (p50/p95/p99), throughput, and " +
        "throttling/error alerts. Use to answer 'what will this cost / how will it perform'.",
      inputSchema: {
        graph: graphSchema,
        traffic: trafficSchema,
      },
    },
    async ({ graph, traffic }) => {
      try {
        const sim = await client.simulate(toFlatGraph(graph as FlatGraph), buildTraffic(traffic));
        return textAnd(sim, sim as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  // 4) Draw an existing graph on the canvas -----------------------------------
  server.registerTool(
    "pinpole_draw_on_canvas",
    {
      title: "Draw nodes + connections on the Pinpole canvas",
      description:
        "Persist an architecture graph to the user's Pinpole canvas (ReactFlow), creating a project " +
        "and workspace if none is given. Returns the canvas URL to open the live diagram. Nodes are " +
        "auto-laid-out left-to-right when positions are omitted.",
      inputSchema: {
        graph: graphSchema,
        title: z.string().optional(),
        projectId: z.string().optional(),
        workspaceId: z.string().optional(),
      },
    },
    async ({ graph, title, projectId, workspaceId }) => {
      try {
        const target = await resolveTarget(client, { projectId, workspaceId, title });
        const canvasArch = toCanvasArchitecture(graph as FlatGraph);
        await client.patchArchitecture(target.projectId, target.workspaceId, canvasArch);
        const canvasUrl = client.canvasUrl(target.projectId, target.workspaceId);
        const out = {
          canvasUrl,
          projectId: target.projectId,
          workspaceId: target.workspaceId,
          nodeCount: canvasArch.nodes.length,
          edgeCount: canvasArch.edges.length,
        };
        return textAnd({ ...out, message: `Open the canvas: ${canvasUrl}` }, out);
      } catch (e) {
        return errText(e);
      }
    },
  );

  // 5) Open / link the canvas -------------------------------------------------
  server.registerTool(
    "pinpole_open_canvas",
    {
      title: "Get the canvas URL for a workspace",
      description:
        "Return the Pinpole canvas deep link for a project + workspace so the user can open the live, " +
        "editable architecture diagram in their browser.",
      inputSchema: {
        projectId: z.string(),
        workspaceId: z.string(),
      },
    },
    async ({ projectId, workspaceId }) => {
      const url = client.canvasUrl(projectId, workspaceId);
      return {
        content: [
          { type: "text" as const, text: `Open the Pinpole canvas: ${url}` },
          { type: "resource_link" as const, uri: url, name: "Pinpole canvas", mimeType: "text/html" },
        ],
        structuredContent: { canvasUrl: url },
      };
    },
  );

  // 6) Projects ----------------------------------------------------------------
  server.registerTool(
    "pinpole_list_projects",
    {
      title: "List Pinpole projects",
      description: "List the authenticated user's Pinpole projects (id + title).",
      inputSchema: {},
    },
    async () => {
      try {
        const out = await client.listProjects();
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  server.registerTool(
    "pinpole_create_project",
    {
      title: "Create a Pinpole project",
      description: "Create a new Pinpole project to hold architecture workspaces.",
      inputSchema: {
        title: z.string().min(1),
        description: z.string().optional(),
      },
    },
    async ({ title, description }) => {
      try {
        const out = await client.createProject(title, description);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  // 7) Terraform export (pure, no backend) ------------------------------------
  server.registerTool(
    "pinpole_export_terraform",
    {
      title: "Export Terraform from an architecture",
      description: "Generate Terraform project files from an architecture graph. Works offline.",
      inputSchema: { graph: graphSchema },
    },
    async ({ graph }) => {
      try {
        const out = generateTerraformProject(toFlatGraph(graph as FlatGraph) as ArchitectureGraph);
        return textAnd(out, out as unknown as Record<string, unknown>);
      } catch (e) {
        return errText(e);
      }
    },
  );

  // 8) Local service catalog (best-effort; only when run from the repo) --------
  server.registerTool(
    "pinpole_list_services",
    {
      title: "List available AWS service specs",
      description:
        "List AWS service ids/specs the canvas understands. Reads local repo specs when available.",
      inputSchema: {},
    },
    async () => {
      try {
        if (!fs.existsSync(AWS_SPECS_DIR)) {
          return text({ services: [], count: 0, note: "Service specs dir not found (run from the Pinpole repo to enable)." });
        }
        const services = fs
          .readdirSync(AWS_SPECS_DIR)
          .filter((f) => f.endsWith(".json"))
          .map((f) => {
            const spec = JSON.parse(fs.readFileSync(path.join(AWS_SPECS_DIR, f), "utf8")) as {
              serviceId?: string; serviceName?: string; provider?: string;
            };
            return {
              serviceId: spec.serviceId ?? f.replace(/\.json$/i, ""),
              serviceName: spec.serviceName ?? spec.serviceId ?? f.replace(/\.json$/i, ""),
              provider: spec.provider ?? "aws",
            };
          })
          .sort((a, b) => a.serviceName.localeCompare(b.serviceName));
        return textAnd({ services, count: services.length }, { services, count: services.length });
      } catch (e) {
        return errText(e);
      }
    },
  );
}

export { PinpoleClient };
