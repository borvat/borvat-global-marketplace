import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  sellerSummary,
  sellerQueue,
  sellerTransition,
  readTransition,
} from "../src/lib/seller-operations";
import { statusUpdate } from "../src/lib/order-privacy";

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const seller = id(1);
const time = "2026-12-01T10:06:08.321476Z";
const row = {
  id: id(2),
  order_id: id(3),
  seller_id: seller,
  title: "Lamp met klem",
  quantity: 2,
  price_cents: 2690,
  status: "processing",
  updated_at: time,
  tracking_carrier: null,
  tracking_code: null,
  email: "private@example.invalid",
  tracking_url: "https://private.example.invalid/",
  shipping_address: { phone: "private" },
};
const ship = {
  itemId: row.id,
  status: "shipped",
  expectedUpdatedAt: time,
  tracking: { carrier: "DHL", code: "JD0123456789012345" },
} as const;
const safe = (v: unknown) =>
  assert.doesNotMatch(
    JSON.stringify(v),
    /private|seller_id|shipping_address|@|email|profile|buyer_id|phone/i,
  );
function fixture(
  opts: {
    rows?: Record<string, unknown>[];
    role?: string;
    fail?: string;
    missingCount?: boolean;
    drop?: boolean;
    unscoped?: boolean;
    override?: Record<string, unknown>;
  } = {},
) {
  const http: { method: string; url: URL; body: Record<string, unknown> | null }[] = [];
  const items: Record<string, unknown>[] = opts.rows ?? [{ ...row }];
  const db = createClient<Database>("http://127.0.0.1:4148", "synthetic-only-fixture", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const u = new URL(String(url));
        assert.equal(u.origin, "http://127.0.0.1:4148");
        const p = u.searchParams,
          table = u.pathname.split("/").at(-1),
          method = init?.method ?? "GET";
        const body = init?.body ? JSON.parse(init.body as string) : null;
        http.push({ method, url: u, body });
        if (opts.fail === table)
          return Response.json({ message: "private diagnostic" }, { status: 400 });
        if (table === "user_roles")
          return Response.json([{ user_id: seller, role: opts.role ?? "seller" }]);
        const rows = items.filter((r) =>
          ["id", "status", "updated_at", "seller_id"].every(
            (k) => opts.unscoped || !p.has(k) || "eq." + r[k] === p.get(k),
          ),
        );
        if (method === "HEAD")
          return new Response(null, {
            headers: opts.missingCount ? {} : { "Content-Range": "*/1401" },
          });
        if (method === "PATCH") {
          assert.equal(table, "order_items");
          for (const r of rows)
            Object.assign(r, body, { updated_at: "2026-12-02T10:00:00Z" }, opts.override);
          if (opts.drop) return Response.json({ message: "private diagnostic" }, { status: 503 });
          return Response.json(rows);
        }
        assert.equal(table, "order_items");
        const start = Number(p.get("offset") ?? 0),
          limit = Number(p.get("limit") ?? 1000);
        const out = rows.slice(start, start + limit);
        return Response.json(out, {
          headers: opts.missingCount
            ? {}
            : {
                "Content-Range":
                  (out.length ? `${start}-${start + out.length - 1}` : "*") + "/" + rows.length,
              },
        });
      },
    },
  });
  return { db, http, items };
}
test("a merchant can only start preparation or record a shipment with a structured reference", () => {
  for (const bad of [{ status: "cancelled" }, { status: "delivered" }, { status: "shipped" }]) {
    assert.throws(() => statusUpdate({ itemId: row.id, ...bad } as never));
  }
  for (const change of [
    { expectedUpdatedAt: null },
    { expectedUpdatedAt: "2026-12-01" },
    { tracking: undefined },
    { status: "delivered" },
    { status: "cancelled" },
    { status: "processing" },
    { itemId: "bad" },
    { tracking_url: "https://example.invalid" },
    { tracking: { carrier: "PostNL", code: "0619273648" } },
  ]) {
    assert.throws(() => readTransition({ ...ship, ...change }));
  }
  assert.equal(
    readTransition({ ...ship, status: "processing", tracking: undefined }).status,
    "processing",
  );
});

test("use exact, scoped counts, never line value as sales, missing counts fail visibly", async () => {
  const { db, http } = fixture({ fail: "product_suggestions" });
  const summary = await sellerSummary(db, seller);
  assert.deepEqual(summary, { incoming: 1401, preparing: 1401, unavailable: 1401, pending: null });
  for (const r of http.slice(1)) {
    assert.equal(r.method, "HEAD");
    assert.equal(r.url.searchParams.get("select"), "id");
    assert.equal(r.url.searchParams.get("seller_id"), "eq." + seller);
  }
  const blank = await sellerSummary(fixture({ missingCount: true }).db, seller);
  assert.deepEqual(blank, { incoming: null, preparing: null, unavailable: null, pending: null });
});

test("page 2 keeps only owned fields, stable ordering and validated carrier destinations", async () => {
  const { db, http } = fixture({
    rows: Array.from({ length: 26 }, (_, i) => ({
      ...row,
      id: id(i + 2),
      tracking_code: "JD0123456789012345",
      tracking_carrier: "DHL",
      status: "shipped",
    })),
  });
  const result = await sellerQueue(db, seller, { page: 2, status: "shipped" });
  assert.equal(result.total, 26);
  assert.equal(result.lines.length, 6);
  assert.equal(result.lines[0].id, id(22));
  assert.equal(result.more, false);
  assert.match(result.lines[0].tracking_url ?? "", /^https:\/\/www\.dhl\.com\//);
  safe(result);
  const params = http.at(-1)!.url.searchParams;
  assert.equal(params.get("seller_id"), "eq." + seller);
  assert.equal(params.get("status"), "eq.shipped");
  assert.equal(params.get("order"), "updated_at.desc,id.asc");
  assert.equal(params.get("offset"), "20");
  assert.equal(params.get("limit"), "20");
  assert.doesNotMatch(params.get("select")!, /email|phone|tracking_url|shipping_address|buyer|\*/);
});

test("no account, invalid role, ownership drift, duplicate lines and stale filters never expose another seller", async () => {
  for (const role of ["buyer", "unknown"]) {
    const f = fixture({ role });
    await assert.rejects(sellerSummary(f.db, seller));
    await assert.rejects(sellerQueue(f.db, seller, {}));
    await assert.rejects(sellerTransition(f.db, seller, ship));
    assert.ok(f.http.every((r) => r.url.pathname.endsWith("/user_roles")));
  }
  for (const bad of [
    { seller_id: id(33) },
    { status: "unknown" },
    { quantity: -1 },
    { price_cents: 0.1 },
    { updated_at: "no" },
    { title: "private@example.invalid" },
  ]) {
    await assert.rejects(
      sellerQueue(fixture({ rows: [{ ...row, ...bad }], unscoped: true }).db, seller, {}),
    );
  }
  await assert.rejects(sellerQueue(fixture({ rows: [row, row] }).db, seller, {}));
  await assert.rejects(sellerQueue(fixture({ missingCount: true }).db, seller, {}));
  await assert.rejects(
    sellerQueue(fixture({ unscoped: true }).db, seller, { status: "cancelled" }),
  );
  await assert.rejects(sellerQueue(fixture().db, "", {}));
});

test("conditional update binds role, item, owner, prior status and exact microsecond version", async () => {
  const { db, http } = fixture();
  const sent = await sellerTransition(db, seller, ship);
  safe(sent);
  assert.equal(sent.status, "shipped");
  assert.equal(sent.changed, true);
  const patch = http.find((r) => r.method === "PATCH")!;
  for (const [k, v] of Object.entries({
    status: "processing",
    seller_id: seller,
    id: row.id,
    updated_at: time,
  }))
    assert.equal(patch.url.searchParams.get(k), "eq." + v);
  assert.deepEqual(patch.body, {
    status: "shipped",
    tracking_carrier: "DHL",
    tracking_code: ship.tracking.code,
    tracking_url: null,
  });
  const again = await sellerTransition(db, seller, ship);
  assert.equal(again.changed, false);
  const started = await sellerTransition(
    fixture({ rows: [{ ...row, status: "new" }] }).db,
    seller,
    { itemId: row.id, expectedUpdatedAt: time, status: "processing" },
  );
  assert.equal(started.status, "processing");
});

test("reconcile lost replies, reject stale or unconfirmed status and never write as a buyer", async () => {
  const f = fixture({ drop: true });
  const moved = await sellerTransition(f.db, seller, ship);
  assert.equal(moved.changed, false);
  assert.equal(moved.status, "shipped");
  assert.equal(f.http.filter((r) => r.method === "PATCH").length, 1);
  for (const bad of [
    { seller_id: id(22) },
    { status: "cancelled" },
    { status: "delivered" },
    { status: "new" },
    { updated_at: "2026-12-01T10:06:08.321477Z" },
    { status: "shipped", tracking_carrier: "DHL", tracking_code: "JD0000000000000" },
  ]) {
    const other = fixture({ rows: [{ ...row, ...bad }] });
    await assert.rejects(sellerTransition(other.db, seller, ship));
    assert.deepEqual(other.items, [{ ...row, ...bad }]);
  }
  for (const change of [
    { seller_id: id(22) },
    { tracking_code: "unexpected" },
    { status: "cancelled" },
    { updated_at: time },
    { updated_at: "2026-12-01T11:06:08.321476+01:00" },
    { updated_at: "2026-12-01T10:06:08.321475Z" },
  ]) {
    await assert.rejects(sellerTransition(fixture({ override: change }).db, seller, ship));
  }
});

test("find the displayed order prefix, full UUID or exact carrier code without mixing partial matches", async () => {
  const code = "JD0123456789012345";
  const f = fixture({ rows: [{ ...row, tracking_carrier: "DHL", tracking_code: code }] });
  for (const search of [
    { order_number: row.order_id.slice(0, 8).toUpperCase() },
    { order_number: row.order_id },
    { tracking_code: code },
  ]) {
    const result = await sellerQueue(f.db, seller, search);
    assert.equal(result.lines[0].id, row.id);
  }
  const params = f.http
    .filter((r) => r.url.pathname.endsWith("/order_items"))
    .map((r) => r.url.searchParams);
  assert.deepEqual(params[0].getAll("order_id"), [
    "gte.10000000-0000-0000-0000-000000000000",
    "lte.10000000-ffff-ffff-ffff-ffffffffffff",
  ]);
  assert.equal(params[1].get("order_id"), "eq." + row.order_id);
  assert.equal(params[2].get("tracking_code"), "eq." + code);
  for (const q of [
    { order_number: "***" },
    { tracking_code: "0619273648" },
    { tracking_code: "x@example.invalid" },
    { tracking_code: code, order_number: "10000000" },
  ]) {
    const missing = fixture();
    await assert.rejects(sellerQueue(missing.db, seller, q));
    assert.equal(missing.http.length, 0);
  }
  await assert.rejects(sellerQueue(f.db, seller, { order_number: "10000001" }));
});
