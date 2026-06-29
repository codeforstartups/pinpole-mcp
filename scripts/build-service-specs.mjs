#!/usr/bin/env node
/**
 * Bundle full service-config specs into the MCP package.
 *
 * `pinpole_get_service_spec` must return the detailed spec (sections/fields) for a
 * service. The source of truth lives in the cloud-labs repo under
 * `src/lib/service-config/providers/<provider>/<serviceId>.json`. Those files are NOT
 * shipped with this package, so the previous `process.cwd()`-relative lookup only
 * worked when the server happened to run from the cloud-labs checkout — otherwise it
 * returned `spec_not_found`.
 *
 * This script snapshots every provider spec into a single committed file
 * (`lib/data/service-specs.json`, mirrored into `dist/lib/data/`) keyed by
 * `{ [provider]: { [serviceId]: spec } }`, so the MCP is fully self-contained and the
 * lookup works regardless of the process working directory.
 *
 * It is safe to run when cloud-labs is not present: it logs and keeps the existing
 * committed snapshot instead of failing the build.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Logical provider -> on-disk directory name (note: GCP lives in a `gpc` folder).
const PROVIDER_DIRS = {
  aws: "aws",
  azure: "azure",
  gcp: "gpc",
  cloudflare: "cloudflare",
};

function resolveProvidersRoot() {
  const candidates = [
    process.env.PINPOLE_SERVICE_CONFIG_DIR,
    process.env.CLOUD_LABS_DIR &&
      join(process.env.CLOUD_LABS_DIR, "src", "lib", "service-config", "providers"),
    join(root, "..", "cloud-labs", "src", "lib", "service-config", "providers"),
    join(process.cwd(), "src", "lib", "service-config", "providers"),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? null;
}

function readProvider(providersRoot, dirName) {
  const dir = join(providersRoot, dirName);
  if (!existsSync(dir)) return {};
  const out = {};
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;
    const spec = JSON.parse(readFileSync(join(dir, file), "utf8"));
    const serviceId = spec.serviceId ?? file.replace(/\.json$/i, "");
    out[serviceId] = spec;
  }
  return out;
}

const providersRoot = resolveProvidersRoot();
const outFiles = [
  join(root, "lib", "data", "service-specs.json"),
  join(root, "dist", "lib", "data", "service-specs.json"),
];

if (!providersRoot) {
  console.warn(
    "[build-service-specs] cloud-labs service-config not found; keeping existing snapshot.\n" +
      "  Set CLOUD_LABS_DIR or PINPOLE_SERVICE_CONFIG_DIR to regenerate.",
  );
  process.exit(0);
}

const bundle = {};
let total = 0;
for (const [provider, dirName] of Object.entries(PROVIDER_DIRS)) {
  const specs = readProvider(providersRoot, dirName);
  bundle[provider] = specs;
  total += Object.keys(specs).length;
}

const json = JSON.stringify(bundle);
for (const outFile of outFiles) {
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, json);
}

console.log(
  `[build-service-specs] bundled ${total} specs across ${Object.keys(bundle).length} providers ` +
    `(${(json.length / 1024).toFixed(0)} KB) from ${providersRoot}`,
);
