import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { sellerStatementPages } from "../../packages/commerce-server/seller-settlement.mjs";

export const origin = "http://127.0.0.1:4175";
export const path = "merchant-settlement-pages";
export const workspace = "x-borvat-test-workspace";
export async function register(f, options = {}) {
  const { s, a, provider } = f;
  const book = sellerStatementPages(s, options);
  const profile = {
    store: s,
    origin,
    payments: { provider, enableTestCapture: true },
    testMerchants: {
      scope: "test-merchant-desk-v1",
      statements: book,
      enabled: () => true,
    },
  };
  const send = async (
    token,
    route,
    {
      method = "GET",
      body = {},
      headers = {},
      base = origin,
      override = {},
    } = {},
  ) => {
    const r = await createCommerceHandler({ ...profile, ...override })(
      new Request(base + "/api/commerce/" + route, {
        method,
        headers: {
          "content-type": "application/json",
          origin: base,
          cookie:
            (base.startsWith("https") ? "__Host-" : "") +
            "borvat-test=" +
            token,
          ...headers,
        },
        ...(method !== "GET" && { body: JSON.stringify(body) }),
      }),
    );
    assert.equal(r.headers.get("cache-control"), "no-store");
    return r;
  };
  const bind = async (token) => {
    const r = await send(token, "session", {
      headers: { "x-borvat-test-bind": "workspace" },
    });
    assert.equal(r.status, 200);
    const label = r.headers.get(workspace);
    assert.match(label, /^[0-9a-f]{64}$/);
    return { [workspace]: label };
  };
  const headers = await bind(a);
  const call = async (body, { token = a, route = path, ...params } = {}) => {
    const begin = performance.now();
    const r = await send(token, route, {
      method: "POST",
      body,
      headers,
      ...params,
    });
    const text = await r.text();
    return {
      status: r.status,
      body: JSON.parse(text),
      bytes: Buffer.byteLength(text),
      ms: Math.round((performance.now() - begin) * 100) / 100,
    };
  };
  const ok = async (input, params) => {
    const reply = await call(input, params);
    assert.equal(reply.status, 200, reply.body.error);
    return reply;
  };
  return { headers, bind, call, ok, book };
}

// Independent reconstruction. The browser has its own strict parser and
// rechecks the cent arithmetic after validating all pages.
export async function assemble(ok) {
  const first = await ok({ action: "open" });
  const { scope, revision, sizes, asOf } = first.body;
  assert.equal(scope, "test-settlement-pages-v1");
  assert.match(revision, /^[0-9a-f]{64}$/);
  assert.equal(sizes.length, 5);
  const total = sizes.reduce((a, b) => a + b, 0);
  const rows = [];
  const metrics = [];
  const record = (r) => metrics.push({ ms: r.ms, bytes: r.bytes });
  let page = first;
  do {
    const block = page.body;
    assert.equal(block.action, "page");
    assert.equal(block.scope, scope);
    assert.equal(block.revision, revision);
    assert.ok(block.asOf >= asOf);
    assert.equal(block.offset, rows.length);
    assert.equal(block.rows.length, Math.min(100, total - rows.length));
    assert.ok(!("header" in block));
    rows.push(...block.rows);
    record(page);
    if (rows.length === total) break;
    page = await ok({ action: "page", revision, offset: rows.length });
  } while (rows.length < total);
  const done = await ok({ action: "finish", revision });
  record(done);
  const { header } = done.body;
  assert.equal(done.body.action, "finish");
  assert.equal(done.body.revision, revision);
  assert.ok(done.body.asOf >= asOf);
  assert.equal(
    revision,
    createHash("sha256")
      .update(JSON.stringify([scope, header, sizes, rows]))
      .digest("hex"),
  );
  const [tasks, deliveries, weeks, claims, transfers] = sizes.map((n) =>
    rows.splice(0, n),
  );
  assert.equal(rows.length, 0);
  const data = {
    name: header.name,
    tasks,
    summary: {
      ...header.summary,
      asOf: done.body.asOf,
      deliveries,
      weeks,
      claims,
      transfers,
    },
  };
  return { data, metrics, revision };
}
