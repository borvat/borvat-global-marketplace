// Real Supabase REST serialization, synthetic identity and private native
// PostgreSQL. The SDK cannot reach the placeholder host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  protectedDB,
  person,
  alt,
  org,
  other,
  shop,
  second,
  args,
  west,
} from "../../../scripts/commerce-integration/shipping-lab/fixture.mjs";
import {
  shippingPath,
  shippingRequest,
} from "../../../scripts/commerce-integration/shipping-lab/bridge.mjs";
import { storeSample } from "../../../scripts/commerce-integration/route-fixture/register.mjs";
import { shippingKey, storeCheck, shippingRemaining } from "../src/lib/shipping/store-check.ts";

const endpoint = "https://catalogue.borvat.invalid";
const store = { actor: person, company: org, store: shop };
const [first, sibling] = storeSample(53).tables.seller_list_workspaces;
async function setup(t) {
  const db = await protectedDB();
  t.after(() => db.close());
  const s = { actor: person, checks: 0, reads: [], after: null, inject: null, error: null, db };
  const sdk = createClient(endpoint, "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        try {
          assert.equal(String(url), endpoint + shippingPath);
          assert.equal(init.method, "POST");
          const body = JSON.parse(init.body);
          s.reads.push(body);
          const result = await shippingRequest(db, s.actor, body);
          s.after?.();
          s.inject?.(result.body);
          return Response.json(result.body, { status: result.status });
        } catch (e) {
          s.error = e;
          throw e;
        }
      },
    },
  });
  sdk.auth.getUser = async () => {
    s.checks++;
    return { data: { user: { id: s.actor } }, error: null };
  };
  s.read = (mode = "barcode", key = "036000291452", scope = store, member = first, signal) =>
    storeCheck(sdk, scope, member, mode, key, signal);
  t.after(() => assert.equal(s.error, null));
  return s;
}
test("a shipping scan sends only the selected tenant, mode and key and receives all four markets", async (t) => {
  const s = await setup(t);
  assert.equal(shippingKey("barcode", " 036000291452 "), args.p_key);
  assert.equal(shippingKey("barcode", "0036000291452"), args.p_key);
  assert.equal(shippingKey("sku", " 036000291452 "), "036000291452");
  const r = await s.read();
  assert.deepEqual(s.reads, [args]);
  assert.equal(s.checks, 2);
  assert.deepEqual(
    r.markets.map((x) => [x.country, x.step, x.price]),
    [
      ["NL", "configured", 2495],
      ["BE", "configured", 2795],
      ["DE", "binding", null],
      ["FR", "lane", null],
    ],
  );
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.item) && Object.isFrozen(r.markets[0]));
  assert.ok(shippingRemaining(r) > 0);
  assert.equal(shippingRemaining(structuredClone(r)), 0);
  const next = await s.read("sku", "sku-00000", { ...store, store: second }, sibling);
  assert.equal(next.item.title, "Bureaulamp");
  assert.equal(next.markets[0].price, 1195);
  assert.equal(s.reads.length, 2);
  for (const code of ["SKU-00002", "SKU-unknown", "036000291452"]) {
    const missing = await s.read("sku", code);
    assert.equal(missing.item, null);
    assert.deepEqual(missing.markets, []);
  }
});
test("local mistakes, a changed identity, cancellation, and a suspended store stay closed", async (t) => {
  const s = await setup(t);
  for (const [mode, key] of [
    ["barcode", "036000291453"],
    ["barcode", "00000000000000"],
    ["barcode", "SKU-00000"],
    ["sku", "abc@abc.invalid"],
    ["sku", "www.example.invalid"],
    ["sku", "a".repeat(121)],
    ["sku", "?"],
    ["bad", "036000291452"],
  ]) {
    assert.equal(shippingKey(mode, key), null);
    await assert.rejects(s.read(mode, key), /shipping_unavailable/);
  }
  for (const change of [{ actor: "" }, { company: other }, { store: second }, { store: null }])
    await assert.rejects(s.read(undefined, undefined, { ...store, ...change }), /unavailable/);
  for (const change of [{ store_status: "draft" }, { company_id: other }])
    await assert.rejects(
      s.read(undefined, undefined, store, { ...first, ...change }),
      /unavailable/,
    );
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(s.read(undefined, undefined, store, first, abort.signal), /unavailable/);
  assert.equal(s.checks, 0);
  assert.equal(s.reads.length, 0);
  s.after = () => (s.actor = alt);
  await assert.rejects(s.read(), /unavailable/);
  await assert.rejects(s.read(), /unavailable/);
  assert.equal(s.reads.length, 1);
  s.actor = person;
  const pending = new AbortController();
  s.after = () => pending.abort();
  await assert.rejects(s.read(undefined, undefined, store, first, pending.signal), /unavailable/);
  s.after = null;
  await s.db.run("update public.merchant_stores set status='suspended' where id=$1", [shop]);
  await assert.rejects(s.read(), /unavailable/);
  assert.equal(s.reads.length, 3);
});
test("mixed, malformed and stale observations are rejected as a unit", async (t) => {
  const s = await setup(t);
  for (const edit of [
    (r) => (r.actor = alt),
    (r) => (r.company = other),
    (r) => (r.store = second),
    (r) => (r.slug = "linde-oost"),
    (r) => (r.name = "Other"),
    (r) => (r.mode = "barcode"),
    (r) => (r.key = "NEW"),
    (r) => (r.item.code = "SKU-00001"),
    (r) => (r.item.title = "a@b.invalid"),
    (r) => (r.item = null),
    (r) => (r.item.email = "private@example.invalid"),
    (r) => (r.markets[1].carrier = "PRIVATE"),
    (r) => (r.markets[0].fee = 0),
    (r) => (r.markets[2].step = "delivered"),
    (r) => (r.markets[0].price = 2.3),
    (r) => (r.markets[0].price = 0),
    (r) => (r.markets[0].conflict = true),
    (r) => (r.markets[0].step = "origin"),
    (r) => (r.markets[0].until = r.observed),
    (r) => (r.markets[1].tax = null),
    (r) => (r.markets[2].until = r.expires),
    (r) => r.markets.pop(),
    (r) => r.markets.reverse(),
    (r) => (r.markets[2] = r.markets[0]),
    (r) => (r.expires = r.observed),
    (r) => (r.expires = "2222-12-21T00:00:00Z"),
    (r) => (r.expires = "2026-12-01T04:15:00.1234567Z"),
  ]) {
    s.inject = edit;
    await assert.rejects(s.read("sku", "SKU-00000"), /shipping_(unavailable|expired)/);
  }
});
test("the first boundary can expire in transport despite a backward clock step", async (t) => {
  const s = await setup(t);
  const started = Date.now();
  let elapsed = 11,
    utc = started;
  t.mock.method(Date, "now", () => utc);
  t.mock.method(performance, "now", () => elapsed);
  await s.db.run(
    "update public.shipping_rate_cards set valid_to=now()+interval '10 seconds' where id=$1",
    [west.card],
  );
  s.after = () => {
    elapsed += 1000;
    utc -= 5000;
  };
  const r = await s.read();
  assert.ok(shippingRemaining(r) > 0 && shippingRemaining(r) <= 9000);
  elapsed += 9001;
  assert.ok(shippingRemaining(r) <= 0);
  s.after = () => (elapsed += 60001);
  await assert.rejects(s.read(), /expired/);
  s.after = () => (utc = started + 90000);
  await assert.rejects(s.read(), /expired/);
});
