/**
 * MCP App shell for Pinpole simulation canvas.
 * Embeds /embed/simulate in a sandboxed iframe (frameDomains) — top-level
 * navigation via location.replace leaves a zero-height panel in Cursor.
 */
import { App } from "@modelcontextprotocol/ext-apps/app-with-deps";

type SimulatePayload = {
  embedUrl?: string;
  title?: string;
  message?: string;
};

type ToolResult = {
  structuredContent?: unknown;
  isError?: boolean;
  content?: { text?: string }[];
};

const EMBED_HEIGHT = 640;
const DEBUG_ENDPOINT = "http://127.0.0.1:7917/ingest/a52db9ce-0329-413f-92e4-cbf6ffc3b0e4";

const app = new App({ name: "pinpole-canvas-simulate", version: "1.0.0" }, {}, { autoResize: true });

let connected = false;
let pendingResult: ToolResult | null = null;

// #region agent log
function debugLog(
  location: string,
  message: string,
  data: Record<string, unknown>,
  hypothesisId: string,
) {
  fetch(DEBUG_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "d34ffa" },
    body: JSON.stringify({
      sessionId: "d34ffa",
      runId: "post-fix-2",
      hypothesisId,
      location,
      message,
      data,
      timestamp: Date.now(),
    }),
  }).catch(() => {});
}
// #endregion

function showStatus(text: string) {
  const el = document.getElementById("status");
  const host = document.getElementById("embed-host");
  if (host) host.style.display = "none";
  if (el) {
    el.textContent = text;
    el.style.display = "flex";
  }
  void app.sendSizeChanged({ height: 120 });
}

function reportEmbedSize() {
  void app.sendSizeChanged({ height: EMBED_HEIGHT });
}

function mountEmbedIframe(embedUrl: string, title?: string) {
  const status = document.getElementById("status");
  const host = document.getElementById("embed-host");
  const frame = document.getElementById("embed-frame") as HTMLIFrameElement | null;

  // #region agent log
  debugLog(
    "canvas-simulate-view.ts:mountEmbedIframe",
    "mounting embed iframe",
    { embedHost: new URL(embedUrl).host, hasFrame: Boolean(frame), connected },
    "H6,H8",
  );
  // #endregion

  if (!host || !frame) {
    showStatus("Simulation canvas shell failed to initialize.");
    return;
  }

  if (status) status.style.display = "none";
  host.style.display = "block";
  if (title) document.title = title;

  frame.onload = () => {
    // #region agent log
    debugLog(
      "canvas-simulate-view.ts:frame.onload",
      "embed iframe loaded",
      { embedUrl: embedUrl.slice(0, 80) },
      "H6,H8",
    );
    // #endregion
    reportEmbedSize();
  };
  frame.onerror = () => {
    // #region agent log
    debugLog(
      "canvas-simulate-view.ts:frame.onerror",
      "embed iframe failed",
      { embedUrl: embedUrl.slice(0, 80) },
      "H6,H8",
    );
    // #endregion
    showStatus("Failed to load Pinpole simulation canvas. Use Open in Cursor from the tool text.");
  };

  reportEmbedSize();
  frame.src = embedUrl;
  window.setTimeout(reportEmbedSize, 250);
  window.setTimeout(reportEmbedSize, 1000);
}

async function applyToolResult(result: ToolResult) {
  // #region agent log
  const payload = (result.structuredContent ?? {}) as SimulatePayload;
  debugLog(
    "canvas-simulate-view.ts:applyToolResult",
    "tool result received",
    {
      connected,
      isError: Boolean(result.isError),
      hasEmbedUrl: Boolean(payload.embedUrl),
      hasStructuredContent: Boolean(result.structuredContent),
    },
    "H7",
  );
  // #endregion

  if (result.isError) {
    const msg = result.content?.find((c) => c.text)?.text ?? "Simulation canvas failed to load.";
    showStatus(msg);
    return;
  }

  if (payload.embedUrl) {
    mountEmbedIframe(payload.embedUrl, payload.title);
    return;
  }

  showStatus(payload.message ?? "Waiting for Pinpole simulation canvas…");
}

function handleToolResult(result: ToolResult) {
  if (!connected) {
    pendingResult = result;
    // #region agent log
    debugLog(
      "canvas-simulate-view.ts:handleToolResult",
      "queued tool result until connect",
      { hasEmbedUrl: Boolean((result.structuredContent as SimulatePayload | undefined)?.embedUrl) },
      "H7",
    );
    // #endregion
    return;
  }
  void applyToolResult(result);
}

app.ontoolresult = handleToolResult;

void app.connect().then(() => {
  connected = true;
  // #region agent log
  debugLog("canvas-simulate-view.ts:connect", "MCP app connected", {}, "H7");
  // #endregion
  const status = document.getElementById("status");
  if (status && status.style.display !== "none") {
    status.textContent = "Pinpole simulation canvas — loading…";
  }
  if (pendingResult) {
    const queued = pendingResult;
    pendingResult = null;
    void applyToolResult(queued);
  }
});
