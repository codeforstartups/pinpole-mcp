/**
 * Fetches AWS icons via connectDomains (fetch) and inlines as data: URIs on SVG
 * <image> nodes. Claude/Cursor MCP sandboxes often block cross-origin href on
 * <image> even when resourceDomains whitelists the CDN.
 */
import { BUNDLED_ICON_DATA_URLS } from "./bundled-icon-data.generated.js";
import { PINPOLE_PUBLIC_ICON_BASE_URL } from "./icon-base-url.js";
import { awsIconKey, iconUrl } from "./service-icons.js";

const iconDataCache = new Map<string, string>();

function svgToDataUrl(svgText: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fallbackIconDataUrl(rawName: string): string {
  const cleaned = rawName.replace(/\.svg$/i, "").replace(/[_-]+/g, " ").trim();
  const words = cleaned.split(/\s+/g).filter(Boolean);
  const label = ((words[0]?.[0] ?? "?") + (words[1]?.[0] ?? "")).toUpperCase().slice(0, 2);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FF9900"/>
      <stop offset="1" stop-color="#EC7211"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#g)"/>
  <text x="32" y="38" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="20" fill="#111827">${escapeXml(label)}</text>
</svg>`;
  return svgToDataUrl(svg);
}

function applyImageHref(el: SVGImageElement, dataUrl: string) {
  el.setAttribute("href", dataUrl);
  el.setAttributeNS("http://www.w3.org/1999/xlink", "href", dataUrl);
}

function normalizeIconLookupKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\.svg$/i, "")
    .replace(/copy$/i, "")
    .replace(/[^a-z0-9]+/g, "");
}

function bundledDataUrl(iconKey: string): string | undefined {
  return BUNDLED_ICON_DATA_URLS[normalizeIconLookupKey(iconKey)];
}

async function resolveIconDataUrl(fetchUrl: string, serviceType?: string): Promise<string> {
  const cached = iconDataCache.get(fetchUrl);
  if (cached) return cached;

  const iconKey = awsIconKey(serviceType) ?? decodeURIComponent(fetchUrl.split("/").pop() ?? "");
  const embedded = bundledDataUrl(iconKey);
  if (embedded) {
    iconDataCache.set(fetchUrl, embedded);
    return embedded;
  }

  try {
    const res = await fetch(fetchUrl, { mode: "cors", credentials: "omit", cache: "force-cache" });
    if (res.ok) {
      const text = await res.text();
      const dataUrl = svgToDataUrl(text);
      iconDataCache.set(fetchUrl, dataUrl);
      return dataUrl;
    }
  } catch {
    // fall through to generated fallback
  }

  const dataUrl = fallbackIconDataUrl(iconKey);
  iconDataCache.set(fetchUrl, dataUrl);
  return dataUrl;
}

/** Load icon data URIs for all pending node images under root. */
export async function hydrateDiagramIcons(root: ParentNode): Promise<void> {
  const pending = root.querySelectorAll("image.pinpole-node-icon[data-icon-url]");
  if (pending.length === 0) return;

  await Promise.all(
    [...pending].map(async (node) => {
      const el = node as SVGImageElement;
      const fetchUrl = el.getAttribute("data-icon-url");
      const serviceType = el.getAttribute("data-service-type") ?? undefined;
      if (!fetchUrl) return;
      const dataUrl = await resolveIconDataUrl(fetchUrl, serviceType);
      applyImageHref(el, dataUrl);
      el.removeAttribute("data-icon-url");
      el.removeAttribute("data-service-type");
    }),
  );
}

/** Icon fetch URL — always the public CDN (sandbox-safe). */
export function nodeIconFetchUrl(serviceType?: string): string | undefined {
  return iconUrl(PINPOLE_PUBLIC_ICON_BASE_URL, serviceType);
}
