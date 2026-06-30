#!/usr/bin/env node
/**
 * Manual smoke helper for pinpole_create_template_from_image.
 *
 * Usage:
 *   node scripts/test-create-template-from-image.mjs /path/to/architecture.png "AI SaaS AWS"
 *
 * Requires PINPOLE_BASE_URL, PINPOLE_API_TOKEN (admin) in env.
 */
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { PinpoleClient } from "../dist/lib/client.js";

const imagePath = process.argv[2];
const title = process.argv[3] || "Architecture from image";

if (!imagePath) {
  console.error("Usage: node scripts/test-create-template-from-image.mjs <image-path> [title]");
  process.exit(1);
}

const ext = extname(imagePath).toLowerCase();
const mimeType =
  ext === ".jpg" || ext === ".jpeg"
    ? "image/jpeg"
    : ext === ".webp"
      ? "image/webp"
      : "image/png";

const bytes = readFileSync(imagePath);
const imageBase64 = bytes.toString("base64");
const slug = basename(imagePath, ext).replace(/[^a-z0-9-]/gi, "-").toLowerCase();

const client = PinpoleClient.fromEnv();
if (!client.hasCredentials) {
  console.error("Set PINPOLE_API_TOKEN (admin) and PINPOLE_BASE_URL");
  process.exit(1);
}

const out = await client.createTemplateFromImage({
  imageBase64,
  mimeType,
  title,
  slug,
  provider: "aws",
  status: "draft",
  useImageAsPreview: true,
  prompt: "Create a template matching this reference architecture diagram as closely as possible.",
});

console.log(JSON.stringify(out, null, 2));
