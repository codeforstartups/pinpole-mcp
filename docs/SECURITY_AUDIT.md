# Pinpole MCP — Security Audit Guide

Step-by-step process before publishing to the [Official MCP Registry](https://registry.modelcontextprotocol.io/) or external directories.

The registry verifies **namespace ownership** and **metadata** — it does **not** audit your code. You run the audit.

---

## Quick run (automated)

```bash
cd pinpole-mcp
npm run audit:security

# Include production OAuth/MCP probes:
PINPOLE_APP_URL=https://app.pinpole.cloud \
PINPOLE_API_TOKEN=pp_live_… \
npm run audit:security
```

From **cloud-labs** (hosted `/mcp` + OAuth):

```bash
node scripts/verify-mcp-oauth.mjs https://app.pinpole.cloud
node scripts/verify-embed-public.mjs https://app.pinpole.cloud
```

---

## Phase 1 — Automated checks (≈15 min)

| Step | Command | Pass criteria |
|------|---------|---------------|
| 1.1 Dependencies | `npm audit` | 0 high/critical |
| 1.2 Local audit script | `npm run audit:security` | No FAIL lines |
| 1.3 Stdio smoke | `npm test` | 66 tools listed |
| 1.4 Tool parity | `npm run test:parity` | Matches `docs/PARITY.md` |
| 1.5 HTTP e2e (optional) | `PINPOLE_BASE_URL=… node scripts/e2e-http.mjs` | healthz + OAuth metadata |

---

## Phase 2 — Manifest / supply-chain (before registry publish)

1. Create `server.json` with `mcp-publisher init`
2. Pin **exact** npm version (no `latest` ranges)
3. Document secrets in `environmentVariables` with `isSecret: true`
4. Use **https** only for `remotes[].url`
5. Scan manifest:

```bash
# Install once: https://github.com/mizcausevic-dev/mcp-registry-risk-scanner
mcp-registry-risk-scanner server.json
```

Fix any **high** findings before `mcp-publisher publish`.

Add to `package.json`:

```json
"mcpName": "io.github.codeforstartups/pinpole"
```

Must match `server.json` `name` exactly.

---

## Phase 3 — Source code review (pinpole-mcp)

Review these files and confirm behavior:

| Area | Files | What to verify |
|------|-------|----------------|
| Auth | `lib/auth.ts`, `http-server.ts` | Bearer → introspection; 401 without token |
| Client | `lib/client.ts` | Token only from env; no logging of secrets |
| Dev bypass | `lib/client.ts`, `http-server.ts` | `PINPOLE_DEV_USER_ID` / dev header never in prod |
| Embed URLs | `lib/schemas/canvas.ts`, canvas tools | Short-lived tokens; scoped to workspace |
| Tools | `lib/tools/*` | Zod validation on inputs; no arbitrary URL fetch |
| MCP apps | `dist/mcp-apps/*.html` | No inline secrets; CSP-safe embed |

**Grep checks:**

```bash
rg -n "pp_live_|ppmcp_at_|BEGIN PRIVATE" --glob '!node_modules' --glob '!dist'
rg -n "PINPOLE_DEV_USER_ID|ALLOW_DEV" lib http-server.ts server.ts
```

---

## Phase 4 — Hosted backend review (cloud-labs)

Pinpole remote MCP (`https://app.pinpole.cloud/mcp`) is implemented in **cloud-labs**:

| Area | Location | What to verify |
|------|----------|----------------|
| OAuth RFC 8414/9728 | `src/lib/oauth/metadata.ts` | Issuer, PRM, resource URL |
| Token resolution | `src/lib/auth/resolveUserId.ts` | PAT + OAuth order |
| Introspection | `src/app/api/mcp/introspect/route.ts` | Only active tokens |
| MCP handler | `src/lib/mcp/httpHandler.ts` | Auth required; no login redirect |
| Public routes | `src/proxy.ts` | `/.well-known/*`, `/mcp` public |
| PAT storage | `src/lib/auth/personalAccessTokens.ts` | Hashed tokens, revocation |

```bash
cd ../cloud-labs
node scripts/verify-mcp-oauth.mjs https://app.pinpole.cloud
```

See also `cloud-labs/SECURITY.md` and `docs/MCP_DEPLOYMENT.md`.

---

## Phase 5 — MCP-specific threat model

Check each category:

### Credentials
- [ ] Tokens only via env / OAuth — never in repo or tool args logged to chat
- [ ] Users can revoke PATs in Pinpole Settings
- [ ] OAuth tokens scoped to `mcp` resource

### Transport
- [ ] Production uses HTTPS only (`app.pinpole.cloud`)
- [ ] `POST /mcp` without auth returns **401**, not 307 to `/login`
- [ ] HSTS on app (see `cloud-labs/next.config.ts`)

### Data egress
- [ ] Tool calls go only to `PINPOLE_BASE_URL` (document in `server.json`)
- [ ] No third-party analytics in MCP tool handlers

### Input validation
- [ ] Tool inputs validated with Zod schemas
- [ ] Deploy/export tools cannot exfiltrate unrelated user data

### Privilege
- [ ] MCP acts as the authenticated user only (no cross-tenant access)
- [ ] Dev header bypass disabled unless `ALLOW_DEV_USER_HEADER=1`

### Supply chain
- [ ] `@pinpole/mcp` published from tagged release
- [ ] `package-lock.json` committed; `npm ci` in CI

---

## Phase 6 — Optional deep audit (community tools)

1. **[mcpserver-audit](https://github.com/ModelContextProtocol-Security/mcpserver-audit)** — guided source review (CSA MCP Security)
2. **SonarQube / CodeQL** — static analysis on both repos
3. **Pen test** — OAuth flow, token replay, embed URL TTL

Document findings in a short audit memo (date, scope, tools, resolved issues).

---

## Phase 7 — Registry publish (after audit)

```bash
brew install mcp-publisher
mcp-publisher init          # edit server.json
npm publish                 # @pinpole/mcp must exist on npm first
mcp-publisher login github
mcp-publisher publish
curl "https://registry.modelcontextprotocol.io/v0/servers?search=pinpole"
```

---

## Phase 8 — Directory / customer evidence

For Cursor Marketplace, Claude Connectors, or enterprise buyers, attach:

- [ ] This audit checklist (completed)
- [ ] `docs/connectors.md` setup guide
- [ ] Privacy policy: https://pinpole.cloud/privacy
- [ ] `docs/DIRECTORY_SUBMISSIONS.md` pre-flight items
- [ ] Optional: `cloud-labs/SECURITY.md` data-handling summary

---

## Audit record template

```
Audit date:
Auditor:
Scope: pinpole-mcp @<version> + app.pinpole.cloud MCP/OAuth
Tools: npm audit, security-audit.mjs, verify-mcp-oauth.mjs, [others]

Findings:
  - [severity] description → fix / accepted risk

Sign-off: ready for registry publish [ ] / production [ ]
```
