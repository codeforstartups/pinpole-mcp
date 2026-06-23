# Directory submission checklist

Complete these steps before submitting Pinpole MCP to external directories.

## Pre-flight

- [ ] `npm test` passes (stdio smoke test)
- [ ] `node scripts/verify-mcp-oauth.mjs https://app.pinpole.cloud` passes (cloud-labs)
- [ ] MCP HTTP `/healthz` returns ok in production
- [ ] `POST /api/mcp/introspect` validates `pp_live_…` and `ppmcp_at_…` tokens
- [ ] `/.well-known/oauth-authorization-server` returns JSON (not login redirect)
- [ ] `POST https://app.pinpole.cloud/mcp` returns `401` (not 307/404)
- [ ] Claude custom connector: Settings → Connectors → `https://app.pinpole.cloud/mcp`
- [ ] Bolt custom connector: API key = `pp_live_…`
- [ ] Privacy policy at https://pinpole.cloud/privacy
- [ ] Setup docs in docs/connectors.md
- [ ] Test reviewer account with credits
- [ ] 512×512 connector icon

## Submit (in order)

1. **cursor.directory** — https://cursor.directory/plugins/new
2. **Claude plugin** — https://clau.de/plugin-directory-submission
3. **Claude Connectors Directory** — after OAuth E2E in production
4. **Cursor Marketplace** — https://cursor.com/marketplace/publish
