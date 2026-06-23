/**
 * MCP App shell for Pinpole simulation canvas.
 * Navigates the host iframe to the real Pinpole /embed/simulate page (top-level
 * document) so Next.js client JS runs — nested iframes are blocked in Cursor.
 */
import { App } from "@modelcontextprotocol/ext-apps/app-with-deps";

type SimulatePayload = {
  embedUrl?: string;
  title?: string;
  message?: string;
};

const EMBED_HEIGHT = 640;

const app = new App({ name: "pinpole-canvas-simulate", version: "1.0.0" }, {}, { autoResize: true });

function showStatus(text: string) {
  const el = document.getElementById("status");
  if (el) {
    el.textContent = text;
    el.style.display = "flex";
  }
}

function navigateToEmbed(embedUrl: string, title?: string) {
  const status = document.getElementById("status");
  if (status) status.style.display = "none";
  if (title) document.title = title;
  void app.sendSizeChanged({ height: EMBED_HEIGHT });
  window.location.replace(embedUrl);
}

async function applyToolResult(result: {
  structuredContent?: unknown;
  isError?: boolean;
  content?: { text?: string }[];
}) {
  if (result.isError) {
    const msg = result.content?.find((c) => c.text)?.text ?? "Simulation canvas failed to load.";
    showStatus(msg);
    return;
  }
  const payload = (result.structuredContent ?? {}) as SimulatePayload;
  if (payload.embedUrl) {
    navigateToEmbed(payload.embedUrl, payload.title);
    return;
  }
  showStatus(payload.message ?? "Waiting for Pinpole simulation canvas…");
}

app.ontoolresult = (result) => {
  void applyToolResult(result);
};

void app.connect().then(() => {
  const status = document.getElementById("status");
  if (status && status.style.display !== "none") {
    status.textContent = "Pinpole simulation canvas — loading…";
  }
});
