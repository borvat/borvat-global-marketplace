// Real registered tool handlers and Supabase query builder, synthetic transport.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { toolHandlers } from "./mcp-test-loader.mjs";

const reads = [
  "analyze_catalog",
  "list_my_products",
  "detect_listing_problems",
  "analyze_inventory",
];
const names = [...reads, "create_product", "suggest_product_content"];
const tools = await toolHandlers(names);
const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner = id(1);
const time = "2026-12-01T10:06:08.321476Z";
const item = (index = 2, over = {}) => ({
  id: id(index),
  seller_id: owner,
  title: "Tafellamp zwart met klem",
  stock: 1,
  price_cents: 2690,
  description: "Ronde kap van metaal voor direct licht op je bureau.",
  image_url: "/demo/v6/p01-tafel.jpg",
  category_id: null,
  is_active: true,
  is_draft: false,
  updated_at: time,
  created_at: time,
  email: "private@example.invalid",
  internal_note: "sensitive diagnostic",
  ...over,
});
const clean = (r) =>
  assert.doesNotMatch(
    JSON.stringify(r),
    /private|sensitive|example\.invalid|@|internal_note|image_url|category_id|supplier|address|authorization/iu,
  );

function fixture(opts = {}) {
  const requests = [],
    rows = opts.rows ?? [item()];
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
        const req = { method, table, p, body, prefer: new Headers(init.headers).get("prefer") };
        requests.push(req);
        if (opts.fail === table)
          return Response.json({ message: "sensitive diagnostic" }, { status: 400 });
        if (method === "POST") {
          if (table === "products") {
            const row = item(3, { ...body, ...opts.override });
            if (opts.ackLost) {
              rows.push(row);
              return Response.json({ message: "sensitive diagnostic" }, { status: 500 });
            }
            return Response.json(p.get("select") === "*" ? row : [row]);
          }
          if (table === "record_product_suggestion_v1")
            return Response.json(opts.reply ?? { id: id(6), status: "pending", reused: false });
          return Response.json({ id: id(9), ...body });
        }
        assert.equal(table, "products");
        let read = rows;
        if (p.has("id")) {
          const f = p.get("id"),
            value = f.slice(3);
          read = read.filter((r) => (f.startsWith("gt.") ? r.id > value : r.id === value));
        }
        if (p.has("is_active")) read = read.filter((r) => r.is_active);
        if (p.has("is_draft")) read = read.filter((r) => !r.is_draft);
        if (p.has("stock")) read = read.filter((r) => r.stock <= 5);
        const from = Number(p.get("offset") ?? 0),
          limit = Number(p.get("limit") ?? 1000);
        const out = read.slice(from, from + Math.min(opts.cap ?? 1000, limit));
        const total = read.length + (opts.drift && requests.length > 1 ? 1 : 0);
        return Response.json(out, {
          headers: opts.badCount
            ? {}
            : {
                "Content-Range":
                  (out.length ? `${from}-${from + out.length - 1}` : "*") + "/" + total,
              },
        });
      },
    },
  });
  const ctx = {
    db,
    getToken: () => opts.token ?? "synthetic-token",
    getUserId: () => opts.owner ?? owner,
    isAuthenticated: () => opts.signed !== false,
    role: opts.role ?? "seller",
    audit: [],
  };
  return { requests, run: (n, q = {}) => tools[n].handler(q, ctx), audit: ctx.audit };
}

test("every catalogue operation requires a valid signed-in seller role and account", async () => {
  for (const n of names)
    for (const opts of [{ signed: false }, { role: "buyer" }, { owner: " " }, { token: "" }]) {
      const f = fixture(opts);
      assert.equal((await f.run(n)).isError, true, n);
      assert.equal(f.requests.length, 0, n);
    }
});
test("seller totals follow database caps across 1,031 listings and never average an empty set", async () => {
  const rows = Array.from({ length: 1031 }, (_, i) =>
    item(i + 2, {
      price_cents: 1000 + 2 * i,
      stock: i % 3,
      is_active: i % 5 !== 0,
      is_draft: i % 5 === 0,
      description: i === 1 ? "   " : "Echte houten kast met twee deuren en drie vakken.",
      image_url:
        i === 0
          ? "/images/products/drone.jpg"
          : i === 1
            ? "https://example.invalid/a.jpg"
            : "/demo/x.jpg",
    }),
  );
  const f = fixture({ rows, cap: 97 });
  const r = await f.run("analyze_catalog");
  clean([r, f.audit]);
  const output = r.structuredContent;
  assert.equal(output.total, 1031);
  assert.equal(output.active, 824);
  assert.equal(output.drafts, 207);
  assert.equal(output.avg_price_cents, 2030);
  assert.equal(output.out_of_stock, 344);
  assert.equal(output.no_image, 2);
  assert.equal(output.weak_description, 1);
  assert.ok(f.requests.length >= 11);
  for (const q of f.requests) {
    assert.equal(q.method, "GET");
    assert.equal(q.p.get("seller_id"), "eq." + owner);
    assert.equal(q.p.get("order"), "id.asc");
    assert.match(q.prefer, /count=exact/);
    assert.ok(Number(q.p.get("limit")) <= 250);
  }
  const empty = await fixture({ rows: [] }).run("analyze_catalog");
  assert.equal(empty.structuredContent.avg_price_cents, null);
});
test("no partial report on lost counts, changing pages, wrong seller, duplicate id or invalid prices", async () => {
  for (const o of [
    { drift: true, cap: 1, rows: [item(2), item(3)] },
    { badCount: true },
    { rows: [item(2), item(2)] },
    { rows: [item(2, { seller_id: id(7) })] },
    { rows: [item(2, { stock: -1 })] },
    { rows: [item(2, { price_cents: 0.1 })] },
  ]) {
    const r = await fixture(o).run("analyze_catalog");
    assert.equal(r.isError, true);
    assert.equal(r.structuredContent, undefined);
    clean(r);
  }
});
test("seller tools project only owned fields and exact 24-item pages", async () => {
  const rows = Array.from({ length: 30 }, (_, i) =>
    item(2 + i, { title: i === 24 ? "private@example.invalid" : "Licht", stock: 0 }),
  );
  for (const n of reads.slice(1)) {
    const f = fixture({ rows });
    const r = await f.run(n, { page: 2 });
    const data = r.structuredContent;
    clean([r, f.audit]);
    assert.equal(data.total, 30);
    assert.equal(data.page, 2);
    assert.equal(data.has_more, false);
    const records = data.products ?? data.problems ?? data.out_of_stock;
    assert.equal(records.length, 6);
    assert.equal(records[0].id, id(26));
    assert.equal(records[0].title, null);
    assert.equal(f.requests.length, 1);
    const p = f.requests[0].p;
    assert.equal(p.get("seller_id"), "eq." + owner);
    assert.equal(p.get("offset"), "24");
    assert.equal(p.get("limit"), "24");
    assert.match(p.get("order"), /id.asc$/);
    const first = await fixture({ rows }).run(n);
    assert.equal(first.structuredContent.has_more, true);
    const wrong = await fixture({ rows: [item(3, { seller_id: id(99) })] }).run(n);
    assert.equal(wrong.isError, true);
    for (const input of [{ page: -1 }, { page: 1.5 }, { seller_id: id(42) }]) {
      const f = fixture();
      assert.equal((await f.run(n, input)).isError, true);
      assert.equal(f.requests.length, 0);
    }
  }
});
test("stock view excludes paused products and drafts, listing checks match images the customer can see", async () => {
  const rows = [
    item(2, { stock: 0, image_url: "/images/products/smart-ring.jpg" }),
    item(3, { stock: 5 }),
    item(4, { stock: 6 }),
    item(5, { stock: 0, is_draft: true }),
    item(6, { stock: 0, is_active: false }),
  ];
  const f = fixture({ rows });
  const r = await f.run("analyze_inventory");
  assert.equal(r.structuredContent.total, 2);
  assert.deepEqual(
    r.structuredContent.out_of_stock.map((i) => i.id),
    [id(2)],
  );
  assert.deepEqual(
    r.structuredContent.low_stock.map((i) => i.id),
    [id(3)],
  );
  const q = f.requests[0].p;
  assert.equal(q.get("is_active"), "eq.true");
  assert.equal(q.get("is_draft"), "eq.false");
  const s = await f.run("detect_listing_problems");
  assert.deepEqual(
    s.structuredContent.problems.map(({ id, issues }) => [id, issues]),
    [[id(2), ["missing_image"]]],
  );
});
test("technical diagnostics stay out of responses and activity logs", async () => {
  for (const n of reads) {
    const f = fixture({ fail: "products" }),
      r = await f.run(n);
    assert.equal(r.isError, true);
    clean([r, f.audit]);
  }
});
test("the assistant never asks merchants to paste partner credentials or writes an import by title", () => {
  const registration = readFileSync(new URL("../src/lib/mcp/index.ts", import.meta.url), "utf8");
  assert.equal(
    /bol_configure|bol_import_products|bolConfigure|bolImportProducts/.test(registration),
    false,
  );
});

const draft = {
  title: "Lamp met klem",
  price_cents: 1295,
  stock: 4,
  description: "Zwart met snoer en schakelaar.",
};
test("a draft starts with a no-write preview and the same confirmed private fields survive a lost acknowledgement", async () => {
  const f = fixture({ ackLost: true });
  const preview = await f.run("create_product", draft);
  const check = preview.structuredContent;
  assert.equal(check.saved, false);
  assert.equal(f.requests.length, 0);
  assert.match(check.draft_id, /^[0-9a-f-]{36}$/);
  const confirm = {
    ...draft,
    draft_id: check.draft_id,
    review_key: check.review_key,
    save_draft: true,
  };
  for (const change of [
    { stock: 10 },
    { title: "Lamp met blauwe klem" },
    { review_key: "" },
    { draft_id: id(52) },
  ]) {
    const no = await f.run("create_product", { ...confirm, ...change });
    assert.equal(no.isError, true);
  }
  assert.equal(f.requests.length, 0);
  const saved = await f.run("create_product", confirm);
  assert.equal(saved.structuredContent?.saved, true);
  assert.equal(saved.structuredContent.product.id, check.draft_id);
  clean([preview, saved, f.audit]);
  assert.deepEqual(
    f.requests.map((r) => r.method),
    ["POST", "GET"],
  );
  const [request, lookup] = f.requests;
  assert.equal(request.table, "products");
  assert.equal(request.body.id, check.draft_id);
  assert.equal(request.body.seller_id, owner);
  assert.equal(request.body.is_draft, true);
  assert.equal(request.body.is_active, false);
  assert.equal(request.body.image_url, null);
  assert.notEqual(request.p.get("select"), "*");
  assert.equal(lookup.p.get("id"), "eq." + check.draft_id);
  assert.equal(lookup.p.get("seller_id"), "eq." + owner);
});
test("no publication, private text, foreign media, overflows or seller override in an assistant draft", async () => {
  for (const bad of [
    { stock: -1 },
    { stock: 1000000 },
    { stock: 2.5 },
    { price_cents: 100000000 },
    { price_cents: 0 },
    { price_cents: 1.55 },
    { is_active: true },
    { is_draft: false },
    { image_url: "https://example.invalid/a.jpg" },
    { seller_id: id(29) },
    { description: "Stuur je vraag naar private@example.invalid" },
    { title: "x".repeat(201) },
    { category_id: "unknown" },
    { save_draft: true },
  ]) {
    const f = fixture(),
      r = await f.run("create_product", { ...draft, ...bad });
    assert.equal(r.isError, true);
    assert.equal(f.requests.length, 0);
    clean(r);
  }
  for (const change of [
    { seller_id: id(29) },
    { price_cents: 400 },
    { is_active: true },
    { is_draft: false },
  ]) {
    const f = fixture({ override: change });
    const { draft_id, review_key } = (await f.run("create_product", draft)).structuredContent;
    const res = await f.run("create_product", { ...draft, draft_id, review_key, save_draft: true });
    assert.equal(res.isError, true);
    clean(res);
  }
});
const proposed = {
  product_id: id(2),
  suggestion_type: "title",
  suggested_value: "Tafellamp zwart met stevige klem",
  reasoning: "Klem verduidelijkt de uitvoering.",
};
const confirmSuggestion = { ...proposed, expected_updated_at: time, save_suggestion: true };
test("a text suggestion compares the owned version, saves only through the pending-draft RPC and never edits the listing", async () => {
  const f = fixture();
  const preview = await f.run("suggest_product_content", proposed);
  assert.equal(preview.structuredContent?.saved, false);
  assert.equal(preview.structuredContent?.listing_updated_at, time);
  assert.equal(preview.structuredContent?.current_value, item().title);
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0].method, "GET");
  const saved = await f.run("suggest_product_content", confirmSuggestion);
  assert.equal(saved.structuredContent?.saved, true);
  assert.equal(saved.structuredContent?.suggestion_id, id(6));
  assert.deepEqual(
    f.requests.map((r) => r.method),
    ["GET", "GET", "POST"],
  );
  for (const q of f.requests.slice(0, 2)) {
    assert.equal(q.p.get("seller_id"), "eq." + owner);
    assert.equal(q.p.get("id"), "eq." + id(2));
  }
  const { table, body } = f.requests.at(-1);
  assert.equal(table, "record_product_suggestion_v1");
  assert.deepEqual(body, {
    p_product_id: id(2),
    p_expected_version: time,
    p_kind: "title",
    p_before: { value: item().title },
    p_after: { value: proposed.suggested_value },
    p_note: proposed.reasoning,
  });
  clean([preview, saved, f.audit]);
  assert.doesNotMatch(JSON.stringify(f.audit), /klem/i);
});
test("no write with an unknown owner, changed version, side channel or empty change", async () => {
  for (const [opts, change] of [
    [{ rows: [item(2, { seller_id: id(9) })] }, {}],
    [{ fail: "products" }, {}],
    [{ rows: [item(2, { updated_at: "bad" })] }, {}],
    [{}, { expected_updated_at: "2026-12-01T10:06:08.321477Z" }],
    [{}, { expected_updated_at: undefined }],
    [{}, { suggested_value: item().title }],
    [{}, { suggested_value: "X".repeat(201) }],
    [{}, { suggestion_type: "price" }],
    [{}, { suggested_value: "Stuur een mail aan private@example.invalid" }],
    [{}, { reasoning: "Stuur een mail aan private@example.invalid" }],
  ]) {
    const f = fixture(opts);
    const r = await f.run("suggest_product_content", { ...confirmSuggestion, ...change });
    assert.equal(r.isError, true);
    assert.ok(f.requests.every((q) => q.method === "GET"));
    clean(r);
  }
  for (const opts of [
    { fail: "record_product_suggestion_v1" },
    { reply: { id: id(6), status: "accepted", reused: false } },
    { reply: { id: "?", status: "pending", reused: false } },
  ]) {
    const f = fixture(opts);
    const r = await f.run("suggest_product_content", confirmSuggestion);
    assert.equal(r.isError, true);
    clean(r);
    assert.ok(
      f.requests.every((q) =>
        q.table === "products" ? q.method === "GET" : q.table === "record_product_suggestion_v1",
      ),
    );
  }
});
