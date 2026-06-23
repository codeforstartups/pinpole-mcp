import { PinpoleClient } from "./client.js";

export type IntrospectResult = {
  active: boolean;
  sub?: string;
  scope?: string;
};

/** Validate a Bearer token against Pinpole's introspection endpoint. */
export async function introspectToken(
  baseUrl: string,
  token: string,
): Promise<IntrospectResult> {
  const url = `${baseUrl.replace(/\/+$/, "")}/api/mcp/introspect`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ token }),
    });
  } catch (e) {
    throw new Error(
      `Token introspection failed: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  if (!res.ok) {
    return { active: false };
  }
  return (await res.json()) as IntrospectResult;
}

export function clientFromBearer(baseUrl: string, token: string): PinpoleClient {
  return new PinpoleClient({ baseUrl, token });
}
