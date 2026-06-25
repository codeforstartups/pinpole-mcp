/**
 * Lightweight inline simulation for MCP canvas (Cursor sandbox-safe).
 * Mirrors Pinpole traffic patterns + sidebar metrics without the full tick engine.
 */

export type TrafficPattern = "constant" | "ramp" | "spike" | "wave";

export type TrafficInputMode = "rps" | "day" | "week" | "month";

export type LiveTraffic = {
  baseRps: number;
  pattern: TrafficPattern;
  trafficInputMode?: TrafficInputMode;
  periodTotalRequests?: number;
  maxRps?: number;
  rampDurationSec?: number;
  spikeRps?: number;
  spikeAtSec?: number;
  spikeDurationSec?: number;
  waveAmplitude?: number;
  wavePeriodSec?: number;
};

export const SIM_BASELINE_DURATION_SEC = 60;
const SECONDS_PER_DAY = 86_400;
const SECONDS_PER_WEEK = 604_800;
const SECONDS_PER_MONTH = 2_592_000;

export type PersistedSimSession = {
  traffic: LiveTraffic;
  elapsedSec: number;
  running: boolean;
  paused: boolean;
  sidebarOpen: boolean;
  baselines: SimNodeBaseline[];
  totalCostPerSec: number;
  histories: Record<string, number[]>;
};

export type SimNodeBaseline = {
  nodeId: string;
  serviceName: string;
  inputRate: number;
  latencyP50: number;
  loadPercent: number;
  throttled: boolean;
  estimatedCost: number;
};

export type NodeLiveDisplay = {
  nodeId: string;
  serviceName: string;
  inputRate: number;
  latencyMs: number;
  loadPercent: number;
  throttled: boolean;
  healthy: boolean;
  rpsHistory: number[];
};

export type SimTickState = {
  running: boolean;
  paused: boolean;
  elapsedSec: number;
  currentRps: number;
  estCostPerMonth: number;
  alerts: number;
  traffic: LiveTraffic;
};

const TICK_MS = 100;

function liveRpsWithJitter(patternRps: number, elapsedSec: number, tickCount: number): number {
  const noise =
    Math.sin(elapsedSec * 3.7 + tickCount * 0.17) * 0.04 +
    Math.sin(elapsedSec * 9.2) * 0.025 +
    Math.sin(tickCount * 0.31) * 0.015;
  return Math.max(1, Math.round(patternRps * (1 + noise)));
}

export function formatRps(rps: number): string {
  if (rps >= 1_000_000) return `${(rps / 1_000_000).toFixed(rps >= 10_000_000 ? 0 : 1)}M`;
  if (rps >= 1_000) return `${(rps / 1_000).toFixed(rps >= 10_000 ? 0 : 1)}K`;
  return String(Math.round(rps));
}

export function formatReqPerMonth(rps: number): string {
  const total = rps * SECONDS_PER_MONTH;
  if (total >= 1_000_000_000) return `~${(total / 1_000_000_000).toFixed(1)}B req/mo`;
  if (total >= 1_000_000) return `~${(total / 1_000_000).toFixed(1)}M req/mo`;
  if (total >= 1_000) return `~${(total / 1_000).toFixed(1)}K req/mo`;
  return `~${Math.round(total)} req/mo`;
}

export function periodToBaseRps(mode: TrafficInputMode, periodTotal: number): number {
  switch (mode) {
    case "day":
      return Math.max(1, Math.round(periodTotal / SECONDS_PER_DAY));
    case "week":
      return Math.max(1, Math.round(periodTotal / SECONDS_PER_WEEK));
    case "month":
      return Math.max(1, Math.round(periodTotal / SECONDS_PER_MONTH));
    default:
      return Math.max(1, Math.round(periodTotal));
  }
}

export function secondsForTrafficVolumePeriod(mode: TrafficInputMode): number {
  switch (mode) {
    case "day":
      return SECONDS_PER_DAY;
    case "week":
      return SECONDS_PER_WEEK;
    case "month":
      return SECONDS_PER_MONTH;
    default:
      return 1;
  }
}

export function periodLabel(mode: TrafficInputMode): string | null {
  switch (mode) {
    case "day":
      return "day";
    case "week":
      return "week";
    case "month":
      return "30-day month";
    default:
      return null;
  }
}

export function formatCostMonthly(costPerSec: number): string {
  const monthly = costPerSec * SECONDS_PER_MONTH;
  if (monthly >= 1_000_000) return `$${(monthly / 1_000_000).toFixed(1)}M/mo`;
  if (monthly >= 1_000) return `$${Math.round(monthly).toLocaleString()}/mo`;
  return `$${monthly.toFixed(2)}/mo`;
}

export function calculateCurrentRps(cfg: LiveTraffic, elapsedSec: number): number {
  let rps: number;
  switch (cfg.pattern) {
    case "ramp": {
      const rampDur = cfg.rampDurationSec ?? 30;
      const maxRps = cfg.maxRps ?? cfg.baseRps * 5;
      const progress = Math.min(1, elapsedSec / rampDur);
      rps = cfg.baseRps + (maxRps - cfg.baseRps) * progress;
      break;
    }
    case "spike": {
      const spikeAt = cfg.spikeAtSec ?? 10;
      const spikeDur = cfg.spikeDurationSec ?? 5;
      const spikeRps = cfg.spikeRps ?? cfg.baseRps * 10;
      rps = elapsedSec >= spikeAt && elapsedSec < spikeAt + spikeDur ? spikeRps : cfg.baseRps;
      break;
    }
    case "wave": {
      const amp = cfg.waveAmplitude ?? cfg.baseRps * 0.5;
      const period = cfg.wavePeriodSec ?? 20;
      rps = cfg.baseRps + amp * Math.sin((2 * Math.PI * elapsedSec) / period);
      break;
    }
    default:
      rps = cfg.baseRps;
  }
  return Math.max(1, Math.round(rps));
}

export function sparklineSvg(data: number[], width = 56, height = 14, color = "#3b82f6"): string {
  if (data.length < 2) return "";
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 2) - 1;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return `<polyline fill="none" stroke="${color}" stroke-width="1.5" points="${points}"/>`;
}

type Graph = {
  nodes: Array<{
    id: string;
    serviceType: string;
    label: string;
    config?: Record<string, unknown>;
    position?: { x: number; y: number };
  }>;
  edges: Array<{ id?: string; source: string; target: string; label?: string }>;
};

export type InlineSimulationDeps = {
  getGraph: () => Graph;
  fetchBaseline: (graph: Graph, traffic: LiveTraffic) => Promise<SimNodeBaseline[]>;
  onNodeMetrics: (metrics: Map<string, NodeLiveDisplay>) => void;
  onState: (state: SimTickState) => void;
};

export class InlineSimulation {
  private deps: InlineSimulationDeps;
  private traffic: LiveTraffic = { baseRps: 1000, pattern: "constant" };
  private baselines: SimNodeBaseline[] = [];
  private histories = new Map<string, number[]>();
  private rafId: number | null = null;
  private lastFrameAt = 0;
  private frameAccumulator = 0;
  private tickCount = 0;
  private elapsedSec = 0;
  private running = false;
  private paused = false;
  private totalCostPerSec = 0;

  constructor(deps: InlineSimulationDeps) {
    this.deps = deps;
  }

  getTraffic(): LiveTraffic {
    return { ...this.traffic };
  }

  setTraffic(patch: Partial<LiveTraffic>) {
    const mode = patch.trafficInputMode ?? this.traffic.trafficInputMode ?? "rps";
    if (mode !== "rps") {
      patch = { ...patch, pattern: "constant" };
    }
    this.traffic = { ...this.traffic, ...patch };
    this.emit();
  }

  async refreshBaseline() {
    const graph = this.deps.getGraph();
    this.baselines = await this.deps.fetchBaseline(graph, this.traffic);
    const batchCost = this.baselines.reduce((s, n) => s + n.estimatedCost, 0);
    this.totalCostPerSec = batchCost / SIM_BASELINE_DURATION_SEC;
    this.emit();
  }

  async applyTrafficConfig(patch: Partial<LiveTraffic>, refetchBaseline = false) {
    // #region agent log
    fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
      body: JSON.stringify({
        sessionId: "d34ffa",
        runId: "sidebar-fix-1",
        hypothesisId: "H31",
        location: "inline-simulation.ts:applyTrafficConfig",
        message: "traffic config applied",
        data: {
          patch,
          refetchBaseline,
          running: this.running,
          paused: this.paused,
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion
    this.setTraffic(patch);
    if (refetchBaseline && this.running) {
      await this.refreshBaseline();
    }
  }

  isRunning() {
    return this.running;
  }

  isPaused() {
    return this.paused;
  }

  togglePause() {
    if (!this.running) return;
    if (this.paused) this.resume();
    else this.pause();
  }

  async start() {
    const graph = this.deps.getGraph();
    this.running = true;
    this.paused = false;
    this.elapsedSec = 0;
    this.tickCount = 0;
    this.emit();

    try {
      this.baselines = await this.deps.fetchBaseline(graph, this.traffic);
      const batchCost = this.baselines.reduce((s, n) => s + n.estimatedCost, 0);
      this.totalCostPerSec = batchCost / SIM_BASELINE_DURATION_SEC;
      this.histories.clear();
      for (const b of this.baselines) this.histories.set(b.nodeId, []);
      this.startLoop();
      this.emit();
    } catch (e) {
      this.running = false;
      this.stopLoop();
      this.emit();
      throw e;
    }
  }

  private startLoop() {
    this.stopLoop();
    const frame = (now: number) => {
      if (!this.running) return;
      if (this.lastFrameAt === 0) this.lastFrameAt = now;
      const dt = Math.min(0.25, (now - this.lastFrameAt) / 1000);
      this.lastFrameAt = now;
      if (!this.paused) {
        this.frameAccumulator += dt;
        while (this.frameAccumulator >= TICK_MS / 1000) {
          this.frameAccumulator -= TICK_MS / 1000;
          this.elapsedSec += TICK_MS / 1000;
          this.tickCount += 1;
          this.emit();
        }
      }
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  private stopLoop() {
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.lastFrameAt = 0;
    this.frameAccumulator = 0;
  }

  pause() {
    this.paused = true;
    this.emit();
    // #region agent log
    fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
      body: JSON.stringify({
        sessionId: "d34ffa",
        runId: "pause-fix-1",
        hypothesisId: "H28",
        location: "inline-simulation.ts:pause",
        message: "simulation paused",
        data: { elapsedSec: this.elapsedSec },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion
  }

  resume() {
    this.paused = false;
    if (this.running && this.rafId == null) this.startLoop();
    this.emit();
  }

  serialize(): PersistedSimSession | null {
    if (!this.running && this.baselines.length === 0) return null;
    const histories: Record<string, number[]> = {};
    for (const [id, hist] of this.histories) histories[id] = [...hist];
    const sidebarEl = document.getElementById("sim-sidebar");
    const sidebarOpen = sidebarEl?.style.display === "flex";
    return {
      traffic: { ...this.traffic },
      elapsedSec: this.elapsedSec,
      running: this.running,
      paused: this.paused,
      sidebarOpen,
      baselines: this.baselines.map((b) => ({ ...b })),
      totalCostPerSec: this.totalCostPerSec,
      histories,
    };
  }

  restore(session: PersistedSimSession) {
    this.stopLoop();
    this.traffic = { ...session.traffic };
    this.baselines = session.baselines.map((b) => ({ ...b }));
    this.totalCostPerSec = session.totalCostPerSec;
    this.elapsedSec = session.elapsedSec;
    this.running = session.running;
    this.paused = session.paused;
    this.tickCount = Math.round(session.elapsedSec * 10);
    this.histories = new Map(Object.entries(session.histories ?? {}));
    if (this.running && !this.paused) this.startLoop();
    this.emit();
  }

  stop() {
    this.stopLoop();
    this.running = false;
    this.paused = false;
    this.elapsedSec = 0;
    this.baselines = [];
    this.histories.clear();
    this.tickCount = 0;
    this.deps.onNodeMetrics(new Map());
    this.emit();
  }

  private emit() {
    const patternRps = calculateCurrentRps(this.traffic, this.elapsedSec);
    const currentRps = this.running
      ? liveRpsWithJitter(patternRps, this.elapsedSec, this.tickCount)
      : patternRps;
    const scale = this.running ? currentRps / Math.max(1, this.traffic.baseRps) : 1;
    const metrics = new Map<string, NodeLiveDisplay>();
    let alerts = 0;

    for (const b of this.baselines) {
      const inputRate = Math.round(b.inputRate * scale);
      const loadPercent = Math.min(100, Math.round(b.loadPercent * scale));
      const throttled = b.throttled || loadPercent >= 95;
      if (throttled) alerts += 1;
      const hist = this.histories.get(b.nodeId) ?? [];
      hist.push(inputRate);
      if (hist.length > 24) hist.shift();
      this.histories.set(b.nodeId, hist);
      const latencyNoise = Math.sin(this.elapsedSec * 4.1 + this.tickCount * 0.08) * 3;
      metrics.set(b.nodeId, {
        nodeId: b.nodeId,
        serviceName: b.serviceName,
        inputRate,
        latencyMs: Math.max(1, Math.round(b.latencyP50 * (0.85 + loadPercent / 200) + latencyNoise)),
        loadPercent,
        throttled,
        healthy: !throttled,
        rpsHistory: [...hist],
      });
    }

    const costJitter = 1 + Math.sin(this.elapsedSec * 2.3) * 0.008;
    const estCostPerMonth = this.totalCostPerSec * scale * SECONDS_PER_MONTH * costJitter;

    // #region agent log
    if (this.running && this.tickCount > 0 && this.tickCount % 20 === 0) {
      fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
        body: JSON.stringify({
          sessionId: "d34ffa",
          runId: "dynamic-fix-1",
          hypothesisId: "H17",
          location: "inline-simulation.ts:emit",
          message: "live tick emitted",
          data: { tickCount: this.tickCount, elapsedSec: this.elapsedSec, currentRps, estCostPerMonth },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
    }
    // #endregion

    this.deps.onNodeMetrics(metrics);
    this.deps.onState({
      running: this.running,
      paused: this.paused,
      elapsedSec: this.elapsedSec,
      currentRps,
      estCostPerMonth,
      alerts,
      traffic: { ...this.traffic },
    });
  }
}

export function createSimulationSidebarUi(
  sim: InlineSimulation,
  handlers: {
    onLayoutChange: (sidebarOpen: boolean) => void;
    onSessionChange?: () => void;
    onRecommendations?: () => Promise<void>;
  },
) {
  const sidebar = document.getElementById("sim-sidebar");
  const fab = document.getElementById("simulate-fab");
  const pauseFab = document.getElementById("sim-pause-fab");
  const closeBtn = document.getElementById("sim-close");
  const startBtn = document.getElementById("sim-start-btn");
  const pauseBtn = document.getElementById("sim-pause-btn");
  const stopBtn = document.getElementById("sim-stop-btn");
  const rpsSlider = document.getElementById("sim-rps-slider") as HTMLInputElement | null;
  const rpsLabel = document.getElementById("sim-rps-value");
  const reqMoLabel = document.getElementById("sim-req-mo");
  const toast = document.getElementById("sim-toast");
  const aiBtn = document.getElementById("sim-ai-btn");
  const patternBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-sim-pattern]"));
  const inputBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-sim-input]"));

  const periodRow = document.getElementById("sim-period-row");
  const periodLabelEl = document.getElementById("sim-period-label");
  const periodInput = document.getElementById("sim-period-input") as HTMLInputElement | null;
  const periodHint = document.getElementById("sim-period-hint");

  let paused = false;
  let trafficInputMode: TrafficInputMode = "rps";

  function trafficLocked() {
    return sim.isRunning() && !sim.isPaused();
  }

  function syncPeriodUi(mode: TrafficInputMode, traffic = sim.getTraffic()) {
    if (!periodRow) return;
    if (mode === "rps") {
      periodRow.style.display = "none";
      return;
    }
    periodRow.style.display = "block";
    if (periodLabelEl) periodLabelEl.textContent = `Total requests / ${periodLabel(mode) ?? mode}`;
    const seconds = secondsForTrafficVolumePeriod(mode);
    const total =
      traffic.periodTotalRequests ?? Math.max(1, Math.round(traffic.baseRps * seconds));
    if (periodInput) periodInput.value = String(total);
    if (periodHint) {
      periodHint.textContent = `≈ ${formatRps(traffic.baseRps)} steady RPS · ${formatReqPerMonth(traffic.baseRps).replace("~", "")} req/${mode === "month" ? "mo" : mode}`;
    }
  }

  function openSidebar() {
    if (sidebar) sidebar.style.display = "flex";
    handlers.onLayoutChange(true);
    if (!sim.isRunning()) {
      void sim.applyTrafficConfig({}, false);
    }
    handlers.onSessionChange?.();
  }

  function closeSidebar() {
    sim.stop();
    paused = false;
    if (sidebar) sidebar.style.display = "none";
    if (fab) fab.style.display = "flex";
    if (pauseFab) pauseFab.style.display = "none";
    if (toast) toast.style.display = "none";
    handlers.onLayoutChange(false);
    handlers.onSessionChange?.();
  }

  function syncReqMo(rps: number) {
    if (reqMoLabel) reqMoLabel.textContent = formatReqPerMonth(rps);
  }

  function updateControls(state: SimTickState) {
    paused = state.paused;
    trafficInputMode = state.traffic.trafficInputMode ?? "rps";
    const live = state.running && !state.paused;
    if (rpsLabel) {
      rpsLabel.textContent = live ? formatRps(state.currentRps) : formatRps(state.traffic.baseRps);
      rpsLabel.classList.toggle("sim-live-value", live);
    }
    syncReqMo(live ? state.currentRps : state.traffic.baseRps);
    const set = (id: string, text: string, pulse = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = text;
      el.classList.toggle("sim-live-value", pulse);
    };
    if (live) {
      set("sim-metric-rps", formatRps(state.currentRps), true);
      set("sim-metric-elapsed", `${state.elapsedSec.toFixed(1)}s`, true);
      set("sim-metric-cost", formatCostMonthly(state.estCostPerMonth / SECONDS_PER_MONTH), true);
      set("sim-metric-alerts", String(state.alerts), false);
    } else if (state.running && state.paused) {
      set("sim-metric-rps", formatRps(state.currentRps), false);
      set("sim-metric-elapsed", `${state.elapsedSec.toFixed(1)}s`, false);
      set("sim-metric-cost", formatCostMonthly(state.estCostPerMonth / SECONDS_PER_MONTH), false);
      set("sim-metric-alerts", String(state.alerts), false);
    } else {
      set("sim-metric-rps", "—", false);
      set("sim-metric-elapsed", "0s", false);
      set("sim-metric-cost", "—", false);
      set("sim-metric-alerts", "0", false);
    }

    const controls = document.getElementById("sim-run-controls");
    const runningControls = document.getElementById("sim-active-controls");
    const editHint = document.getElementById("sim-edit-hint");
    if (state.running) {
      if (controls) controls.style.display = "none";
      if (runningControls) runningControls.style.display = "flex";
      if (fab) fab.style.display = "none";
      if (pauseFab) {
        pauseFab.style.display = "flex";
        pauseFab.textContent = state.paused ? "▶ Resume" : "⏸ Pause";
      }
      if (pauseBtn) pauseBtn.textContent = state.paused ? "▶ Resume" : "⏸ Pause";
      if (editHint) editHint.style.display = state.paused ? "none" : "block";
      if (toast) {
        toast.style.display = "flex";
        toast.textContent = state.paused
          ? `Paused — ${state.traffic.pattern} at ${formatRps(state.traffic.baseRps)}`
          : `Running simulation — ${state.traffic.pattern} at ${formatRps(state.traffic.baseRps)}`;
      }
    } else {
      if (controls) controls.style.display = "flex";
      if (runningControls) runningControls.style.display = "none";
      if (fab) fab.style.display = "flex";
      if (pauseFab) pauseFab.style.display = "none";
      if (editHint) editHint.style.display = "none";
    }

    for (const btn of patternBtns) {
      const pattern = btn.dataset.simPattern as TrafficPattern;
      const volumeSteady = trafficInputMode !== "rps";
      const patternLocked = volumeSteady && pattern !== "constant";
      btn.classList.toggle("active", btn.dataset.simPattern === state.traffic.pattern);
      btn.classList.toggle("pattern-locked", patternLocked);
      btn.disabled = trafficLocked() || patternLocked;
    }
    for (const btn of inputBtns) {
      btn.classList.toggle("active", btn.dataset.simInput === trafficInputMode);
      btn.disabled = trafficLocked();
    }
    if (rpsSlider) {
      rpsSlider.disabled = trafficLocked();
      if (!trafficLocked()) {
        rpsSlider.value = String(rpsToSlider(state.traffic.baseRps));
      }
    }
    if (periodInput) periodInput.disabled = trafficLocked();
    syncPeriodUi(trafficInputMode, state.traffic);
    handlers.onSessionChange?.();
  }

  function renderNodeList(metrics: Map<string, NodeLiveDisplay>) {
    const list = document.getElementById("sim-node-list");
    if (!list) return;
    if (metrics.size === 0) {
      list.innerHTML = `<div class="sim-node-empty">Start simulation to see node metrics.</div>`;
      return;
    }
    list.innerHTML = Array.from(metrics.values())
      .sort((a, b) => b.loadPercent - a.loadPercent)
      .map((n) => {
        const badge = n.healthy ? "healthy" : "hot";
        const barW = Math.min(100, n.loadPercent);
        return (
          `<div class="sim-node-row">` +
          `<div class="sim-node-head"><span>${n.serviceName}</span><span class="sim-badge ${badge}">${badge}</span></div>` +
          `<div class="sim-node-stats"><span>${formatRps(n.inputRate)} RPS</span><span>${n.latencyMs}ms</span></div>` +
          `<div class="sim-node-bar-row"><div class="sim-node-bar"><div class="sim-node-bar-fill" style="width:${barW}%"></div></div><span class="sim-node-pct">${barW}%</span></div>` +
          `</div>`
        );
      })
      .join("");
  }

  function bindCanvasControl(el: HTMLElement | null, action: () => void) {
    if (!el) return;
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      action();
    });
  }

  bindCanvasControl(fab, () => {
    openSidebar();
  });

  bindCanvasControl(pauseFab, () => {
    // #region agent log
    fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
      body: JSON.stringify({
        sessionId: "d34ffa",
        runId: "pause-fix-1",
        hypothesisId: "H28",
        location: "inline-simulation.ts:pauseFab",
        message: "canvas pause fab activated",
        data: { wasPaused: sim.isPaused(), running: sim.isRunning() },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion
    sim.togglePause();
  });

  startBtn?.addEventListener("click", () => {
    openSidebar();
    void sim.start().catch((e) => {
      const list = document.getElementById("sim-node-list");
      if (list) list.textContent = e instanceof Error ? e.message : "Simulation failed";
    });
  });

  pauseBtn?.addEventListener("click", () => {
    sim.togglePause();
  });

  stopBtn?.addEventListener("click", () => closeSidebar());
  closeBtn?.addEventListener("click", () => closeSidebar());

  rpsSlider?.addEventListener("input", () => {
    if (trafficLocked()) return;
    const rps = sliderToRps(Number(rpsSlider.value));
    void sim.applyTrafficConfig(
      {
        baseRps: rps,
        trafficInputMode,
        periodTotalRequests: rps * SECONDS_PER_MONTH,
      },
      false,
    );
    if (rpsLabel) rpsLabel.textContent = formatRps(rps);
    syncReqMo(rps);
    syncPeriodUi(trafficInputMode);
  });

  rpsSlider?.addEventListener("change", () => {
    if (trafficLocked()) return;
    void sim.applyTrafficConfig({}, sim.isRunning());
  });

  for (const btn of patternBtns) {
    btn.addEventListener("click", () => {
      const pattern = btn.dataset.simPattern as TrafficPattern;
      if (!pattern || trafficLocked() || btn.disabled) return;
      // #region agent log
      fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
        body: JSON.stringify({
          sessionId: "d34ffa",
          runId: "sidebar-fix-1",
          hypothesisId: "H30",
          location: "inline-simulation.ts:patternBtn",
          message: "traffic pattern selected",
          data: { pattern, locked: trafficLocked() },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
      void sim.applyTrafficConfig({ pattern }, sim.isRunning());
    });
  }

  for (const btn of inputBtns) {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.simInput as TrafficInputMode;
      if (!mode || trafficLocked()) return;
      trafficInputMode = mode;
      const current = sim.getTraffic();
      const seconds = secondsForTrafficVolumePeriod(mode);
      const periodTotal = current.periodTotalRequests ?? current.baseRps * SECONDS_PER_MONTH;
      const baseRps = mode === "rps" ? current.baseRps : periodToBaseRps(mode, periodTotal);
      // #region agent log
      fetch("http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
        body: JSON.stringify({
          sessionId: "d34ffa",
          runId: "sidebar-fix-1",
          hypothesisId: "H30",
          location: "inline-simulation.ts:inputBtn",
          message: "traffic input mode selected",
          data: { mode, baseRps },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
      void sim.applyTrafficConfig(
        {
          trafficInputMode: mode,
          baseRps,
          periodTotalRequests: mode === "rps" ? baseRps * SECONDS_PER_MONTH : periodTotal,
          pattern: mode === "rps" ? current.pattern : "constant",
        },
        sim.isRunning(),
      );
    });
  }

  periodInput?.addEventListener("change", () => {
    if (trafficLocked() || trafficInputMode === "rps") return;
    const total = Math.max(1, Math.floor(Number(periodInput.value) || 0));
    const baseRps = periodToBaseRps(trafficInputMode, total);
    void sim.applyTrafficConfig(
      { periodTotalRequests: total, baseRps, pattern: "constant" },
      sim.isRunning(),
    );
  });

  aiBtn?.addEventListener("click", () => {
    if (!handlers.onRecommendations) return;
    aiBtn.textContent = "Loading…";
    aiBtn.setAttribute("disabled", "true");
    void handlers.onRecommendations().finally(() => {
      aiBtn.textContent = "✨ Get AI Recommendations";
      aiBtn.removeAttribute("disabled");
    });
  });

  return { openSidebar, closeSidebar, updateControls, renderNodeList };
}

function sliderToRps(val: number): number {
  const rps = Math.round(10 * 10 ** (val / 100));
  if (rps >= 10_000) return Math.round(rps / 1_000) * 1_000;
  if (rps >= 1_000) return Math.round(rps / 100) * 100;
  if (rps >= 100) return Math.round(rps / 10) * 10;
  return rps;
}

function rpsToSlider(rps: number): number {
  if (rps <= 10) return 0;
  return Math.min(700, Math.max(0, Math.round(100 * Math.log10(rps / 10))));
}
