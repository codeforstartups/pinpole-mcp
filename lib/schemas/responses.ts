import { PinpoleApiError } from "../client.js";

export function text(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function textAnd(data: unknown, structured: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: structured,
  };
}

export function linkResult(url: string, instructions: string, extra: Record<string, unknown> = {}) {
  const out = { url, instructions, ...extra };
  return textAnd(out, out);
}

export function errText(e: unknown) {
  const msg =
    e instanceof PinpoleApiError
      ? e.message
      : e instanceof Error
        ? e.message
        : String(e);
  return { content: [{ type: "text" as const, text: `Error: ${msg}` }], isError: true };
}
