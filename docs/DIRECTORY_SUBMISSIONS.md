# Directory submission checklist

Complete these steps before submitting Pinpole MCP to external directories.

## Pre-flight

- [ ] `npm test` passes (stdio smoke test)
- [ ] MCP HTTP `/healthz` returns ok in production
- [ ] `POST /api/mcp/introspect` validates `pp_live_…` tokens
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
