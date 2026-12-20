// Load the registered signed-in tools, with only the auth, transport and audit
// bindings substituted. Each tool builds queries with the real Supabase SDK.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createClient } from "@supabase/supabase-js";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const names = [
  "get_product",
  "compare_products",
  "search_products",
  "get_shop_information",
  "get_recommendations",
];
const dir = fileURLToPath(new URL("../src/lib/mcp/tools/", import.meta.url));
const files = await build({
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
  metafile: true,
  stdin: {
    contents: [...names, "analyze_sales", "recommend_price"]
      .map((n) => `export {default as ${n}} from "./${n}.ts"`)
      .join(";\n"),
    resolveDir: dir,
    loader: "ts",
  },
  plugins: [
    {
      name: "in-memory",
      setup(host) {
        host.onResolve({ filter: /^(?:zod|@lovable.dev\/mcp-js)$/ }, ({ path }) => ({
          path: import.meta.resolve(path),
          external: true,
        }));
        host.onResolve({ filter: /^\.\.?\/(?:context|supabase)$/ }, () => ({
          path: "scope",
          namespace: "local",
        }));
        host.onLoad({ filter: /.*/, namespace: "local" }, () => ({
          contents: `
      export const supabaseForUser=ctx=>ctx.db;
      export const readMemory=async()=>{throw Error("unnecessary access to account preferences");};
      export const logAudit=async(ctx,...args)=>ctx.audit.push(args);
      export const requireRole=async(ctx,...roles)=>ctx.isAuthenticated()&&roles.includes(ctx.role)?ctx.role:null;
      export const ok=(text,structuredContent)=>({content:[{type:"text",text}],structuredContent});
      export const err=text=>({content:[{type:"text",text}],isError:true});
    `,
        }));
      },
    },
  ],
});
for (const f of Object.keys(files.metafile.inputs))
  assert.doesNotMatch(
    f,
    /integrations\/supabase|\.server\.|@supabase\/|mcp\/(context|supabase)\.ts/,
  );
const tools = await import(
  "data:text/javascript;base64," + Buffer.from(files.outputFiles[0].contents).toString("base64")
);
const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner = id(1),
  shop = id(2),
  a = id(3),
  b = id(4),
  cat = id(5);
const first = {
  id: a,
  title: "Pot",
  description: "Rond",
  seller_id: shop,
  price_cents: 1295,
  stock: 2,
  is_draft: false,
  is_active: true,
  category_id: cat,
  original_price_cents: 5000,
  rating: 4.5,
  review_count: 88,
  email: "private@example.invalid",
  contact: "never share",
  internal_flag: "private",
  specs: { address: "private" },
  gallery: ["https://private.invalid/a"],
};
const second = { ...first, id: b, title: "Vaas", price_cents: 2499 };
const profile = {
  id: shop,
  seller_shop_name: "Winkel Noord",
  full_name: "Private Person",
  email: "private@example.invalid",
};
const query = {
  get_product: { product_id: a },
  compare_products: { ids: [b, a] },
  search_products: { query: "Pot" },
  get_shop_information: { seller_id: shop },
  get_recommendations: {},
};

function fixture(opts = {}) {
  const requests = [];
  const db = createClient("http://127.0.0.1:4148", "synthetic-only-fixture", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const address = new URL(String(url));
        assert.equal(address.origin, "http://127.0.0.1:4148");
        const table = address.pathname.split("/").at(-1);
        const p = address.searchParams;
        const method = init.method;
        requests.push({
          table,
          p,
          method,
          ...(table === "product_suggestions" ? { insert: JSON.parse(init.body) } : {}),
        });
        if (opts.failure === table)
          return Response.json({ message: "private database diagnostic" }, { status: 400 });
        if (table === "product_suggestions") return Response.json({ id: id(91) });
        if (table === "seller_commerce_identities")
          return Response.json([{ seller_id: owner, commerce_seller_id: "shop-A", active: true }], {
            headers: { "Content-Range": "0-0/1" },
          });
        if (table === "seller_profitability_ledger") {
          const row = {
            id: "test-revenue",
            seller_id: owner,
            commerce_seller_id: "shop-A",
            order_id: "internal-order",
            offer_id: "o1",
            reel_id: null,
            product_id: a,
            entry_type: "revenue",
            amount_cents: 5000,
            currency: "EUR",
            vat_treatment: "included_in_revenue",
            confirmed_zero: false,
            source: "test",
            external_ref: "internal-posting",
            occurred_at: new Date(Date.now() - 86400000).toISOString(),
          };
          return Response.json([row], { headers: { "Content-Range": "0-0/1" } });
        }
        if (table === "orders")
          return Response.json(
            opts.orders ?? [
              {
                id: id(8),
                order_items: [
                  { product_id: a, status: "shipped" },
                  { product_id: id(9), status: "cancelled" },
                ],
              },
            ],
          );
        if (table === "profiles") return Response.json([opts.profile ?? profile]);
        if (table !== "products") return Response.json({ message: "wrong table" }, { status: 400 });
        if (method === "HEAD")
          return new Response(null, { headers: { "Content-Range": "*/" + (opts.count ?? 1400) } });
        const rows = opts.products ?? [first, second];
        const list = p.get("id")?.startsWith("eq.")
          ? rows.filter((r) => r.id === p.get("id").slice(3))
          : rows;
        return Response.json(list);
      },
    },
  });
  const ctx = {
    db,
    getToken: () => "test-value",
    getUserId: () => opts.owner ?? owner,
    isAuthenticated: () => opts.signed !== false,
    role: opts.role ?? "buyer",
    audit: [],
  };
  return { requests, run: (n, q = query[n]) => tools[n].handler(q, ctx), audit: ctx.audit };
}
function clean(result) {
  assert.doesNotMatch(
    JSON.stringify(result),
    /private|never share|@|review_count|original_price|shipping_address|internal_flag|gallery|rating":4/i,
  );
}
test("every registered catalogue handler rejects signed-out calls before data access", async () => {
  for (const n of names) {
    assert.equal(tools[n].name, n);
    const env = fixture({ signed: false });
    assert.equal((await env.run(n)).isError, true, n);
    assert.equal(env.requests.length, 0, n);
  }
});
test("exact product projection drops surplus columns, unattributed fields and seed reviews", async () => {
  const env = fixture();
  const reply = await env.run("get_product");
  clean(reply);
  assert.ok(!reply.isError);
  const card = reply.structuredContent.product;
  assert.equal(card.id, a);
  assert.equal(card.price_cents, 1295);
  assert.equal(card.seller_name, "Winkel Noord");
  assert.equal(card.currency, "EUR");
  assert.equal(card.delivered_price_cents, null);
  assert.equal(card.product_path, "/product/" + a);
  assert.equal(card.can_checkout, false);
  assert.equal(card.description, "Rond");
});
test("even a merchant or admin cannot surface a draft, malformed row or contact-bearing text in buyer tools", async () => {
  for (const change of [
    { is_draft: true },
    { is_active: false },
    { is_draft: null },
    { seller_id: "" },
    { price_cents: -1 },
    { stock: 1.75 },
    { title: "owner@example.invalid" },
  ]) {
    const f = fixture({ products: [{ ...first, ...change }], role: "admin" });
    assert.equal((await f.run("get_product")).isError, true, JSON.stringify(change));
  }
  for (const change of ["owner@example.invalid", "BORVAT", "<a>test</a>", null]) {
    const f = fixture({
      profile: { ...profile, seller_shop_name: change },
      products: [{ ...first, description: "Use admin@example.invalid" }],
    });
    const card = (await f.run("get_product")).structuredContent.product;
    assert.equal(card.seller_name, null);
    assert.equal(card.description, null);
  }
});
test("comparison preserves input order and refuses partial or repeated comparisons", async () => {
  const env = fixture();
  const response = await env.run("compare_products");
  clean(response);
  assert.deepEqual(
    response.structuredContent.products.map((r) => r.id),
    [b, a],
  );
  assert.ok((await env.run("compare_products", { ids: [a, a] })).isError);
  assert.ok((await fixture({ products: [first] }).run("compare_products")).isError);
  assert.ok(
    (await fixture({ products: [first, { ...second, is_active: false }] }).run("compare_products"))
      .isError,
  );
});
test("literal title search is bounded and keeps unavailable rows out of recommendations", async () => {
  const f = fixture({ products: [first, { ...second, is_draft: true }] });
  const result = await f.run("search_products", { query: "Pot%_x", limit: 8 });
  assert.deepEqual(
    result.structuredContent.products.map((r) => r.id),
    [a],
  );
  assert.equal(f.requests[0].p.get("title"), "ilike.%Pot\\%\\_x%");
  assert.equal(f.requests[0].p.get("limit"), "8");
  const empty = fixture();
  assert.ok((await empty.run("search_products", { query: "  " })).isError);
  assert.equal(empty.requests.length, 0);
});
test("shops use an exact count without enumerating every product or exposing an empty private profile", async () => {
  const f = fixture();
  const result = await f.run("get_shop_information");
  clean(result);
  assert.equal(result.structuredContent.shop.active_products, 1400);
  assert.equal(f.requests.find((r) => r.table === "products").method, "HEAD");
  assert.equal(f.requests.find((r) => r.table === "products").p.get("seller_id"), "eq." + shop);
  assert.ok((await fixture({ count: 0 }).run("get_shop_information")).isError);
});
test("recent categories come only from the user's orders and available, unpurchased alternatives", async () => {
  const f = fixture();
  const result = await f.run("get_recommendations");
  clean(result);
  const history = f.requests.find((r) => r.table === "orders");
  assert.equal(history.p.get("user_id"), "eq." + owner);
  assert.equal(history.p.get("limit"), "5");
  assert.equal(history.p.get("select"), "order_items(product_id,status)");
  assert.ok(!f.requests.some((r) => r.table === "order_items" || r.table === "agent_memory"));
  const references = f.requests.find((r) => r.table === "products" && r.p.has("id"));
  assert.equal(references.p.get("id"), "in.(" + a + ")");
  assert.deepEqual(
    result.structuredContent.recommendations.map((r) => r.id),
    [b],
  );
  assert.equal(result.structuredContent.based_on, "recent_categories");
  const fresh = fixture({ orders: [], products: [first, { ...second, stock: 0 }] });
  const simple = await fresh.run("get_recommendations");
  assert.equal(simple.structuredContent.based_on, "catalogue");
  assert.deepEqual(
    simple.structuredContent.recommendations.map((r) => r.id),
    [a],
  );
  assert.doesNotMatch(JSON.stringify(simple), /recent_orders|saved_preferences/);
});
test("all buyer catalogue reads use active non-draft filters and disclose no raw provider errors", async () => {
  for (const name of names) {
    const f = fixture();
    const result = await f.run(name);
    assert.ok(!result.isError, name);
    clean(result);
    for (const { table, p } of f.requests) {
      if (table === "products") {
        assert.equal(p.get("is_active"), "eq.true");
        assert.equal(p.get("is_draft"), "eq.false");
      }
      assert.doesNotMatch(
        p.get("select"),
        /\*|review_count|rating|original_price|full_name|address|email|tracking_url/,
      );
    }
    const failed = await fixture({ failure: "products" }).run(name);
    assert.ok(failed.isError);
    clean(failed);
  }
});
test("the seller tool reports recorded revenue by store and VAT basis without querying private buyer orders", async () => {
  const buyer = fixture();
  assert.ok((await buyer.run("analyze_sales", {})).isError);
  assert.equal(buyer.requests.length, 0);
  const env = fixture({ role: "seller" });
  const result = await env.run("analyze_sales", { days: 30 });
  assert.deepEqual(result.structuredContent.groups, [
    {
      shop: "shop-A",
      currency: "EUR",
      vat_treatment: "included_in_revenue",
      revenue_orders: 1,
      revenue_cents: 5000,
    },
  ]);
  assert.doesNotMatch(
    JSON.stringify(result),
    /internal-order|internal-posting|test-revenue|items_sold/,
  );
  assert.deepEqual(
    env.requests.map((r) => r.table),
    ["seller_commerce_identities", "seller_profitability_ledger"],
  );
  assert.ok(env.requests.every((r) => r.p.get("seller_id") === "eq." + owner));
  const denied = await fixture({ role: "seller", failure: "seller_profitability_ledger" }).run(
    "analyze_sales",
    {},
  );
  assert.ok(denied.isError);
  clean(denied);
});
test("the signed-in catalogue is distinct from anonymous shopping and its profile is truthful", () => {
  const registration = readFileSync(new URL("../src/lib/mcp/index.ts", import.meta.url), "utf8");
  assert.match(registration, /auth\.oauth\.issuer/);
  assert.doesNotMatch(registration, /Publiek \(iedereen\)|alles wordt gelogd/);
  assert.match(registration, /ingelogd/i);
});

const ownedListing = {
  ...first,
  seller_id: owner,
  price_cents: 2495,
  updated_at: "2026-12-01T12:15:12.123456Z",
};
const proposal = {
  product_id: a,
  purchase_cost_cents: 1000,
  shipping_cost_cents: 300,
  storage_cost_cents: 50,
  return_allowance_cents: 90,
  other_cost_cents: 30,
  marketplace_fee_pct: 10,
  fee_base: "gross",
  vat_pct: 21,
  minimum_margin_pct: 20,
};
const pricing = (extra = {}) => fixture({ role: "seller", products: [ownedListing], ...extra });
test("pricing refuses implicit VAT, fee base, shipping, storage or return assumptions", async () => {
  for (const name of Object.keys(proposal).filter((k) => k !== "product_id")) {
    const env = pricing();
    const res = await env.run("recommend_price", { ...proposal, [name]: undefined });
    assert.equal(res.isError, true, name);
    assert.deepEqual(res.structuredContent.missing_cost_data, [name]);
    assert.equal(env.requests.length, 0);
  }
  for (const val of [21.001, -1, Infinity, "21"]) {
    const env = pricing();
    assert.equal((await env.run("recommend_price", { ...proposal, vat_pct: val })).isError, true);
    assert.equal(env.requests.length, 0);
  }
});
test("a calculation reads one owned listing, never prices from the rest of the category", async () => {
  const env = pricing();
  const res = await env.run("recommend_price", proposal);
  assert.equal(res.structuredContent?.price_floor_cents, 2620);
  assert.equal(res.structuredContent?.current_profit_cents, 341);
  assert.equal(res.structuredContent?.current_margin_pct, 16.54);
  assert.equal(res.structuredContent?.saved, false);
  assert.equal(res.structuredContent?.suggestion_id, undefined);
  assert.equal(env.requests.length, 1);
  assert.equal(env.requests[0].p.get("seller_id"), "eq." + owner);
  assert.equal(env.requests[0].p.get("id"), "eq." + a);
  clean(res);
  const met = pricing({ products: [{ ...ownedListing, price_cents: 9999 }] });
  const keep = await met.run("recommend_price", {
    ...proposal,
    expected_updated_at: ownedListing.updated_at,
    save_suggestion: true,
    expected_price_cents: 9999,
  });
  assert.equal(keep.structuredContent.suggested_price_cents, 9999);
  assert.equal(keep.structuredContent.price_floor_cents, 2620);
  assert.equal(met.requests.length, 1);
});
test("pricing only records a deliberate version-bound draft with exact cents and no raw text", async () => {
  const env = pricing();
  const res = await env.run("recommend_price", {
    ...proposal,
    fee_base: "net",
    expected_price_cents: 2495,
    expected_updated_at: ownedListing.updated_at,
    save_suggestion: true,
  });
  assert.equal(res.structuredContent?.suggestion_id, id(91));
  assert.equal(res.structuredContent?.saved, true);
  assert.deepEqual(
    env.requests.map((r) => [r.table, r.method]),
    [
      ["products", "GET"],
      ["product_suggestions", "POST"],
    ],
  );
  const { insert, p } = env.requests[1];
  assert.equal(p.get("select"), "id");
  assert.equal(insert.suggested_value.price_cents, 2541);
  assert.equal(insert.current_value.price_cents, 2495);
  assert.equal(insert.current_value.scenario.feeBase, "net");
  assert.equal(insert.product_updated_at_at_suggestion, ownedListing.updated_at);
  assert.equal(insert.seller_id, owner);
  assert.doesNotMatch(
    JSON.stringify(env.audit),
    /purchase|storage|return_allowance|1000|2495|2541/,
  );
  clean(res);
});
test("no write for another owner, buyer, malformed snapshot or changed price", async () => {
  for (const [options, modify] of [
    [{ signed: false }, {}],
    [{ role: "buyer" }, {}],
    [{ products: [first] }, {}],
    [{ products: [{ ...ownedListing, updated_at: null }] }, {}],
    [{}, { expected_price_cents: 2400 }],
    [{}, { expected_updated_at: "2026-12-01T12:15:12.123457Z" }],
    [{}, { expected_updated_at: undefined }],
    [{}, { expected_price_cents: undefined }],
    [{}, { minimum_margin_pct: 90 }],
    [{}, { purchase_cost_cents: 1.999 }],
    [{}, { fee_base: "guess" }],
  ]) {
    const env = pricing(options);
    const res = await env.run("recommend_price", {
      ...proposal,
      expected_updated_at: ownedListing.updated_at,
      save_suggestion: true,
      expected_price_cents: 2495,
      ...modify,
    });
    assert.equal(res.isError, true, JSON.stringify([options, modify]));
    assert.ok(!env.requests.some((r) => r.method === "POST"));
    clean(res);
  }
  const dbFailure = pricing({ failure: "product_suggestions" });
  const res = await dbFailure.run("recommend_price", {
    ...proposal,
    expected_updated_at: ownedListing.updated_at,
    save_suggestion: true,
    expected_price_cents: 2495,
  });
  assert.equal(res.isError, true);
  clean(res);
});
