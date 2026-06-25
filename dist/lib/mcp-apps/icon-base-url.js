/**
 * MCP App icon CDN resolution.
 *
 * Claude/Cursor MCP Apps run inside HTTPS sandboxes. HTTP loopback icon URLs
 * (e.g. http://localhost:3000/api/awsicon) are blocked as mixed content, so
 * we serve icons from the public Pinpole origin instead. Icons are static AWS
 * SVGs — identical across environments.
 */
export const PINPOLE_PUBLIC_ICON_BASE_URL = "https://app.pinpole.cloud/api/awsicon";
/** Plain-HTTP loopback origins cannot load inside HTTPS MCP App sandboxes. */
export function isSandboxUnsafeIconOrigin(origin) {
    try {
        const { protocol, hostname } = new URL(origin);
        if (protocol !== "http:")
            return false;
        const host = hostname.toLowerCase();
        return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
    }
    catch {
        return false;
    }
}
function normalizeIconBase(candidate) {
    const trimmed = candidate.trim().replace(/\/+$/, "");
    if (/\/api\/awsicon$/i.test(trimmed))
        return trimmed;
    return `${trimmed}/api/awsicon`;
}
/** Pick an icon base URL safe for inline MCP canvas rendering. */
export function sandboxSafeIconBaseUrl(candidate) {
    if (!candidate?.trim())
        return PINPOLE_PUBLIC_ICON_BASE_URL;
    const normalized = normalizeIconBase(candidate);
    try {
        const { origin } = new URL(normalized);
        if (isSandboxUnsafeIconOrigin(origin))
            return PINPOLE_PUBLIC_ICON_BASE_URL;
        return `${origin}/api/awsicon`;
    }
    catch {
        return PINPOLE_PUBLIC_ICON_BASE_URL;
    }
}
/** Resolve icon CDN for tool payloads from a Pinpole API base URL. */
export function mcpIconBaseUrl(_pinpoleBaseUrl) {
    // MCP inline canvas always loads icons from the public CDN (see icon-hydration.ts).
    return PINPOLE_PUBLIC_ICON_BASE_URL;
}
