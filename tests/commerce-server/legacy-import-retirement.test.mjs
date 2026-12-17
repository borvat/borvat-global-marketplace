import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { isProtectedPreviewPage as permits } from "../../packages/commerce-server/deployment-config.mjs";

test("the legacy seller credentials and live importer are absent from discovery and the tool bundle", () => {
  const app = new URL("../../apps/marketplace/", import.meta.url);
  const registry = readFileSync(new URL("src/lib/mcp/index.ts", app), "utf8");
  const manifest = JSON.parse(readFileSync(new URL(".lovable/mcp/manifest.json", app), "utf8"));
  const names = new Set(manifest.mcp.tools.map((tool) => tool.name));
  const sources = readdirSync(new URL("src/lib/mcp/tools", app));
  for (const name of ["bol_configure", "bol_import_products"]) {
    assert.equal(names.has(name), false, "tool discovery: " + name);
    assert.equal(sources.includes(name + ".ts"), false, "legacy handler: " + name);
  }
  assert.doesNotMatch(registry, /bolConfig|bolImport|bol_configure|bol_import_products/);
  assert.ok(names.has("search_products"));
  assert.ok(names.has("create_product_draft"));
  assert.match(registry, /createProductDraft/);
});

test("protected synthetic storefront proxies pages and assets, not the legacy MCP", () => {
  assert.equal(permits("/mcp", "GET"), false);
  assert.equal(permits("/.mcp/list-tools", "GET"), false);
  assert.equal(permits("/.well-known/oauth-protected-resource", "GET"), false);
  assert.equal(permits("/api/commerce/catalog", "GET"), false, "commerce has its own synthetic handler");
  assert.equal(permits("/account", "POST"), false);
  assert.equal(permits("/product/fixture", "GET"), true);
  assert.equal(permits("/assets/app.js", "HEAD"), true);
});
