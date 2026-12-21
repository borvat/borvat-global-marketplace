import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { toolHandlers } from "./mcp-test-loader.mjs";
const tools = await toolHandlers(["list_my_orders", "update_order_status", "list_seller_orders"]);
const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const version = "2026-12-01T10:00:00.123456Z";
const person = id(1);
const record = {
  seller_id: person,
  status: "processing",
  order_id: id(4),
  id: id(2),
  price_cents: 1295,
  quantity: 2,
  title: "Bureau organizer",
  updated_at: version,
  processing_at: version,
  shipped_at: null,
  delivered_at: null,
  cancelled_at: null,
  tracking_code: "3SBORVAT123456",
  tracking_carrier: "PostNL",
  tracking_url: "https://private.example.invalid/",
  email: "private@example.invalid",
  shipping_address: { name: "private" },
};
const ship = {
  order_item_id: id(2),
  status: "shipped",
  expected_updated_at: version,
  tracking_carrier: "DHL",
  tracking_code: "JD0123456789012345",
};
function fixture(opts = {}) {
  const http = [],
    audit = [];
  const db = createClient("http://127.0.0.1:4148", "synthetic-only-fixture", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const u = new URL(String(url));
        assert.equal(u.origin, "http://127.0.0.1:4148");
        const p = u.searchParams,
          table = u.pathname.split("/").at(-1),
          method = init.method;
        const body = init.body ? JSON.parse(init.body) : null;
        http.push({ method, table, p, body });
        if (opts.fail === table)
          return Response.json({ message: "private diagnostic" }, { status: 400 });
        if (table === "user_roles")
          return Response.json([{ user_id: person, role: opts.role ?? "seller" }]);
        const rows =
          table === "orders"
            ? Array.from({ length: 23 }, (_, i) => ({
                id: id(31 + i),
                user_id: person,
                total_cents: 2590,
                created_at: version,
                status: "paid",
                email: "private@example.invalid",
                order_items: [{ ...record, order_id: id(31 + i), id: id(66 + i), ...opts.item }],
                ...opts.extra,
              }))
            : [{ ...record, ...opts.extra }];
        if (method === "PATCH") {
          assert.equal(table, "order_items");
          return Response.json([{ ...record, ...body, updated_at: "2026-12-04T10:00:00Z" }]);
        }
        const start = Number(p.get("offset") ?? 0);
        const all = p.has("id") ? rows.filter((r) => "eq." + r.id === p.get("id")) : rows;
        const out = all.slice(start, start + Number(p.get("limit") ?? 1000));
        return Response.json(out, {
          headers: opts.badCount
            ? {}
            : {
                "Content-Range":
                  (out.length ? `${start}-${start + out.length - 1}` : "*") + "/" + all.length,
              },
        });
      },
    },
  });
  const ctx = {
    db,
    getToken: () => opts.token ?? "synthetic-token",
    getUserId: () => opts.owner ?? person,
    isAuthenticated: () => opts.signed !== false,
    role: opts.role ?? "seller",
    audit,
  };
  return { http, audit, run: (n, q = {}) => tools[n].handler(q, ctx) };
}
function safe(obj) {
  assert.doesNotMatch(
    JSON.stringify(obj),
    /private|shipping_address|@|email|profile|buyer_id|phone|seller_id|user_id/i,
  );
}
test("all order tools authenticate first and seller tools refuse buyer accounts", async () => {
  for (const n of ["list_my_orders", "list_seller_orders", "update_order_status"]) {
    for (const opt of [
      { signed: false },
      { token: "" },
      { owner: " " },
      ...(n !== "list_my_orders" ? [{ role: "buyer" }] : []),
    ]) {
      const f = fixture(opt);
      assert.equal((await f.run(n, n === "update_order_status" ? ship : {})).isError, true);
      assert.equal(f.http.length, 0);
    }
  }
});
test("the buyer only sees a complete own page, without contact information or untrusted tracking links", async () => {
  const f = fixture({ role: "buyer" });
  const r = await f.run("list_my_orders", { page: 2 });
  safe([r, f.audit]);
  const d = r.structuredContent;
  assert.equal(d.page, 2);
  assert.equal(d.total, 23);
  assert.equal(d.has_more, false);
  assert.equal(d.orders.length, 3);
  assert.equal(d.orders[0].id, id(51));
  assert.equal(d.orders[0].order_items[0].tracking_url, "https://www.postnl.nl/tracktrace/");
  const p = f.http[0].p;
  assert.equal(p.get("user_id"), "eq." + person);
  assert.equal(p.get("offset"), "20");
  assert.equal(p.get("limit"), "20");
  assert.equal(p.get("order"), "created_at.desc,id.asc");
  assert.doesNotMatch(p.get("select"), /tracking_url|shipping_address|email|phone|\*/);
  const picked = await f.run("list_my_orders", { order_id: id(46) });
  assert.deepEqual(
    picked.structuredContent.orders.map((r) => r.id),
    [id(46)],
  );
});
test("no disclosure of rows with the wrong owner or order, incomplete counts or contact in a title", async () => {
  for (const opts of [
    { badCount: true },
    { extra: { user_id: id(44) } },
    { item: { order_id: id(45) } },
    { item: { title: "Stuur je vraag naar test@example.invalid" } },
    { item: { quantity: 0 } },
    { fail: "orders" },
  ]) {
    const f = fixture(opts);
    const r = await f.run("list_my_orders");
    assert.equal(r.isError, true);
    safe([r, f.audit]);
  }
});
test("seller's order tool uses the scoped projection, previews then conditionally writes one shipment", async () => {
  const f = fixture();
  const r = await f.run("list_seller_orders", { status: "processing" });
  assert.equal(r.structuredContent?.total, 1);
  safe(r);
  assert.equal(r.structuredContent.items[0].updated_at, version);
  const preview = await f.run("update_order_status", ship);
  assert.equal(preview.structuredContent?.saved, false);
  safe(preview);
  assert.ok(f.http.every((q) => q.method === "GET"));
  const save = await f.run("update_order_status", { ...ship, confirm_update: true });
  assert.equal(save.structuredContent?.item.status, "shipped");
  safe(save);
  safe(f.audit);
  assert.doesNotMatch(JSON.stringify(f.audit), /3SBORVAT|JD0123456789012345/);
  const [patch] = f.http.filter((q) => q.method === "PATCH");
  assert.equal(patch.p.get("updated_at"), "eq." + version);
  assert.equal(patch.p.get("status"), "eq.processing");
  assert.equal(patch.body.tracking_url, null);
  assert.ok(
    f.http.every(
      (q) =>
        q.table === "user_roles" ||
        (q.table === "order_items" && q.p.get("seller_id") === "eq." + person),
    ),
  );
});
test("a seller tool cannot confirm customer receipt, cancel orders, add a tracking link or silently ship", async () => {
  for (const change of [
    { status: "cancelled" },
    { status: "delivered" },
    { tracking_carrier: undefined },
    { tracking_code: undefined },
    { tracking_url: "https://example.invalid" },
    { expected_updated_at: undefined },
    { tracking_code: "0619273648" },
  ]) {
    const f = fixture();
    const r = await f.run("update_order_status", { ...ship, confirm_update: true, ...change });
    assert.equal(r.isError, true);
    assert.ok(f.http.every((q) => q.method === "GET"));
    safe(r);
  }
});
