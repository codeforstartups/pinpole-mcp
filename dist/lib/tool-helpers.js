export function resolveClient(clientOrFactory) {
    return typeof clientOrFactory === "function" ? clientOrFactory() : clientOrFactory;
}
const AUTH_REQUIRED_MSG = "Pinpole credentials required. Set PINPOLE_API_TOKEN (pp_live_… from Pinpole → Settings → Developer) " +
    "or authenticate via the remote MCP connector OAuth flow.";
export function requireCredentials(client) {
    if (!client.hasCredentials) {
        return { ok: false, message: AUTH_REQUIRED_MSG };
    }
    return { ok: true };
}
export function authErrorResult(message) {
    return {
        content: [{ type: "text", text: `Error: ${message}` }],
        isError: true,
    };
}
