/**
 * MCP App view: renders Pinpole architecture inline in Cursor chat.
 * Uses native SVG (sandbox-safe). Nested iframes to /embed/canvas are blocked in Cursor's MCP sandbox.
 */
import { App } from "@modelcontextprotocol/ext-apps/app-with-deps";
import { PINPOLE_PUBLIC_ICON_BASE_URL, sandboxSafeIconBaseUrl } from "./icon-base-url.js";
import { hydrateDiagramIcons, nodeIconFetchUrl } from "./icon-hydration.js";
import {
  InlineSimulation,
  createSimulationSidebarUi,
  sparklineSvg,
  type NodeLiveDisplay,
  type LiveTraffic,
  type SimNodeBaseline,
  type TrafficPattern,
  type PersistedSimSession,
  type SimTickState,
} from "./inline-simulation.js";

type ArchNode = {
  id: string;
  type?: string;
  position?: { x: number; y: number };
  data?: {
    serviceType?: string;
    label?: string;
    config?: Record<string, unknown>;
  };
};
type ArchEdge = { id: string; source: string; target: string; label?: string };
type Architecture = { nodes: ArchNode[]; edges: ArchEdge[] };

type CanvasPayload = {
  projectId?: string;
  workspaceId?: string;
  embedUrl?: string;
  iconBaseUrl?: string;
  apiBaseUrl?: string;
  message?: string;
  title?: string;
  architecture?: Architecture;
  capabilities?: string[];
  openInCursor?: { browserNavigateUrl?: string };
  defaultTraffic?: { rps: number; durationSeconds: number; pattern?: string };
  theme?: Theme;
};

type SimNodeResult = {
  nodeId: string;
  serviceName?: string;
  inputRate?: number;
  latencyP50?: number;
  loadPercent?: number;
  throttled?: boolean;
  estimatedCost?: number;
};

type SimResultBody = {
  totalThroughput?: number;
  totalEstimatedCost?: number;
  successRate?: number;
  totalLatencyP50?: number;
  totalLatencyP95?: number;
  nodeResults?: SimNodeResult[];
  alerts?: unknown[];
};

type Bounds = { x: number; y: number; w: number; h: number };
type World = { w: number; h: number };
type View = { panX: number; panY: number; zoom: number };

let inlineSim: InlineSimulation | null = null;
let sidebarUi: ReturnType<typeof createSimulationSidebarUi> | null = null;
let liveNodeMetrics = new Map<string, NodeLiveDisplay>();
let lastCanvasPayload: CanvasPayload | null = null;
let toolResultReceived = false;

const CANVAS_STORAGE_PREFIX = "pinpole-canvas-payload";
const SIM_SESSION_PREFIX = "pinpole-sim-session";
const SIM_SESSION_TTL_MS = 30 * 60 * 1000;

function canvasStorageKey(payload: CanvasPayload): string {
  if (payload.projectId && payload.workspaceId) {
    return `${CANVAS_STORAGE_PREFIX}:${payload.projectId}:${payload.workspaceId}`;
  }
  return CANVAS_STORAGE_PREFIX;
}

function persistCanvasPayload(payload: CanvasPayload) {
  try {
    const key = canvasStorageKey(payload);
    sessionStorage.setItem(key, JSON.stringify(payload));
    sessionStorage.setItem(`${CANVAS_STORAGE_PREFIX}:last`, key);
  } catch {
    // sessionStorage may be unavailable or full
  }
}

function simSessionKey(payload: CanvasPayload): string {
  return `${SIM_SESSION_PREFIX}:${payload.projectId ?? "default"}:${payload.workspaceId ?? "default"}`;
}

function persistSimSession(payload: CanvasPayload) {
  if (!inlineSim) return;
  const session = inlineSim.serialize();
  if (!session) {
    try {
      sessionStorage.removeItem(simSessionKey(payload));
    } catch {
      // ignore
    }
    return;
  }
  try {
    sessionStorage.setItem(
      simSessionKey(payload),
      JSON.stringify({ ...session, updatedAt: Date.now() }),
    );
  } catch {
    // ignore
  }
}

function clearSimSession(payload: CanvasPayload) {
  try {
    sessionStorage.removeItem(simSessionKey(payload));
  } catch {
    // ignore
  }
}

async function requestSimRecommendations() {
  if (!lastRendered || !inlineSim) return;
  const graph = toFlatGraph(lastRendered.arch);
  const traffic = inlineSim.getTraffic();
  const toolResult = await app.callServerTool({
    name: "pinpole_simulation_recommendations",
    arguments: {
      graph,
      trafficConfig: {
        rps: traffic.baseRps,
        durationSeconds: 60,
        pattern: traffic.pattern,
      },
      currentRps: traffic.baseRps,
    },
  });
  const panel = document.getElementById("sim-ai-result");
  if (!panel) return;
  panel.style.display = "block";
  if (toolResult.isError) {
    panel.textContent = toolResult.content?.find((c) => c.type === "text")?.text ?? "Recommendations failed";
    return;
  }
  const structured = (toolResult.structuredContent ?? {}) as { recommendations?: Array<{ title?: string; description?: string }> };
  const recs = structured.recommendations ?? [];
  panel.innerHTML =
    recs.length === 0
      ? "No recommendations for this architecture right now."
      : recs
          .slice(0, 3)
          .map((r) => `<div class="sim-ai-item"><strong>${r.title ?? "Tip"}</strong><br/>${r.description ?? ""}</div>`)
          .join("");
}

function tryRestoreSimSession(payload: CanvasPayload) {
  try {
    const raw = sessionStorage.getItem(simSessionKey(payload));
    if (!raw) return;
    const stored = JSON.parse(raw) as PersistedSimSession & { updatedAt: number };
    if (Date.now() - stored.updatedAt > SIM_SESSION_TTL_MS) {
      clearSimSession(payload);
      return;
    }
    ensureSimulateEngine();
    if (stored.sidebarOpen) showSimSidebar();
    if (stored.running) {
      inlineSim?.restore(stored);
      // #region agent log
      fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
        body: JSON.stringify({
          sessionId: "d34ffa",
          runId: "persist-fix-2",
          hypothesisId: "H16",
          location: "canvas-view.ts:tryRestoreSimSession",
          message: "resumed running simulation from sessionStorage",
          data: {
            elapsedSec: stored.elapsedSec,
            paused: stored.paused,
            nodeBaselines: stored.baselines.length,
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
    } else {
      inlineSim?.setTraffic(stored.traffic);
    }
  } catch {
    // ignore corrupt session
  }
}

function hideSimSidebar() {
  const sidebar = document.getElementById("sim-sidebar");
  const shell = document.getElementById("app-shell");
  if (sidebar) sidebar.style.display = "none";
  if (shell) shell.classList.remove("sidebar-open");
}

function showSimSidebar() {
  const sidebar = document.getElementById("sim-sidebar");
  const shell = document.getElementById("app-shell");
  if (sidebar) sidebar.style.display = "flex";
  if (shell) shell.classList.add("sidebar-open");
  void app.sendSizeChanged({ height: 560 });
}

function restoreCanvasPayload(): CanvasPayload | null {
  try {
    const lastKey = sessionStorage.getItem(`${CANVAS_STORAGE_PREFIX}:last`);
    if (!lastKey) return null;
    const raw = sessionStorage.getItem(lastKey);
    if (!raw) return null;
    return JSON.parse(raw) as CanvasPayload;
  } catch {
    return null;
  }
}

function ensureSimulateEngine() {
  if (inlineSim && sidebarUi) return;
  let controlUpdater: ((state: SimTickState) => void) | null = null;
  let nodeListUpdater: ((metrics: Map<string, NodeLiveDisplay>) => void) | null = null;
  const sim = new InlineSimulation({
    getGraph: () => {
      if (!lastRendered) return { nodes: [], edges: [] };
      return toFlatGraph(lastRendered.arch);
    },
    fetchBaseline: fetchSimBaseline,
    onNodeMetrics: (metrics) => {
      liveNodeMetrics = metrics;
      nodeListUpdater?.(metrics);
      if (lastRendered) renderArchitecture(lastRendered.arch, lastRendered.title, lastHostTheme, true);
    },
    onState: (state) => {
      controlUpdater?.(state);
      if (lastCanvasPayload) persistSimSession(lastCanvasPayload);
      const sidebarOpen = document.getElementById("sim-sidebar")?.style.display === "flex";
      void app.sendSizeChanged({ height: sidebarOpen ? (state.running ? 560 : 520) : 480 });
    },
  });
  inlineSim = sim;
  sidebarUi = createSimulationSidebarUi(sim, {
    onLayoutChange: (open) => {
      const shell = document.getElementById("app-shell");
      if (shell) shell.classList.toggle("sidebar-open", open);
      void app.sendSizeChanged({ height: open ? 560 : 480 });
      requestAnimationFrame(() => {
        if (lastRendered) scheduleFitToContent();
      });
      if (!open && lastCanvasPayload) clearSimSession(lastCanvasPayload);
    },
    onSessionChange: () => {
      if (lastCanvasPayload) persistSimSession(lastCanvasPayload);
    },
    onRecommendations: requestSimRecommendations,
  });
  controlUpdater = sidebarUi.updateControls;
  nodeListUpdater = sidebarUi.renderNodeList;
}

function toFlatGraph(arch: Architecture) {
  return {
    nodes: (arch.nodes ?? [])
      .filter((n) => n.type !== "containerNode")
      .map((n) => ({
        id: n.id,
        serviceType: n.data?.serviceType ?? "lambda",
        label: n.data?.label ?? n.id,
        config: n.data?.config,
        position: n.position,
      })),
    edges: (arch.edges ?? []).map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.label,
    })),
  };
}

async function fetchSimBaseline(graph: ReturnType<typeof toFlatGraph>, traffic: LiveTraffic): Promise<SimNodeBaseline[]> {
  const hostCaps = app.getHostCapabilities();
  if (!hostCaps?.serverTools) {
    throw new Error("Inline simulation requires MCP server tools in Cursor.");
  }

  const toolResult = await app.callServerTool({
    name: "pinpole_simulate_cost",
    arguments: {
      graph,
      traffic: {
        rps: traffic.baseRps,
        durationSeconds: 60,
        pattern: traffic.pattern,
      },
    },
  });

  if (toolResult.isError) {
    throw new Error(toolResult.content?.find((c) => c.type === "text")?.text ?? "Simulation failed");
  }

  const structured = (toolResult.structuredContent ?? {}) as { result?: SimResultBody };
  const simBody = structured.result ?? (structured as unknown as SimResultBody);
  const nodes = simBody.nodeResults ?? [];

  // #region agent log
  fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
    body: JSON.stringify({
      sessionId: "d34ffa",
      runId: "post-fix-5",
      hypothesisId: "H11",
      location: "canvas-view.ts:fetchSimBaseline",
      message: "simulation baseline fetched",
      data: { nodeCount: nodes.length, baseRps: traffic.baseRps },
      timestamp: Date.now(),
    }),
  }).catch(() => {});
  // #endregion

  return nodes.map((n) => ({
    nodeId: n.nodeId,
    serviceName: n.serviceName ?? n.nodeId,
    inputRate: n.inputRate ?? 0,
    latencyP50: n.latencyP50 ?? 0,
    loadPercent: n.loadPercent ?? 0,
    throttled: n.throttled ?? false,
    estimatedCost: n.estimatedCost ?? 0,
  }));
}

function setupSimulateMode(payload: CanvasPayload) {
  const fab = document.getElementById("simulate-fab");
  ensureSimulateEngine();
  hideSimSidebar();
  if (fab) fab.style.display = "flex";

  const defaultRps = payload.defaultTraffic?.rps ?? 1000;
  const defaultPattern = (payload.defaultTraffic?.pattern ?? "constant") as TrafficPattern;
  inlineSim?.setTraffic({
    baseRps: defaultRps,
    pattern: defaultPattern,
    trafficInputMode: "rps",
    periodTotalRequests: defaultRps * 2_592_000,
  });
  tryRestoreSimSession(payload);
  void app.sendSizeChanged({ height: 480 });
}

function hideSimulateMode() {
  const fab = document.getElementById("simulate-fab");
  const pauseFab = document.getElementById("sim-pause-fab");
  const sidebar = document.getElementById("sim-sidebar");
  const toast = document.getElementById("sim-toast");
  if (fab) fab.style.display = "none";
  if (pauseFab) pauseFab.style.display = "none";
  if (sidebar) sidebar.style.display = "none";
  if (toast) toast.style.display = "none";
  inlineSim?.stop();
  liveNodeMetrics = new Map();
  if (lastRendered) renderArchitecture(lastRendered.arch, lastRendered.title, lastHostTheme, true);
}

const NODE_W = 200;
const NODE_H = 72;
const NODE_H_SIM = 96;
const ICON_SIZE = 32;
const ICON_X = 10;
const TEXT_X = ICON_X + ICON_SIZE + 8;
const PAD = 56;
const DOT_GAP = 24;
const WORLD_MARGIN = 600;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 3;
const ZOOM_STEP = 1.2;
const FIT_PADDING = 0.2;

type Theme = "light" | "dark";
let uiTheme: Theme | undefined;
let lastRendered: { arch: Architecture; title?: string } | undefined;
let lastHostTheme: Theme | undefined;
let world: World = { w: 2400, h: 1800 };
let contentBounds: Bounds = { x: 0, y: 0, w: 360, h: 280 };
let view: View = { panX: 0, panY: 0, zoom: 1 };
let iconBaseUrl = PINPOLE_PUBLIC_ICON_BASE_URL;
let viewportControlsBound = false;
let zoomButtonsBound = false;
let initialFitDone = false;

function resolveIconBaseUrl(payload: CanvasPayload) {
  if (payload.iconBaseUrl) {
    iconBaseUrl = sandboxSafeIconBaseUrl(payload.iconBaseUrl);
    return;
  }
  if (payload.embedUrl) {
    try {
      iconBaseUrl = sandboxSafeIconBaseUrl(`${new URL(payload.embedUrl).origin}/api/awsicon`);
    } catch {
      // keep existing default
    }
  }
}

function nodeIconMarkup(
  serviceType: string | undefined,
  ix: number,
  iy: number,
  colors: ReturnType<typeof themeColors>,
): string {
  const fetchUrl = nodeIconFetchUrl(serviceType);
  if (!fetchUrl) return `<rect width="4" height="${NODE_H}" rx="2" fill="#6366f1"/>`;
  return (
    `<rect x="${ix}" y="${iy}" width="${ICON_SIZE}" height="${ICON_SIZE}" rx="6" fill="${colors.card}" stroke="${colors.border}" stroke-width="1"/>` +
    `<image class="pinpole-node-icon" x="${ix}" y="${iy}" width="${ICON_SIZE}" height="${ICON_SIZE}"` +
    ` data-icon-url="${escapeXml(fetchUrl)}"` +
    (serviceType ? ` data-service-type="${escapeXml(serviceType)}"` : "") +
    ` preserveAspectRatio="xMidYMid meet"/>`
  );
}
function applyThemePayload(theme?: Theme) {
  if (theme !== "light" && theme !== "dark") return;
  uiTheme = theme;
  applyChromeTheme();
  if (lastRendered) renderArchitecture(lastRendered.arch, lastRendered.title, lastHostTheme, true);
}

function resolveTheme(hostTheme?: Theme): Theme {
  if (uiTheme) return uiTheme;
  if (hostTheme) return hostTheme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function themeColors(hostTheme?: Theme) {
  const dark = resolveTheme(hostTheme) === "dark";
  return dark
    ? { bg: "#0f111a", dot: "#4b5563", card: "#161b22", border: "#30363d", title: "#f3f4f6", sub: "#9ca3af", edge: "#6b7280" }
    : { bg: "#f8fafc", dot: "#94a3b8", card: "#ffffff", border: "#e5e7eb", title: "#111827", sub: "#6b7280", edge: "#94a3b8" };
}

function applyChromeTheme(hostTheme?: Theme) {
  const colors = themeColors(hostTheme);
  document.body.style.background = colors.bg;
  const wrap = document.getElementById("canvas-wrap");
  if (wrap) wrap.style.background = colors.bg;
  const viewport = document.getElementById("canvas-viewport");
  if (viewport) viewport.style.backgroundColor = colors.bg;
  const controls = document.getElementById("zoom-controls");
  if (controls) {
    for (const btn of controls.querySelectorAll("button")) {
      (btn as HTMLButtonElement).style.background = colors.card;
      (btn as HTMLButtonElement).style.color = colors.title;
      (btn as HTMLButtonElement).style.borderColor = colors.border;
    }
  }
}

function getViewportEl(): HTMLElement | null {
  return document.getElementById("canvas-viewport");
}

function getSvgEl(): SVGSVGElement | null {
  return document.getElementById("diagram") as SVGSVGElement | null;
}

function viewBoxSize(): { w: number; h: number } {
  return { w: world.w / view.zoom, h: world.h / view.zoom };
}

function applyViewBox() {
  const svg = getSvgEl();
  if (!svg) return;
  const { w, h } = viewBoxSize();
  svg.setAttribute("viewBox", `${view.panX} ${view.panY} ${w} ${h}`);
}

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

function scheduleFitToContent() {
  const attempt = () => {
    const viewport = getViewportEl();
    if (!viewport) return;
    const vp = viewport.getBoundingClientRect();
    if (vp.width > 0 && vp.height > 0) {
      fitToContent();
      initialFitDone = true;
      return;
    }
    requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}

function fitToContent() {
  const viewport = getViewportEl();
  if (!viewport) return;
  const vp = viewport.getBoundingClientRect();
  if (vp.width <= 0 || vp.height <= 0) return;

  const pad = FIT_PADDING;
  const vpAspect = vp.width / vp.height;
  const contentAspect = contentBounds.w / contentBounds.h;

  let vbW: number;
  let vbH: number;
  if (contentAspect > vpAspect) {
    vbW = contentBounds.w * (1 + pad * 2);
    vbH = vbW / vpAspect;
  } else {
    vbH = contentBounds.h * (1 + pad * 2);
    vbW = vbH * vpAspect;
  }

  view.zoom = clampZoom(world.w / vbW);
  const { w, h } = viewBoxSize();
  view.panX = contentBounds.x + contentBounds.w / 2 - w / 2;
  view.panY = contentBounds.y + contentBounds.h / 2 - h / 2;
  applyViewBox();
}

function zoomAtScreenPoint(factor: number, screenX: number, screenY: number) {
  const svg = getSvgEl();
  const viewport = getViewportEl();
  if (!svg || !viewport) return;

  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const px = screenX - rect.left;
  const py = screenY - rect.top;
  const { w: vbW, h: vbH } = viewBoxSize();
  const wx = view.panX + (px / rect.width) * vbW;
  const wy = view.panY + (py / rect.height) * vbH;

  const newZoom = clampZoom(view.zoom * factor);
  const newVbW = world.w / newZoom;
  const newVbH = world.h / newZoom;
  view.panX = wx - (px / rect.width) * newVbW;
  view.panY = wy - (py / rect.height) * newVbH;
  view.zoom = newZoom;
  applyViewBox();
}

function zoomAtCenter(factor: number) {
  const viewport = getViewportEl();
  if (!viewport) return;
  const vp = viewport.getBoundingClientRect();
  zoomAtScreenPoint(factor, vp.left + vp.width / 2, vp.top + vp.height / 2);
}

function bindZoomButtons() {
  if (zoomButtonsBound) return;
  const controls = document.getElementById("zoom-controls");
  if (!controls) return;
  zoomButtonsBound = true;

  controls.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const target = (e.target as HTMLElement).closest("button");
    if (!target) return;
    if (target.id === "zoom-in") zoomAtCenter(ZOOM_STEP);
    else if (target.id === "zoom-out") zoomAtCenter(1 / ZOOM_STEP);
    else if (target.id === "zoom-fit") fitToContent();
  });
}

function setupViewportControls() {
  if (viewportControlsBound) return;
  const viewport = getViewportEl();
  const svg = getSvgEl();
  if (!viewport || !svg) return;
  viewportControlsBound = true;

  let panning = false;
  let startPan = { x: 0, y: 0 };
  let startPointer = { x: 0, y: 0 };

  viewport.addEventListener(
    "wheel",
    (e) => {
      if ((e.target as HTMLElement).closest("#zoom-controls")) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      zoomAtScreenPoint(factor, e.clientX, e.clientY);
    },
    { passive: false },
  );

  viewport.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("#zoom-controls, #simulate-fab, #sim-pause-fab, #sim-toast")) return;
    panning = true;
    viewport.classList.add("is-panning");
    startPan = { x: view.panX, y: view.panY };
    startPointer = { x: e.clientX, y: e.clientY };
    viewport.setPointerCapture(e.pointerId);
  });

  viewport.addEventListener("pointermove", (e) => {
    if (!panning) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const { w: vbW, h: vbH } = viewBoxSize();
    const dx = ((e.clientX - startPointer.x) / rect.width) * vbW;
    const dy = ((e.clientY - startPointer.y) / rect.height) * vbH;
    view.panX = startPan.x - dx;
    view.panY = startPan.y - dy;
    applyViewBox();
  });

  const endPan = (e: PointerEvent) => {
    if (!panning) return;
    panning = false;
    viewport.classList.remove("is-panning");
    try {
      viewport.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  viewport.addEventListener("pointerup", endPan);
  viewport.addEventListener("pointercancel", endPan);

  bindZoomButtons();

  const resizeObserver = new ResizeObserver(() => {
    if (!initialFitDone && lastRendered) scheduleFitToContent();
  });
  resizeObserver.observe(viewport);
}

function showStatus(text: string) {
  const status = document.getElementById("status");
  const shell = document.getElementById("app-shell");
  if (shell) shell.style.display = "none";
  if (status) {
    status.textContent = text;
    status.style.display = "flex";
  }
}

function nodeLabel(n: ArchNode): string {
  return n.data?.label || n.data?.serviceType || "Service";
}

function nodeService(n: ArchNode): string | undefined {
  return n.data?.serviceType;
}

function configBadge(n: ArchNode): string | undefined {
  const cfg = n.data?.config;
  if (!cfg) return undefined;
  const region = cfg.region;
  if (typeof region === "string" && region) return region;
  const runtime = cfg.runtime;
  if (typeof runtime === "string" && runtime) return runtime;
  const capacityMode = cfg.capacityMode;
  if (typeof capacityMode === "string" && capacityMode) return capacityMode;
  const priceClass = cfg.priceClass;
  if (typeof priceClass === "string" && priceClass) return priceClass.replace(/_/g, " ");
  const versioning = cfg.versioning;
  if (typeof versioning === "string" && versioning) return `Versioning ${versioning}`;
  const first = Object.values(cfg).find((v) => typeof v === "string" || typeof v === "number");
  return first !== undefined ? String(first) : undefined;
}

function layoutNodes(nodes: ArchNode[]): Map<string, { x: number; y: number }> {
  const pos = new Map<string, { x: number; y: number }>();
  nodes.forEach((n, i) => {
    if (n.position && (n.position.x !== 0 || n.position.y !== 0)) {
      pos.set(n.id, n.position);
      return;
    }
    const col = Math.floor(i / 4);
    const row = i % 4;
    pos.set(n.id, { x: col * 280, y: row * 120 });
  });
  return pos;
}

function dotPattern(colors: ReturnType<typeof themeColors>): string {
  const half = DOT_GAP / 2;
  return (
    `<defs>` +
    `<pattern id="dot-grid" width="${DOT_GAP}" height="${DOT_GAP}" patternUnits="userSpaceOnUse">` +
    `<circle cx="${half}" cy="${half}" r="1" fill="${colors.dot}" opacity="0.55"/>` +
    `</pattern>` +
    `<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">` +
    `<path d="M 0 0 L 10 5 L 0 10 z" fill="${colors.edge}"/>` +
    `</marker>` +
    `</defs>`
  );
}

function renderArchitecture(
  arch: Architecture,
  title?: string,
  hostTheme?: Theme,
  preserveView = false,
) {
  const status = document.getElementById("status");
  const shell = document.getElementById("app-shell");
  const wrap = document.getElementById("canvas-wrap");
  const svg = getSvgEl();
  const titleEl = document.getElementById("canvas-title");
  if (!shell || !wrap || !svg) return;

  lastRendered = { arch, title };
  if (hostTheme) lastHostTheme = hostTheme;
  const nodes = (arch.nodes ?? []).filter((n) => n.type !== "containerNode");
  const edges = arch.edges ?? [];
  const colors = themeColors(hostTheme);
  const simActive = liveNodeMetrics.size > 0;
  const nodeH = simActive ? NODE_H_SIM : NODE_H;
  applyChromeTheme(hostTheme);
  setupViewportControls();

  if (status) status.style.display = "none";
  shell.style.display = "flex";
  wrap.style.display = "block";
  if (titleEl) {
    titleEl.textContent = title ?? "Pinpole architecture";
    titleEl.style.background = colors.card;
    titleEl.style.color = colors.title;
    titleEl.style.borderColor = colors.border;
  }

  if (nodes.length === 0) {
    svg.innerHTML = "";
    showStatus("Canvas is empty — add services with pinpole_build_architecture or pinpole_draw_on_canvas.");
    return;
  }

  const positions = layoutNodes(nodes);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const p = positions.get(n.id) ?? { x: 0, y: 0 };
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + NODE_W);
    maxY = Math.max(maxY, p.y + nodeH);
  }

  const contentW = Math.max(360, maxX - minX);
  const contentH = Math.max(280, maxY - minY);
  world = {
    w: Math.max(2400, contentW + WORLD_MARGIN * 2),
    h: Math.max(1800, contentH + WORLD_MARGIN * 2),
  };

  const ox = (world.w - contentW) / 2 - minX;
  const oy = (world.h - contentH) / 2 - minY;
  contentBounds = { x: minX + ox, y: minY + oy, w: contentW, h: contentH };

  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.style.background = "transparent";

  const parts: string[] = [
    dotPattern(colors),
    `<rect x="0" y="0" width="${world.w}" height="${world.h}" fill="url(#dot-grid)"/>`,
  ];

  for (const e of edges) {
    const s = positions.get(e.source);
    const t = positions.get(e.target);
    if (!s || !t) continue;
    const x1 = s.x + ox + NODE_W;
    const y1 = s.y + oy + nodeH / 2;
    const x2 = t.x + ox;
    const y2 = t.y + oy + nodeH / 2;
    const mx = (x1 + x2) / 2;
    parts.push(
      `<path d="M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="${colors.edge}" stroke-width="1.75" stroke-dasharray="6 4" marker-end="url(#arrow)"/>`,
    );
    if (e.label) {
      parts.push(
        `<text x="${mx}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-size="10" fill="${colors.sub}">${escapeXml(e.label)}</text>`,
      );
    }
  }

  for (const n of nodes) {
    const p = positions.get(n.id) ?? { x: 0, y: 0 };
    const x = p.x + ox;
    const y = p.y + oy;
    const label = escapeXml(nodeLabel(n));
    const svc = nodeService(n);
    const badge = configBadge(n);
    const live = liveNodeMetrics.get(n.id);
    const strokeColor = live ? (live.healthy ? "#22c55e" : "#ef4444") : colors.border;
    const strokeW = live ? 2 : 1;
    const iconY = (nodeH - ICON_SIZE) / 2;
    let nodeInner =
      `<rect width="${NODE_W}" height="${nodeH}" rx="10" fill="${colors.card}" stroke="${strokeColor}" stroke-width="${strokeW}"/>` +
      nodeIconMarkup(svc, ICON_X, iconY, colors) +
      `<text x="${TEXT_X}" y="24" font-size="13" font-weight="600" fill="${colors.title}">${label}</text>` +
      (svc
        ? `<text x="${TEXT_X}" y="42" font-size="10" letter-spacing="0.5" fill="${colors.sub}">${escapeXml(svc.toUpperCase().replace(/-/g, " "))}</text>`
        : "");

    if (live) {
      const spark = sparklineSvg(live.rpsHistory, 48, 12);
      const barW = Math.min(NODE_W - 20, (live.loadPercent / 100) * (NODE_W - 20));
      nodeInner +=
        `<text x="${TEXT_X}" y="58" font-size="11" font-weight="600" fill="${colors.title}">${live.inputRate.toLocaleString()} RPS</text>` +
        (spark ? `<g transform="translate(${TEXT_X + 62},48)">${spark}</g>` : "") +
        `<text x="${TEXT_X}" y="72" font-size="10" fill="${colors.sub}">${live.latencyMs}ms</text>` +
        `<rect x="10" y="${nodeH - 8}" width="${NODE_W - 20}" height="4" rx="2" fill="${colors.border}" opacity="0.5"/>` +
        `<rect x="10" y="${nodeH - 8}" width="${barW}" height="4" rx="2" fill="${live.healthy ? "#3b82f6" : "#ef4444"}"/>`;
    } else if (badge) {
      nodeInner +=
        `<rect x="${TEXT_X}" y="50" width="${Math.min(130, badge.length * 6 + 16)}" height="16" rx="8" fill="#6366f1" opacity="0.15"/>` +
        `<text x="${TEXT_X + 8}" y="62" font-size="9" font-weight="600" fill="#6366f1">${escapeXml(badge)}</text>`;
    }

    parts.push(`<g transform="translate(${x},${y})">${nodeInner}</g>`);
  }

  svg.innerHTML = parts.join("");
  void hydrateDiagramIcons(svg);

  if (preserveView) {
    applyViewBox();
  } else {
    initialFitDone = false;
    scheduleFitToContent();
  }
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function fetchArchitectureFromEmbed(embedUrl: string): Promise<Architecture | undefined> {
  try {
    const u = new URL(embedUrl);
    const token = u.searchParams.get("t");
    if (!token) return undefined;
    const apiUrl = `${u.origin}/api/embed/canvas?t=${encodeURIComponent(token)}`;
    const res = await fetch(apiUrl, { cache: "no-store" });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { architecture?: Architecture; title?: string };
    return data.architecture;
  } catch {
    return undefined;
  }
}

async function applyToolResult(result: {
  structuredContent?: unknown;
  isError?: boolean;
  content?: { text?: string }[];
}) {
  if (result.isError) {
    const msg = result.content?.find((c) => c.text)?.text ?? "Canvas failed to load.";
    showStatus(msg);
    return;
  }
  const payload = (result.structuredContent ?? {}) as CanvasPayload;
  lastCanvasPayload = payload;
  persistCanvasPayload(payload);

  resolveIconBaseUrl(payload);

  if (payload.capabilities?.includes("simulate")) {
    setupSimulateMode(payload);
  } else {
    hideSimulateMode();
  }

  if (payload.theme) {
    applyThemePayload(payload.theme);
    if (!payload.architecture?.nodes?.length && !payload.embedUrl && !lastRendered) {
      showStatus(`Pinpole theme set to ${payload.theme}.`);
      return;
    }
  }

  // Render inline SVG — works inside Cursor's MCP sandbox (nested iframes do not).
  if (payload.architecture?.nodes?.length) {
    // #region agent log
    fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
      body: JSON.stringify({
        sessionId: "d34ffa",
        runId: "post-fix-3",
        hypothesisId: "H9",
        location: "canvas-view.ts:applyToolResult",
        message: "rendering inline SVG architecture",
        data: {
          nodeCount: payload.architecture.nodes.length,
          simulate: Boolean(payload.capabilities?.includes("simulate")),
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion
    renderArchitecture(payload.architecture, payload.title);
    return;
  }

  if (payload.embedUrl) {
    const arch = await fetchArchitectureFromEmbed(payload.embedUrl);
    if (arch?.nodes?.length) {
      renderArchitecture(arch, payload.title);
      return;
    }
  }

  if (payload.architecture) {
    renderArchitecture(payload.architecture, payload.title);
    return;
  }

  showStatus(payload.message ?? "Waiting for Pinpole canvas…");
}

function tryRestoreCanvasFromStorage(source: "connect" | "visibility") {
  if (toolResultReceived && lastRendered?.arch?.nodes?.length) {
    if (lastCanvasPayload?.capabilities?.includes("simulate")) {
      setupSimulateMode(lastCanvasPayload);
    }
    return;
  }
  const restored = restoreCanvasPayload();
  if (!restored?.architecture?.nodes?.length) return;

  // #region agent log
  fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
    body: JSON.stringify({
      sessionId: "d34ffa",
      runId: "persist-fix-1",
      hypothesisId: "H12",
      location: "canvas-view.ts:tryRestoreCanvasFromStorage",
      message: "restored canvas payload from sessionStorage",
      data: {
        source,
        nodeCount: restored.architecture.nodes.length,
        simulate: Boolean(restored.capabilities?.includes("simulate")),
        projectId: restored.projectId,
      },
      timestamp: Date.now(),
    }),
  }).catch(() => {});
  // #endregion

  void applyToolResult({ structuredContent: restored });
}

const app = new App({ name: "pinpole-canvas", version: "1.0.0" }, {}, { autoResize: true });
app.ontoolresult = (result) => {
  toolResultReceived = true;
  void applyToolResult(result);
};
app.onhostcontextchanged = (ctx) => {
  if (uiTheme) return;
  lastHostTheme = ctx.theme;
  applyChromeTheme(ctx.theme);
  if (lastRendered) renderArchitecture(lastRendered.arch, lastRendered.title, ctx.theme, true);
};
void app.connect().then(() => {
  applyChromeTheme();
  bindZoomButtons();
  setupViewportControls();
  const status = document.getElementById("status");
  if (status && status.style.display !== "none") {
    status.textContent = "Pinpole canvas ready — waiting for architecture…";
  }
  window.setTimeout(() => tryRestoreCanvasFromStorage("connect"), 150);
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    tryRestoreCanvasFromStorage("visibility");
  } else if (lastCanvasPayload) {
    persistSimSession(lastCanvasPayload);
  }
});

window.addEventListener("pagehide", () => {
  if (lastCanvasPayload) persistSimSession(lastCanvasPayload);
});
