import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import {
  browsePage,
  criteria,
  loadCategories,
  comparison,
  selectForCompare,
  featureRows,
  type Choice,
} from "../src/lib/catalog/browse";

const rows = Array.from({ length: 57 }, (_, i) => ({
  id: "p-" + i,
  price_cents: 1295 + i,
  stock: 5,
  title: "Lamp " + i,
  seller_id: i % 2 ? "s-a" : "s-b",
  is_active: true,
  is_draft: false,
  category_id: "c-1",
  brand: "Test",
  image_url: null,
  specs: {
    Materiaal: i % 2 ? "Katoen" : "Metaal",
    Kleur: "Blauw",
    Private: "contact@example.invalid",
    nested: ["test"],
    Bezorging: "morgen",
    rating: 5,
  },
  description: "Private",
  rating: 4.5,
  review_count: 34,
  other: "internal",
}));
function fixture(list = rows, mode = "") {
  const log: URL[] = [];
  const db = createClient<Database>("http://127.0.0.1:4148", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const address = new URL(String(url)),
          p = address.searchParams;
        assert.equal(address.origin, "http://127.0.0.1:4148");
        assert.equal(init?.method, "GET");
        log.push(address);
        if (address.pathname.endsWith("/rpc/public_seller_names_v1")) {
          assert.match(p.get("p_ids") ?? "", /^\{s-[ab](,s-[ab])?\}$/);
          return mode === "name-error"
            ? Response.json({ message: "private" }, { status: 400 })
            : Response.json([
                { id: "s-a", seller_shop_name: "Winkel A" },
                { id: "s-b", seller_shop_name: "Winkel B" },
                ...(mode === "twice" ? [{ id: "s-b", seller_shop_name: "Andere winkel" }] : []),
              ]);
        }
        const cat = address.pathname.endsWith("/categories");
        if (!cat) assert.ok(address.pathname.endsWith("/products"));
        const at = Number(p.get("offset") ?? 0);
        const total = cat
          ? Array.from({ length: 263 }, (_, i) => ({
              id: "c-" + i,
              name: "Categorie " + i,
              slug: "soort-" + i,
            }))
          : list;
        if (mode === "fail") return Response.json({ message: "private" }, { status: 400 });
        const data = total.slice(
          at,
          at +
            Math.min(Number(p.get("limit") ?? total.length), cat ? 61 : mode === "short" ? 3 : 100),
        );
        const count = total.length + (mode === "changed" && at ? 1 : 0);
        if (mode === "duplicate" && data.length >= 2) data[1] = data[0];
        return Response.json(data, {
          headers:
            mode === "missing"
              ? {}
              : {
                  "Content-Range": data.length
                    ? at + "-" + (at + data.length - 1) + "/" + count
                    : "*/" + count,
                },
        });
      },
    },
  });
  return { db, log };
}
test("a real SDK request reads only the visible page, uses a total and deterministic ordering", async () => {
  const { db, log } = fixture();
  const result = await browsePage(
    db,
    criteria({ page: "3", order: "low", stock: "1", max: "25", cat: "c-1" }),
  );
  assert.equal(result.items.length, 9);
  assert.equal(result.total, 57);
  assert.equal(result.pages, 3);
  assert.equal(result.items[0].id, "p-48");
  assert.equal(result.items[1].seller_name, "Winkel A");
  assert.equal(
    log.some((u) => u.pathname.endsWith("/profiles")),
    false,
  );
  assert.equal(log.length, 2);
  const p = log[0].searchParams;
  for (const [k, v] of Object.entries({
    offset: "48",
    limit: "24",
    is_active: "eq.true",
    is_draft: "eq.false",
    order: "price_cents.asc,id.asc",
    stock: "gte.1",
    price_cents: "lte.2500",
    category_id: "eq.c-1",
  }))
    assert.equal(p.get(k), v);
  assert.doesNotMatch(p.get("select") ?? "", /rating|\*|original|description|specs/);
  assert.doesNotMatch(JSON.stringify(result), /internal|Private|rating/);
});
test("search treats percent and underscore literally, no wildcard shortcut or unfiltered fallback", async () => {
  const { db, log } = fixture([{ ...rows[0], title: "Linnen 100%_test" }]);
  const page = await browsePage(db, criteria({ q: "  100%_test  " }));
  assert.equal(page.items.length, 1);
  assert.equal(log[0].searchParams.get("title"), "ilike.%100\\%\\_test%");
  for (const input of [
    { q: "*" },
    { q: "x".repeat(101) },
    { page: "0" },
    { page: "1.5" },
    { max: "-4" },
    { order: "random" },
    { cat: "x," },
    { stock: "all" },
    { q: ["x"] },
  ]) {
    await assert.rejects(browsePage(db, criteria(input)));
  }
  assert.equal(log.length, 2);
});
test("out of scope, incomplete or ambiguous public reads fail closed, optional seller display is independent", async () => {
  for (const bad of [
    { stock: -1 },
    { is_active: false },
    { title: "owner@example.invalid" },
    { title: "Dubbele\u202etekst" },
    { is_draft: true },
    { category_id: "c-2" },
    { stock: 0 },
    { price_cents: 7000 },
  ]) {
    const { db } = fixture([{ ...rows[0], ...bad }]);
    await assert.rejects(browsePage(db, criteria({ cat: "c-1", stock: "1", max: "25" })));
  }
  for (const issue of ["fail", "missing", "short", "duplicate"]) {
    const { db } = fixture(rows, issue);
    await assert.rejects(browsePage(db, criteria({})), (e) => !String(e).includes("private"));
  }
  for (const issue of ["twice", "name-error"]) {
    const { db } = fixture(rows, issue);
    const result = await browsePage(db, criteria({}));
    assert.equal(result.items[0].seller_name, null);
  }
  assert.equal((await browsePage(fixture([]).db, criteria({}))).total, 0);
});
test("category pages handle lower server caps, duplicate ids and count drift", async () => {
  const { db, log } = fixture();
  assert.equal((await loadCategories(db)).length, 263);
  assert.equal(log.length, 5);
  for (const issue of ["changed", "duplicate", "fail", "missing"])
    await assert.rejects(loadCategories(fixture(rows, issue).db));
});
test("choice order survives a fresh read, unavailable or changed sellers cannot be substituted", async () => {
  let selected: Choice[] = [];
  for (const n of [1, 0, 2]) selected = selectForCompare(selected, rows[n]);
  assert.equal(selected.length, 3);
  assert.throws(() => selectForCompare(selected, rows[3]));
  assert.equal(selectForCompare(selected, rows[0]).length, 2);
  const { db } = fixture([
    { ...rows[0], stock: 0 },
    { ...rows[1], price_cents: 2795 },
    { ...rows[2], seller_id: "s-c" },
  ]);
  const result = await comparison(db, selected);
  assert.equal(result[0]?.item?.price_cents, 2795);
  assert.equal(result[0].priceChanged, true);
  assert.equal(result[1].availabilityChanged, true);
  assert.equal(result[2].item, null);
  assert.doesNotMatch(JSON.stringify(result), /internal|example.invalid|Private|rating|morgen/);
  const features = featureRows(result, true);
  assert.deepEqual(
    features.map((r) => r.name),
    ["Materiaal"],
  );
  assert.deepEqual(features[0].values, ["Katoen", "Metaal", null]);
  const gone = await comparison(fixture([rows[1]]).db, selected);
  assert.equal(gone[1].item, null);
  await assert.rejects(comparison(fixture(rows.slice(0, 3), "duplicate").db, selected));
  await assert.rejects(comparison(fixture(rows.slice(0, 3)).db, [selected[0], selected[0]]));
  await assert.rejects(comparison(fixture(rows.slice(0, 3)).db, [selected[0]]));
});
