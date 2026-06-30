#!/usr/bin/env node
/**
 * One-off: copy a (draft) template's architecture directly into a workspace,
 * preserving boxNode/userNode/textNode types (apply endpoint only accepts
 * published templates).
 *
 * Usage: node scripts/apply-draft-template.mjs <templateId> <projectId> <workspaceId>
 */
import { PinpoleClient } from "../dist/lib/client.js";

const [templateId, projectId, workspaceId] = process.argv.slice(2);
if (!templateId || !projectId || !workspaceId) {
  console.error("Usage: node scripts/apply-draft-template.mjs <templateId> <projectId> <workspaceId>");
  process.exit(1);
}

const client = PinpoleClient.fromEnv();
if (!client.hasCredentials) {
  console.error("Set PINPOLE_API_TOKEN (admin) and PINPOLE_BASE_URL");
  process.exit(1);
}

const res = await client.getTemplate(templateId);
const template = res?.template ?? res;
const architecture = template?.architecture;
if (!architecture?.nodes) {
  console.error("Template has no architecture", JSON.stringify(res).slice(0, 400));
  process.exit(1);
}

await client.patchArchitecture(projectId, workspaceId, architecture);
console.log(
  JSON.stringify(
    { ok: true, nodes: architecture.nodes.length, edges: architecture.edges.length },
    null,
    2,
  ),
);
