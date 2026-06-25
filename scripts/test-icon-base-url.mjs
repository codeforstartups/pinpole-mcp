#!/usr/bin/env node
/**
 * Unit checks for MCP sandbox icon base URL resolution.
 */
import assert from "node:assert/strict";
import {
  PINPOLE_PUBLIC_ICON_BASE_URL,
  isSandboxUnsafeIconOrigin,
  mcpIconBaseUrl,
  sandboxSafeIconBaseUrl,
} from "../dist/lib/mcp-apps/icon-base-url.js";

assert.equal(PINPOLE_PUBLIC_ICON_BASE_URL, "https://app.pinpole.cloud/api/awsicon");

assert.equal(isSandboxUnsafeIconOrigin("http://localhost:3000"), true);
assert.equal(isSandboxUnsafeIconOrigin("http://127.0.0.1:3000"), true);
assert.equal(isSandboxUnsafeIconOrigin("http://[::1]:3000"), true);
assert.equal(isSandboxUnsafeIconOrigin("https://localhost:3000"), false);
assert.equal(isSandboxUnsafeIconOrigin("https://app.pinpole.cloud"), false);
assert.equal(isSandboxUnsafeIconOrigin("https://abcd.ngrok.io"), false);

assert.equal(
  mcpIconBaseUrl("http://localhost:3000"),
  PINPOLE_PUBLIC_ICON_BASE_URL,
);
assert.equal(
  mcpIconBaseUrl("http://localhost:3000/"),
  PINPOLE_PUBLIC_ICON_BASE_URL,
);
assert.equal(
  mcpIconBaseUrl("https://app.pinpole.cloud"),
  PINPOLE_PUBLIC_ICON_BASE_URL,
);
assert.equal(
  mcpIconBaseUrl("https://custom.pinpole.dev"),
  PINPOLE_PUBLIC_ICON_BASE_URL,
);

assert.equal(
  sandboxSafeIconBaseUrl("http://localhost:3000/api/awsicon"),
  PINPOLE_PUBLIC_ICON_BASE_URL,
);
assert.equal(
  sandboxSafeIconBaseUrl("https://app.pinpole.cloud/api/awsicon"),
  "https://app.pinpole.cloud/api/awsicon",
);
assert.equal(sandboxSafeIconBaseUrl(undefined), PINPOLE_PUBLIC_ICON_BASE_URL);

console.log("icon-base-url: ok");
