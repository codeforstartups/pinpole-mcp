import { PinpoleClient } from "./client.js";
/** Validate a Bearer token against Pinpole's introspection endpoint. */
export async function introspectToken(baseUrl, token) {
    const url = `${baseUrl.replace(/\/+$/, "")}/api/mcp/introspect`;
    let res;
    try {
        res = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ token }),
        });
    }
    catch (e) {
        throw new Error(`Token introspection failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!res.ok) {
        return { active: false };
    }
    return (await res.json());
}
export function clientFromBearer(baseUrl, token) {
    return new PinpoleClient({ baseUrl, token });
}
