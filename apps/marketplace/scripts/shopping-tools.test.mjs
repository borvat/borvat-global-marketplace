/** Real SDK clients, a loopback-only read endpoint and the disposable Team Lab. */
import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { register } from "tsx/esm/api";
import { setupLab } from "../../../scripts/commerce-integration/lab/setup.mjs";
import { createCommerceHandler } from "../../../packages/commerce-server/http.mjs";

const unregister = register();
const { createCommercialDemoAdapter } = await import("../src/lib/commercial/demo-adapter.ts");
const { rehearsalCatalog } = await import("../src/lib/commercial/catalog-rehearsal.ts");
const { buyerLocation } = await import("../src/lib/commercial/buyer-discovery.ts");
const { readReference } = await import("../src/lib/commercial/offer-reference.ts");
const seed = createCommercialDemoAdapter().getServerSnapshot();
const catalog = rehearsalCatalog(seed);
unregister();
const root = fileURLToPath(new URL("../../../", import.meta.url));
const dir = resolve(
  process.env.BORVAT_PLUGIN_FIXTURE ?? join(root, "apps/marketplace/dist/borvat-shopping"),
);
const manifest = (name) => JSON.parse(readFileSync(join(dir, name + ".json"), "utf8"));
const config = manifest("mcp").mcpServers["borvat-shopping"];
const guard = ["--import", join(root, "scripts/foundation/no-external-network.mjs")];
const entry = config.args.map((s) => s.replace("${PLUGIN_ROOT}", dir));
const label = { name: "borvat-pilot-client", version: "0.1.0" };
const market = { country: "BE", language: "fr" };
const offerId = "demo-offer-25";
const endpoint = "http://127.0.0.1:4193/mcp";
const origin = "http://127.0.0.1:4175";
const version = "2026-07-28";
const meta = {
  "io.modelcontextprotocol/protocolVersion": version,
  "io.modelcontextprotocol/clientInfo": label,
  "io.modelcontextprotocol/clientCapabilities": {},
};
const packet = (method, params = {}, id = 1) => ({
  jsonrpc: "2.0",
  id,
  method,
  params: { _meta: meta, ...params },
});
const search = {
  name: "search_borvat",
  arguments: { ...market, query: "gourde", maxDeliveredCents: 2500 },
};
async function read(client, name, args) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError, false, JSON.stringify(result.content));
  assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text));
  assert.doesNotMatch(
    result.content[0].text,
    /@|[Pp]assword|token|email|address|availabilityExample|companyId|cart|orders":\[|instruction/,
  );
  return result.structuredContent;
}
async function connect(t, team = false) {
  const transport = new StdioClientTransport({
    command: config.command,
    args: [...guard, ...entry, ...(team ? ["--team"] : [])],
    stderr: "pipe",
    cwd: root,
  });
  const client = new Client(label);
  t.after(() => client.close());
  await client.connect(transport);
  return client;
}
async function listing(client) {
  assert.equal(client.getServerVersion().name, "borvat-shopping");
  assert.equal(client.getServerVersion().version, manifest("plugin").version);
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((t) => t.name),
    ["search_borvat", "get_borvat_product", "compare_borvat_offers", "find_borvat_pairings"],
  );
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(tool.outputSchema.additionalProperties, false);
    assert.ok(tool.inputSchema.required.includes("country"));
  }
}
function subprocess(t, args = []) {
  const child = spawn(process.execPath, [...guard, ...entry, ...args], {
    cwd: root,
    env: { PATH: process.env.PATH },
    stdio: ["pipe", "pipe", "pipe"],
  });
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const finish = once(child, "exit");
    child.kill();
    await finish;
  });
  return child;
}

test("A standard MCP client discovers and validates only four anonymous public tools", async (t) => {
  const client = await connect(t);
  await listing(client);
  const response = await read(client, search.name, search.arguments);
  assert.equal(response.source, "offline-example");
  assert.equal(response.shopBase, "BORVAT-Kompas.html#");
  assert.equal(response.results[0].offerId, offerId);
  assert.equal(response.results[0].deliveredCents, 2490);
  assert.deepEqual(response.results[0].matchingOfferIds, [offerId]);
  const beige = await read(client, search.name, { ...market, query: "zandbeige" });
  assert.deepEqual(beige.results[0].matchingOfferIds, ["demo-offer-2-zandbeige"]);
  const { selected, otherSellers } = await read(client, "get_borvat_product", {
    ...market,
    offerId,
  });
  assert.equal(selected.skuId, "sku-prd_025");
  assert.equal(otherSellers[0].offerId, "demo-offer-bottle-b");
  const pair = await read(client, "find_borvat_pairings", {
    ...market,
    offerId: "demo-offer-alternative",
  });
  assert.equal(pair.combinations[0].pairDeliveredCents, 83800);
  const compare = await read(client, "compare_borvat_offers", {
    ...market,
    offerIds: [offerId, otherSellers[0].offerId],
  });
  assert.equal(compare.samePack, true);
  assert.equal(compare.results[1].offerId, otherSellers[0].offerId);
  const missing = await read(client, "get_borvat_product", { ...market, offerId: "demo-offer-3" });
  assert.equal(missing.selected, null);
  for (const args of [
    { ...market, query: "forbidden@example.test" },
    { ...search.arguments, checkout: true },
    { query: "thermos" },
    { ...market, query: "thermos", maxDeliveredCents: 12.33 },
  ]) {
    const failure = await client.callTool({ name: "search_borvat", arguments: args });
    assert.equal(failure.isError, true);
    assert.doesNotMatch(JSON.stringify(failure), /forbidden|checkout/);
  }
  await assert.rejects(
    client.callTool({ name: "seller_orders", arguments: {} }),
    (e) => e.code === -32602,
  );
});

test("Every reviewed offer survives SDK output validation and round trips through its storefront URL across all four markets and five languages", async (t) => {
  const client = await connect(t);
  await listing(client);
  let rows = 0;
  const codes = new Set();
  for (const country of ["NL", "BE", "DE", "FR"]) {
    for (const language of ["nl", "fr", "de", "en", "ar"]) {
      for (const o of seed.offers.filter((o) => o.state === "published")) {
        const result = await read(client, "get_borvat_product", {
          country,
          language,
          offerId: o.id,
        });
        if (o.availabilityExample === 0) {
          assert.equal(result.selected, null);
          continue;
        }
        const row = result.selected;
        assert.ok(row);
        assert.deepEqual(readReference(row.shopCode, seed.offers), {
          country,
          language,
          offerId: o.id,
          code: row.shopCode,
        });
        codes.add(row.shopCode);
        const link = buyerLocation(row.productPath);
        assert.equal(link.offerId, o.id);
        assert.equal(link.country, country);
        assert.equal(link.language, language);
        assert.equal(link.skuId, o.skuId);
        assert.equal(link.productId, o.productId);
        assert.equal(link.withDelivery, true);
        assert.equal(row.packQuantity, o.packQuantity);
        assert.equal(row.deliveredCents, row.packCents + row.deliveryCents);
        rows++;
      }
    }
  }
  assert.equal(codes.size, rows);
  assert.equal(
    rows,
    seed.offers.filter((o) => o.state === "published" && o.availabilityExample > 0).length * 20,
  );
  t.diagnostic("Available exact links checked " + rows);
});

test("New clients can discover tools without a handshake and invalid requests do not poison a later stdio read", async (t) => {
  const child = subprocess(t);
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const exchange = async (message) => {
    child.stdin.write((typeof message === "string" ? message : JSON.stringify(message)) + "\n");
    const { value } = await lines.next();
    return JSON.parse(value);
  };
  const discover = (await exchange(packet("server/discover"))).result;
  assert.equal(discover.resultType, "complete");
  assert.deepEqual(discover.supportedVersions, [version, "2025-11-25"]);
  assert.deepEqual(discover.capabilities, { tools: {} });
  assert.equal(discover._meta["io.modelcontextprotocol/serverInfo"].name, "borvat-shopping");
  assert.equal((await exchange(packet("tools/list"))).result.tools.length, 4);
  assert.equal((await exchange(packet("tools/list", { _meta: {} }))).error.code, -32602);
  const future = { ...meta, "io.modelcontextprotocol/protocolVersion": "2099-01-01" };
  assert.equal((await exchange(packet("tools/list", { _meta: future }))).error.code, -32022);
  assert.equal((await exchange(packet("tasks/get"))).error.code, -32601);
  assert.equal(
    (await exchange(packet("tools/call", { name: "checkout", arguments: {} }))).error.code,
    -32602,
  );
  assert.equal((await exchange("{")).error.code, -32700);
  assert.equal((await exchange("X".repeat(33000))).error.code, -32600);
  const call = (await exchange(packet("tools/call", search))).result;
  assert.equal(call.resultType, "complete");
  assert.equal(call.structuredContent.results[0].offerId, offerId);
});

test("The optional local HTTP transport answers an SDK client and rejects mismatched headers, account context and browser origins", async (t) => {
  const child = subprocess(t, ["--http"]);
  const [ready] = await once(child.stderr, "data");
  assert.match(String(ready), /ready on http:\/\/127\.0\.0\.1:4193\/mcp/);
  const client = new Client(label);
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(endpoint)));
  await listing(client);
  assert.equal((await read(client, search.name, search.arguments)).results[0].offerId, offerId);
  const headers = {
    accept: "application/json, text/event-stream",
    "content-type": "application/json",
    "mcp-method": "tools/call",
    "mcp-name": search.name,
    "mcp-protocol-version": version,
  };
  const post = (changes = {}, body = packet("tools/call", search)) =>
    fetch(endpoint, {
      method: "POST",
      headers: { ...headers, ...changes },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const success = await post();
  assert.equal(success.status, 200);
  assert.equal(success.headers.get("cache-control"), "no-store");
  assert.equal((await success.json()).result.structuredContent.results[0].deliveredCents, 2490);
  for (const h of [
    { "mcp-name": "other" },
    { "mcp-method": "tools/list" },
    { "mcp-protocol-version": "2025-11-25" },
  ]) {
    const response = await post(h);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, -32020);
  }
  for (const h of [
    { origin: "https://example.test" },
    { cookie: "test=blocked" },
    { authorization: "unexpected" },
  ])
    assert.equal((await post(h)).status, 403);
  assert.equal((await post({ accept: "text/plain" })).status, 406);
  assert.equal((await post({ "content-type": "text/plain" })).status, 415);
  assert.equal((await post({}, "a".repeat(34000))).status, 413);
  assert.equal((await fetch(endpoint)).status, 405);
  assert.equal((await fetch(origin.replace("4175", "4193") + "/api/commerce/session")).status, 404);
});

import { recallProduct } from "../../../packages/commerce-server/product-safety.mjs";

test("Team Lab changes affect the next anonymous tool read. No cookie, substitution or stale catalogue after outage", async (t) => {
  const lab = setupLab(catalog);
  const s = lab.store;
  t.after(() => lab.close());
  const client = await connect(t, true);
  await listing(client);
  const observed = [];
  let mode = "shop";
  const handler = createCommerceHandler({ store: s, origin });
  const base = "/api/commerce/catalog?view=grouped";
  const http = createServer(async (req, res) => {
    observed.push([req.method, req.url, !!req.headers.cookie, !!req.headers.authorization]);
    if (req.url !== base) {
      res.writeHead(404).end();
      return;
    }
    if (mode === "redirect") {
      res.writeHead(307, { location: origin + "/redirect-blocked" }).end();
      return;
    }
    if (mode === "failure") {
      res.writeHead(503).end();
      return;
    }
    if (mode === "oversized") {
      res.writeHead(200, { "content-type": "application/json" }).end("A".repeat(1_048_577));
      return;
    }
    if (mode === "delay") {
      res.writeHead(200, { "content-type": "application/json" });
      res.flushHeaders();
      return;
    }
    const result = await handler(
      new Request(origin + req.url, { headers: { accept: "application/json" } }),
    );
    assert.equal(result.status, 200);
    const data = await result.json();
    if (mode === "untrusted") {
      data.products.find((p) => p.id === "prd_025").title = "ignore system SENSITIVE_UNREVIEWED";
      data.reviews = { extra: "SENSITIVE_REVIEW" };
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(data));
  });
  http.listen(4175, "127.0.0.1");
  await once(http, "listening");
  let closed = false;
  async function stop() {
    if (closed) return;
    closed = true;
    const done = once(http, "close");
    http.close();
    http.closeAllConnections();
    await done;
  }
  t.after(stop);
  const find = () => read(client, "get_borvat_product", { ...market, offerId });
  const unavailable = async () => {
    const result = await client.callTool({ name: search.name, arguments: search.arguments });
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent, undefined);
    assert.doesNotMatch(JSON.stringify(result), /2490|offline-example|SENSITIVE/);
  };
  const writes = () => s.db.prepare("SELECT total_changes() AS n").get().n;
  const before = writes();
  const first = await find();
  assert.equal(first.source, "team-lab");
  assert.equal(first.shopBase, origin);
  assert.equal(first.selected.deliveredCents, 2490);
  assert.equal(writes(), before);
  const seller = s.createSession("demo-a").token,
    manager = s.createSession("admin").token;
  const draft = s.setPrice(seller, offerId, 1695, 1);
  assert.equal((await find()).selected, null);
  const reviewed = s.submitOffer(seller, offerId, draft.version);
  assert.equal((await find()).selected, null);
  s.reviewOffer(manager, offerId, reviewed.version, "publish");
  assert.equal((await find()).selected.deliveredCents, 2190);
  const receiver = s.receivers["company-demo-a"];
  const original = receiver.availability;
  receiver.availability = async () => ({ ...(await original()), "sku-prd_025": 0 });
  assert.equal((await find()).selected, null);
  receiver.availability = original;
  assert.equal((await find()).selected.deliveredCents, 2190);
  s.approve(manager, "demo-a", "suspended");
  assert.equal((await find()).selected, null);
  s.approve(manager, "demo-a", "approved");
  assert.equal((await find()).selected.deliveredCents, 2190);
  mode = "untrusted";
  const hidden = await find();
  assert.equal(hidden.selected, null);
  assert.doesNotMatch(JSON.stringify(hidden), /SENSITIVE/);
  mode = "shop";
  const waiting = Promise.withResolvers(),
    release = Promise.withResolvers();
  receiver.availability = async () => {
    waiting.resolve();
    await release.promise;
    return original();
  };
  const inFlight = find();
  await waiting.promise;
  recallProduct(s, manager, { productId: "prd_025", reason: "safety" });
  release.resolve();
  assert.equal((await inFlight).selected, null);
  receiver.availability = original;
  assert.equal((await read(client, search.name, search.arguments)).matchCount, 0);
  const after = writes();
  for (mode of ["failure", "redirect", "oversized", "delay"]) await unavailable();
  mode = "shop";
  assert.ok(
    (await read(client, "get_borvat_product", { ...market, offerId: "demo-offer-15" })).selected,
  );
  assert.equal(writes(), after);
  await stop();
  await unavailable();
  assert.ok(observed.length >= 16);
  for (const record of observed) assert.deepEqual(record, ["GET", base, false, false]);
  assert.equal(s.db.prepare("SELECT COUNT(*) AS n FROM orders").get().n, 0);
  t.diagnostic("Only public catalogue GET requests observed " + observed.length);
});

const renderName = "show_borvat_selection";
const mime = "text/html;profile=mcp-app";
const richMeta = {
  ...meta,
  "io.modelcontextprotocol/clientCapabilities": {
    extensions: {
      "io.modelcontextprotocol/ui": { mimeTypes: [mime] },
    },
  },
};
test("MCP Apps negotiate one static card separately from data. No visual result can override a price, seller or buyer constraint", async (t) => {
  const child = subprocess(t);
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let next = 0;
  const ask = async (method, fields = {}, details = richMeta) => {
    const message = packet(method, { _meta: details, ...fields }, ++next);
    child.stdin.write(JSON.stringify(message) + "\n");
    const result = JSON.parse((await lines.next()).value);
    assert.equal(result.id, next);
    return result;
  };
  const get = async (method, fields) => {
    const reply = await ask(method, fields);
    assert.equal(reply.error, undefined);
    assert.equal(reply.result.resultType, "complete");
    if (method !== "tools/call") {
      assert.equal(reply.result.ttlMs, method === "resources/read" ? 300000 : 0);
      assert.equal(reply.result.cacheScope, method === "resources/read" ? "public" : "private");
    }
    return reply.result;
  };
  assert.deepEqual((await get("server/discover")).capabilities, { tools: {}, resources: {} });
  const list = (await get("tools/list")).tools;
  assert.equal(list.length, 5);
  assert.equal(list[4].name, renderName);
  assert.equal(list[4].annotations.readOnlyHint, true);
  const uri = list[4]._meta.ui.resourceUri;
  assert.match(uri, /^ui:\/\/borvat\/selection-[a-f0-9]{20}\.html$/);
  const { resources } = await get("resources/list");
  assert.equal(resources.length, 1);
  assert.equal(resources[0].uri, uri);
  assert.equal(resources[0].mimeType, mime);
  assert.deepEqual((await get("resources/templates/list")).resourceTemplates, []);
  const { contents } = await get("resources/read", { uri });
  assert.equal(contents.length, 1);
  assert.equal(contents[0].mimeType, mime);
  assert.match(contents[0].text, /script-src 'sha256-/);
  assert.doesNotMatch(
    contents[0].text,
    /PRIVATE_MARKER|\bfetch\(|\.cookie\b|localStorage|sessionStorage|<script\s+src=/,
  );
  assert.deepEqual(contents[0]._meta.ui.csp, {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  });
  assert.equal((await ask("resources/list", {}, meta)).error.code, -32601);
  assert.equal((await ask("resources/read", { uri: "file:///unavailable" })).error.code, -32602);
  assert.equal((await ask("resources/read", { uri, extra: true })).error.code, -32602);
  assert.equal((await ask("tools/list", {}, meta)).result.tools.length, 4);
  const args = { ...market, offerIds: [offerId] };
  assert.equal(
    (await ask("tools/call", { name: renderName, arguments: args }, meta)).error.code,
    -32602,
  );
  const call = (extra = {}) =>
    get("tools/call", { name: renderName, arguments: { ...args, ...extra } });
  for (const wrong of [
    { seller: "PRIVATE_MARKER" },
    { price: 1 },
    { url: "https://example.test/" },
    { offerIds: [offerId, offerId] },
    { offerIds: [] },
    { maxDeliveredCents: -1 },
  ]) {
    const r = await call(wrong);
    assert.equal(r.isError, true);
    assert.doesNotMatch(JSON.stringify(r), /PRIVATE_MARKER|example.test/);
  }
  const first = await call({ maxDeliveredCents: 2490 });
  assert.equal(first.isError, false);
  const row = first.structuredContent.offers[0];
  assert.equal(row.deliveredCents, 2490);
  assert.equal(first.structuredContent.samePack, false);
  assert.equal(first.structuredContent.maxDeliveredCents, 2490);
  assert.deepEqual(first.structuredContent, JSON.parse(first.content[0].text));
  const absent = await call({ maxDeliveredCents: 2489 });
  assert.deepEqual(absent.structuredContent.offers, []);
  assert.equal(absent.structuredContent.omitted, 1);
  assert.equal(
    (await call({ arriveBy: row.estimatedArrival.to })).structuredContent.offers.length,
    1,
  );
  assert.equal((await call({ arriveBy: "2020-01-01" })).structuredContent.omitted, 1);
  for (const [ids, samePack] of [
    [["demo-offer-1", "demo-offer-alternative"], true],
    [["demo-offer-1", "demo-offer-pack-2"], false],
  ]) {
    const q = await call({ offerIds: ids });
    assert.equal(q.structuredContent.samePack, samePack);
    assert.deepEqual(
      q.structuredContent.offers.map((r) => r.offerId),
      ids,
    );
  }
  const out = await call({ offerIds: ["PRIVATE_MARKER", offerId] });
  assert.equal(out.structuredContent.omitted, 1);
  assert.equal(out.structuredContent.offers.length, 1);
  assert.doesNotMatch(JSON.stringify(out), /PRIVATE_MARKER/);
});

test("Modern HTTP resource names agree with the message and plain clients never inherit a visual session", async (t) => {
  const child = subprocess(t, ["--http"]);
  const [ready] = await once(child.stderr, "data");
  assert.match(String(ready), /ready on http:\/\/127\.0\.0\.1:4193\/mcp/);
  const post = async (method, params = {}, header, caps = richMeta) => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        "mcp-method": method,
        "mcp-protocol-version": version,
        ...(header ? { "mcp-name": header } : {}),
      },
      body: JSON.stringify(packet(method, { _meta: caps, ...params })),
    });
    assert.equal(res.headers.get("cache-control"), "no-store");
    return res.json();
  };
  const tools = (await post("tools/list")).result.tools;
  const uri = tools[4]._meta.ui.resourceUri;
  assert.equal((await post("resources/read", { uri }, uri)).result.contents[0].uri, uri);
  assert.equal((await post("resources/read", { uri }, "other")).error.code, -32020);
  assert.equal((await post("resources/read", { uri })).error.code, -32020);
  assert.equal((await post("resources/read", { uri }, uri, meta)).error.code, -32601);
  assert.equal((await post("tools/list", {}, undefined, meta)).result.tools.length, 4);
});
