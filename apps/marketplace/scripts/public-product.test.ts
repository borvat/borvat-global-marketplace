import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import {
  publicProduct,
  titleWords,
  alternatives,
  productUrl,
  type AlternativeMode,
} from "../src/lib/catalog/public-product";

const base = {
  id: "p-0",
  title: "Tafellamp Nordic",
  price_cents: 1295,
  stock: 7,
  seller_id: "s-a",
  is_active: true,
  is_draft: false,
  category_id: "c-1",
  brand: "Nord",
  image_url: "/demo/v6/p06-tafellamp.jpg",
  highlights: [
    "Dimbaar",
    null,
    "Kabel van 2 meter",
    "Dimbaar",
    "a@example.invalid",
    false,
    "https://other.invalid",
  ],
  description: "Houten voet.\nWarm wit licht.",
  specs: {
    Kleur: "Wit",
    nested: { contact: "internal" },
    Afmetingen: "12 × 14 cm",
    Contact: "Other",
    Shipping: "Morgen",
    Serie: { a: 1 },
    Vermogen: "a@example.invalid",
    Breedte: "14 cm",
    breedte: "12 cm",
  },
  gallery: [
    "/demo/v6/p06-tafellamp.jpg",
    "/demo/v6/p05-vloerlamp.jpg",
    "https://private.invalid/a.jpg",
    false,
  ],
  original_price_cents: 5995,
  rating: 5,
  review_count: 555,
  internal: "private",
};
const rows = Array.from({ length: 123 }, (_, i) => ({
  ...base,
  id: "other-" + String(i).padStart(3, "0"),
  title: "Lamp " + i,
  is_draft: i % 33 === 0,
  is_active: i % 13 !== 0,
  stock: i % 9 === 0 ? 0 : 3,
  category_id: i % 18 === 1 ? "c-2" : "c-1",
  price_cents: 1295 + ((i % 17) - 8) * 10,
  seller_id: i % 2 === 0 ? "s-a" : "s-b",
}));
function fixture({
  list = rows,
  main = base,
  mode = "",
}: { list?: typeof rows; main?: unknown; mode?: string } = {}) {
  const log: URL[] = [];
  const db = createClient<Database>("http://127.0.0.1:4148", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const u = new URL(String(url)),
          p = u.searchParams;
        log.push(u);
        assert.equal(u.origin, "http://127.0.0.1:4148");
        assert.equal(init?.method, "GET");
        if (u.pathname.endsWith("/public_seller_names_v1")) {
          const ids = p.get("p_ids")?.slice(1, -1).split(",") ?? [];
          return Response.json(
            ids.map((id) => ({
              id,
              seller_shop_name: id === "s-a" ? "Linde" : "Noord",
              full_name: "private",
            })),
          );
        }
        if (u.pathname.endsWith("/categories")) {
          if (mode === "no-category") return Response.json({ message: "private" }, { status: 400 });
          return Response.json([
            {
              id: mode === "substitution" ? "c-2" : "c-1",
              slug: mode === "bad-link" ? "../account" : "wonen",
              name: "Wonen",
            },
          ]);
        }
        if (!u.pathname.endsWith("/products"))
          return Response.json({ message: "unexpected" }, { status: 400 });
        if (p.get("id")?.startsWith("eq.")) return Response.json(main === null ? [] : [main]);
        const bound = p.get("price_cents")?.split(".");
        const descending = p.get("order")?.startsWith("price_cents.desc");
        if (mode === "down" && descending)
          return Response.json({ message: "private" }, { status: 400 });
        const results = list
          .filter(
            (r) =>
              r.stock >= 1 &&
              (!p.has("title") ||
                mode === "wrong-term" ||
                r.title.toLowerCase().includes(p.get("title")!.slice(7, -1).toLowerCase())) &&
              r.is_active &&
              !r.is_draft &&
              r.category_id === base.category_id &&
              (p.get("seller_id") !== "neq.s-a" || r.seller_id !== "s-a") &&
              (!bound ||
                (bound[0] === "lte"
                  ? r.price_cents <= Number(bound[1])
                  : r.price_cents >= Number(bound[1]))),
          )
          .sort(
            (a, b) =>
              (a.price_cents - b.price_cents) * (descending ? -1 : 1) ||
              a.id.localeCompare(b.id, "en"),
          )
          .slice(0, Number(p.get("limit")));
        if (mode === "wrong-scope" && results.length)
          results[0] = { ...results[0], category_id: "c-2" };
        if (mode === "duplicate" && results.length > 1) results[0] = results[1];
        if (mode === "self" && results.length) results[0] = { ...results[0], id: base.id };
        if (mode === "money" && results.length) results[0] = { ...results[0], price_cents: -3 };
        if (mode === "inactive" && results.length) results[0] = { ...results[0], is_active: false };
        if (mode === "wrong-side" && results.length)
          results[0] = { ...results[0], price_cents: descending ? 5995 : 0 };
        return Response.json(results);
      },
    },
  });
  return { db, log };
}
test("a public product is exactly the requested published identity, with public fields only", async () => {
  const { db, log } = fixture();
  const product = await publicProduct(db, base.id);
  assert.ok(product);
  assert.equal(product.seller_name, "Linde");
  assert.equal(product.categories?.slug, "wonen");
  assert.deepEqual(product.highlights, ["Dimbaar", "Kabel van 2 meter"]);
  assert.deepEqual(product.specs, { Kleur: "Wit", Afmetingen: "12 × 14 cm" });
  assert.equal(product.description, base.description);
  assert.deepEqual(product.gallery, ["/demo/v6/p05-vloerlamp.jpg"]);
  assert.doesNotMatch(
    JSON.stringify(product),
    /private|invalid|Contact|Morgen|internal|@|original_price|rating|review_count|nested/,
  );
  const fields = log[0].searchParams;
  assert.equal(fields.get("id"), "eq." + base.id);
  assert.equal(fields.get("is_active"), "eq.true");
  assert.equal(fields.get("is_draft"), "eq.false");
  assert.doesNotMatch(
    fields.get("select") ?? "",
    /\*|rating|review_count|original_price|contact|full_name/,
  );
  assert.equal(
    log.some((u) => u.pathname.endsWith("/profiles")),
    false,
  );
});
test("absence, wrong identities, private descriptions and invalid data never become guessed listings", async () => {
  const { db, log } = fixture({ main: null });
  assert.equal(await publicProduct(db, base.id), null);
  assert.equal(log.length, 1);
  for (const id of ["../account", "foo,bar", " ", "a".repeat(129)])
    assert.equal(await publicProduct(db, id), null);
  assert.equal(log.length, 1);
  for (const change of [
    { id: "p-1" },
    { is_draft: true },
    { is_active: false },
    { is_active: "true" },
    { price_cents: -1 },
    { stock: 1.5 },
    { seller_id: "../other" },
    { category_id: "other,extra" },
    { title: "owner@example.invalid" },
  ]) {
    const { db, log } = fixture({ main: { ...base, ...change } });
    await assert.rejects(publicProduct(db, base.id));
    assert.equal(log.length, 1);
  }
  for (const mode of ["no-category", "bad-link", "substitution"]) {
    const item = await publicProduct(
      fixture({
        mode,
        main: {
          ...base,
          description: "call 0123456789",
          stock: 0,
          brand: "www.fake.nl",
          gallery: "bad",
          highlights: [{ k: "v" }],
        },
      }).db,
      base.id,
    );
    assert.ok(item);
    assert.equal(item.stock, 0);
    assert.equal(item.categories, null);
    assert.equal(item.description, null);
    assert.equal(item.brand, null);
    assert.deepEqual(item.gallery, []);
    assert.deepEqual(item.highlights, []);
  }
});
test("the closest in-stock prices agree with an exhaustive independent sort across all three modes", async () => {
  for (const mode of ["near", "budget", "another"] as const) {
    const { db, log } = fixture();
    const product = await publicProduct(db, base.id);
    assert.ok(product);
    log.splice(0);
    const related = await alternatives(db, product, mode);
    const distance = (v: number) => Math.abs(v - base.price_cents);
    const expected = rows
      .filter(
        (r) =>
          r.stock &&
          r.is_active &&
          !r.is_draft &&
          r.category_id === base.category_id &&
          (mode !== "budget" || r.price_cents <= base.price_cents) &&
          (mode !== "another" || r.seller_id !== base.seller_id),
      )
      .sort(
        (a, b) =>
          distance(a.price_cents) - distance(b.price_cents) ||
          a.price_cents - b.price_cents ||
          a.id.localeCompare(b.id, "en"),
      )
      .slice(0, 6);
    assert.deepEqual(
      related.map((i) => i.id),
      expected.map((i) => i.id),
    );
    assert.doesNotMatch(
      JSON.stringify(related),
      /private|@|internal|specs|Contact|review_count|original_price/,
    );
    const requests = log.filter((u) => u.pathname.endsWith("/products"));
    assert.equal(requests.length, mode === "budget" ? 1 : 2);
    assert.equal(log.length, requests.length + 1);
    for (const u of requests) {
      const p = u.searchParams;
      for (const [k, v] of Object.entries({
        id: "neq.p-0",
        category_id: "eq.c-1",
        stock: "gte.1",
        is_active: "eq.true",
        is_draft: "eq.false",
        limit: "6",
      }))
        assert.equal(p.get(k), v);
      assert.equal(p.get("seller_id"), mode === "another" ? "neq.s-a" : null);
      assert.match(p.get("order") ?? "", /^price_cents\.(asc|desc),id\.asc$/);
      assert.doesNotMatch(p.get("select") ?? "", /description|specs|rating|review_count|original/);
    }
  }
});
test("prefer the lower price for a tie, keep real zero, and distinguish no candidates from an inconsistent response", async () => {
  const list = [1300, 1290, 1000, 0].map((price_cents, i) => ({
    ...base,
    price_cents,
    id: "test-" + i,
  }));
  const { db } = fixture({ list });
  const product = await publicProduct(db, base.id);
  assert.ok(product);
  assert.deepEqual(
    (await alternatives(db, product, "near")).map((p) => p.price_cents),
    [1290, 1300, 1000, 0],
  );
  for (const mode of [
    "wrong-side",
    "wrong-scope",
    "inactive",
    "self",
    "duplicate",
    "money",
    "down",
  ])
    await assert.rejects(
      alternatives(fixture({ mode }).db, product, "near"),
      (e) => !String(e).includes("private"),
    );
  const empty = fixture({ list: [] });
  assert.deepEqual(await alternatives(empty.db, product, "near"), []);
  const invalid = fixture();
  assert.deepEqual(await alternatives(invalid.db, { ...product, category_id: null }, "near"), []);
  await assert.rejects(alternatives(invalid.db, product, "invalid" as AlternativeMode));
  assert.equal(invalid.log.length, 0);
});
test("sharing never inherits tracking, query, credentials, or an offer from an unrelated URL", () => {
  assert.equal(
    productUrl("https://example.invalid/seller?q=x#private", base.id),
    "https://example.invalid/product/p-0",
  );
  const source = "https://example.invalid/?aaa=test&country=DE&lang=ar#private";
  assert.equal(
    productUrl(source, base.id, {
      country: "BE",
      lang: "fr",
      q: "ignore",
      offer: "ignore",
      token: "ignore",
    }),
    "https://example.invalid/product/p-0?country=BE&lang=fr",
  );
  assert.equal(
    productUrl(source, base.id, { country: "it", lang: ["nl", "en"], other: "x" }),
    "https://example.invalid/product/p-0",
  );
  assert.equal(productUrl(source, base.id), "https://example.invalid/product/p-0");
  for (const origin of ["file:///tmp/other", "https://buyer:secret@example.invalid", "data:,x"])
    assert.equal(productUrl(origin, base.id), null);
  assert.equal(productUrl("https://example.invalid", "../other"), null);
});
test("a buyer can choose one title word, without inferred category equivalence or a broad search", async () => {
  assert.deepEqual(titleWords("Eettafel van EIKENHOUT eettafel 125,00"), ["Eettafel", "EIKENHOUT"]);
  assert.deepEqual(titleWords("Private user@example.invalid"), []);
  const list = [
    { ...base, id: "other-1", title: "Vaas" },
    { ...base, id: "other-2", title: "Lage Tafellamp" },
  ];
  const { db, log } = fixture({ list });
  const p = await publicProduct(db, base.id);
  assert.ok(p);
  const result = await alternatives(db, p, "near", "Tafellamp");
  assert.deepEqual(
    result.map((p) => p.id),
    ["other-2"],
  );
  assert.equal(log.filter((u) => u.searchParams.get("title") === "ilike.%Tafellamp%").length, 2);
  const size = log.length;
  for (const word of ["Vaas", "%", "Tafell*", "Tafellamp ", "Andere winkel"])
    await assert.rejects(alternatives(db, p, "budget", word));
  assert.equal(log.length, size);
  await assert.rejects(
    alternatives(fixture({ list, mode: "wrong-term" }).db, p, "near", "Tafellamp"),
  );
});
