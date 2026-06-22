import { PinpoleApiError } from "../client.js";
export function text(data) {
    return {
        content: [
            {
                type: "text",
                text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
            },
        ],
    };
}
export function textAnd(data, structured) {
    return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        structuredContent: structured,
    };
}
export function linkResult(url, instructions, extra = {}) {
    const out = { url, instructions, ...extra };
    return textAnd(out, out);
}
export function errText(e) {
    const msg = e instanceof PinpoleApiError
        ? e.message
        : e instanceof Error
            ? e.message
            : String(e);
    return { content: [{ type: "text", text: `Error: ${msg}` }], isError: true };
}
