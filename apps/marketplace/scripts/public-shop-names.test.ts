import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import {
  publicSellerName,
  attachPublicSellerNames,
} from "../src/lib/catalog/public-product-claims";
import { publicNames, withPublicSellerNames } from "../src/lib/catalog/public-seller-names";
const good = { id: "seller-a", seller_shop_name: "Étoile & Zo B.V." };
function fixture(data: unknown) {
  const calls: URL[] = [];
  const db = createClient<Database>("http://127.0.0.1:4148", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const u = new URL(String(url));
        calls.push(u);
        assert.equal(u.origin, "http://127.0.0.1:4148");
        assert.equal(init?.method, "GET");
        assert.equal(u.pathname, "/rest/v1/rpc/public_seller_names_v1");
        assert.deepEqual([...u.searchParams.keys()], ["p_ids"]);
        return data === "missing"
          ? Response.json({ message: "private" }, { status: 404 })
          : Response.json(data);
      },
    },
  });
  return { db, calls };
}
test("a commercial name never falls back to private fields or a duplicate seller", () => {
  assert.equal(publicSellerName(good.seller_shop_name), good.seller_shop_name);
  for (const s of [
    "Shop+31 12345678",
    "a@example.invalid",
    "test.nl",
    "Shop (at) example dot com",
    "a\nb",
    "<shop>",
    "Shop at mail dot nl",
    "Order 0 1 2 3 4 5 6",
    "BORVAT Service",
    "x".repeat(81),
  ])
    assert.equal(publicSellerName(s), null, s);
  const a = { seller_id: good.id, seller_name: "untrusted" };
  assert.equal(attachPublicSellerNames([a], [good, good])[0].seller_name, null);
});
test("public names are bound to an exact set of sellers, deduplicated and never sourced from profiles", async () => {
  const { db, calls } = fixture([{ ...good, full_name: "private", email: "private" }]);
  const rows = [
    { seller_id: "seller-b" },
    { seller_id: "seller-a" },
    { seller_id: "seller-a", seller_name: "private" },
  ];
  const result = await withPublicSellerNames(db, rows);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get("p_ids"), "{seller-b,seller-a}");
  assert.deepEqual(
    result.map((x) => x.seller_name),
    [null, good.seller_shop_name, good.seller_shop_name],
  );
  assert.doesNotMatch(JSON.stringify(result), /private/);
});
test("missing, invalid or ambiguous names are optional and cannot change the seller", async () => {
  for (const data of [
    [{ id: "seller-b", seller_shop_name: "Wrong" }],
    [good, good],
    [{ ...good, seller_shop_name: "private@example.invalid" }],
    {},
    [],
    null,
    "missing",
  ]) {
    const { db, calls } = fixture(data);
    const a = await withPublicSellerNames(db, [{ seller_id: "seller-a", seller_name: "wrong" }]);
    assert.deepEqual(a, [{ seller_id: "seller-a", seller_name: null }]);
    assert.equal(calls.length, 1);
  }
  const { db, calls } = fixture([good]);
  for (const keys of [["seller-a,seller-b"], [], Array.from({ length: 51 }, (_, i) => "s" + i)])
    assert.equal((await publicNames(db, keys)).length, 0);
  assert.equal(calls.length, 0);
});
test("commercial names keep accents, punctuation and distinct writing systems", () => {
  for (const s of [
    "Étoile & Zo B.V.",
    "L'Étape",
    "Le Point de Vue",
    "Käthe & Söhne",
    "Bureau 42",
    "Coöperatie Utrecht",
    "Studio + Licht",
    "العالم للتجارة",
  ])
    assert.equal(publicSellerName(s), s);
});
