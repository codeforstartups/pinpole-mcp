import type { FlatGraph, FlatNode, FlatEdge } from "./client.js";
import type { ArchitectureGraph } from "./terraform.js";

/**
 * React Flow node/edge shapes the Pinpole canvas persists and hydrates.
 * The canvas reads `users/{uid}/projects/{pid}/workspaces/{wid}.architecture`
 * and rebuilds React Flow state from these exact shapes (see
 * src/lib/canvas/hydrateArchitecture.ts and the canvas page).
 */
export interface CanvasFlowNode {
  id: string;
  type: "awsNode";
  position: { x: number; y: number };
  data: {
    serviceType: string;
    label: string;
    config: Record<string, unknown>;
  };
}
export interface CanvasFlowEdge {
  id: string;
  source: string;
  target: string;
  type: "smart";
  animated: true;
  markerEnd: { type: "arrowclosed" };
}
export interface CanvasArchitecture {
  nodes: CanvasFlowNode[];
  edges: CanvasFlowEdge[];
}

/** Left-to-right layered fallback layout when nodes have no positions. */
function autoLayout(nodes: FlatNode[]): Map<string, { x: number; y: number }> {
  const layerOf: Record<string, number> = {
    "route-53": 0, cloudfront: 0, "api-gateway": 0, waf: 0, appsync: 0,
    lambda: 1, ecs: 1, eks: 1, ec2: 1, fargate: 1,
    sqs: 2, sns: 2, eventbridge: 2, stepfunctions: 2, kinesis: 2,
    dynamodb: 3, rds: 3, aurora: 3, elasticache: 3, s3: 3,
    cloudwatch: 4, "x-ray": 4,
  };
  const perLayerCount: Record<number, number> = {};
  const pos = new Map<string, { x: number; y: number }>();
  for (const n of nodes) {
    const layer = layerOf[n.serviceType] ?? 1;
    const idx = perLayerCount[layer] ?? 0;
    perLayerCount[layer] = idx + 1;
    pos.set(n.id, { x: layer * 300, y: idx * 180 });
  }
  return pos;
}

/**
 * Convert a flat graph into the canvas architecture blob.
 * Node ids are renumbered to "1".."n" so the canvas id counter hydrates cleanly.
 */
export function toCanvasArchitecture(graph: FlatGraph): CanvasArchitecture {
  const fallback = autoLayout(graph.nodes);
  const idMap = new Map<string, string>();

  const nodes: CanvasFlowNode[] = graph.nodes.map((n, i) => {
    const newId = String(i + 1);
    idMap.set(n.id, newId);
    const position = n.position ?? fallback.get(n.id) ?? { x: 0, y: 0 };
    return {
      id: newId,
      type: "awsNode",
      position,
      data: {
        serviceType: n.serviceType,
        label: n.label || n.serviceType,
        config: n.config ?? {},
      },
    };
  });

  const edges: CanvasFlowEdge[] = [];
  for (const e of graph.edges) {
    const source = idMap.get(e.source);
    const target = idMap.get(e.target);
    if (!source || !target) continue; // drop edges referencing unknown nodes
    edges.push({
      id: `e${source}-${target}`,
      source,
      target,
      type: "smart",
      animated: true,
      markerEnd: { type: "arrowclosed" },
    });
  }

  return { nodes, edges };
}

/** Flatten a graph (any accepted shape) into the simulation/terraform shape. */
export function toFlatGraph(graph: FlatGraph): ArchitectureGraph {
  return {
    nodes: graph.nodes.map((n) => ({
      id: n.id,
      serviceType: n.serviceType,
      label: n.label || n.serviceType,
      config: n.config ?? {},
      position: n.position,
    })),
    edges: graph.edges.map((e, i) => ({
      id: e.id ?? `e${i}`,
      source: e.source,
      target: e.target,
      label: e.label,
    })),
  };
}

export type { FlatGraph, FlatNode, FlatEdge };
