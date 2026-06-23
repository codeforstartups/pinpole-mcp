/**
 * MCP App view: renders Pinpole architecture inline in Cursor chat (no nested iframe).
 * Bundled to a single HTML file by scripts/build-mcp-apps.mjs.
 */
import { App } from "@modelcontextprotocol/ext-apps/app-with-deps";

type ArchNode = {
  id: string;
  type?: string;
  position?: { x: number; y: number };
  data?: { serviceType?: string; label?: string };
};
type ArchEdge = { id: string; source: string; target: string; label?: string };
type Architecture = { nodes: ArchNode[]; edges: ArchEdge[] };

type CanvasPayload = {
  embedUrl?: string;
  message?: string;
  title?: string;
  architecture?: Architecture;
};

const NODE_W = 168;
const NODE_H = 56;
const PAD = 48;

function showStatus(text: string) {
  const status = document.getElementById("status");
  const wrap = document.getElementById("canvas-wrap");
  if (wrap) wrap.style.display = "none";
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

/** Simple left-to-right layout when positions are missing. */
function layoutNodes(nodes: ArchNode[]): Map<string, { x: number; y: number }> {
  const pos = new Map<string, { x: number; y: number }>();
  nodes.forEach((n, i) => {
    if (n.position && (n.position.x !== 0 || n.position.y !== 0)) {
      pos.set(n.id, n.position);
      return;
    }
    const col = Math.floor(i / 4);
    const row = i % 4;
    pos.set(n.id, { x: col * 260, y: row * 100 });
  });
  return pos;
}

function renderArchitecture(arch: Architecture, title?: string) {
  const status = document.getElementById("status");
  const wrap = document.getElementById("canvas-wrap");
  const svg = document.getElementById("diagram") as SVGSVGElement | null;
  const titleEl = document.getElementById("canvas-title");
  if (!wrap || !svg) return;

  const nodes = (arch.nodes ?? []).filter((n) => n.type !== "containerNode");
  const edges = arch.edges ?? [];

  if (status) status.style.display = "none";
  wrap.style.display = "block";
  if (titleEl) titleEl.textContent = title ?? "Pinpole architecture";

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
    maxY = Math.max(maxY, p.y + NODE_H);
  }
  const ox = PAD - minX;
  const oy = PAD - minY;
  const width = Math.max(320, maxX - minX + PAD * 2);
  const height = Math.max(240, maxY - minY + PAD * 2 + 28);

  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", "100%");
  svg.style.minHeight = `${height}px`;

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parts: string[] = [
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8"/></marker></defs>`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#fafafa"/>`,
  ];

  for (const e of edges) {
    const s = positions.get(e.source);
    const t = positions.get(e.target);
    if (!s || !t) continue;
    const x1 = s.x + ox + NODE_W;
    const y1 = s.y + oy + NODE_H / 2;
    const x2 = t.x + ox;
    const y2 = t.y + oy + NODE_H / 2;
    const mx = (x1 + x2) / 2;
    parts.push(
      `<path d="M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="#94a3b8" stroke-width="1.5" marker-end="url(#arrow)"/>`,
    );
    if (e.label) {
      parts.push(
        `<text x="${mx}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-size="10" fill="#6b7280">${escapeXml(e.label)}</text>`,
      );
    }
  }

  for (const n of nodes) {
    const p = positions.get(n.id) ?? { x: 0, y: 0 };
    const x = p.x + ox;
    const y = p.y + oy;
    const label = escapeXml(nodeLabel(n));
    const svc = nodeService(n);
    parts.push(
      `<g transform="translate(${x},${y})">` +
        `<rect width="${NODE_W}" height="${NODE_H}" rx="10" fill="#fff" stroke="#e5e7eb" stroke-width="1"/>` +
        `<rect width="4" height="${NODE_H}" rx="2" fill="#6366f1"/>` +
        `<text x="14" y="22" font-size="13" font-weight="600" fill="#111827">${label}</text>` +
        (svc
          ? `<text x="14" y="40" font-size="10" letter-spacing="0.4" fill="#6b7280">${escapeXml(svc.toUpperCase())}</text>`
          : "") +
        `</g>`,
    );
    void byId;
  }

  svg.innerHTML = parts.join("");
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

  if (payload.architecture?.nodes) {
    renderArchitecture(payload.architecture, payload.title);
    return;
  }

  if (payload.embedUrl) {
    const arch = await fetchArchitectureFromEmbed(payload.embedUrl);
    if (arch) {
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

const app = new App({ name: "pinpole-canvas", version: "1.0.0" }, {}, { autoResize: true });
app.ontoolresult = (result) => {
  void applyToolResult(result);
};
void app.connect().then(() => {
  const status = document.getElementById("status");
  if (status && status.style.display !== "none") {
    status.textContent = "Pinpole canvas ready — waiting for architecture…";
  }
});
