import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  person,
  org,
  shop,
  second,
  keyFor,
  sampleTime,
  alt,
} from "../../../scripts/commerce-integration/route-fixture/register.mjs";
import { checkFacts, readFacts } from "../src/lib/catalog/store-facts";
const scope = { actor: person, company: org, store: shop };
const skus = [0, 1].map((n) => ({ sku: keyFor(100000 + n), product: keyFor(200000 + n) }));
const report = () => ({
  ...scope,
  market: "BE",
  currency: "EUR",
  observed: sampleTime,
  items: skus.map((entry, i) => ({
    ...entry,
    price_minor: i ? null : 2795,
    price_conflict: false,
    price_until: null,
    tax_approved: false,
    publication: null,
    assignments: [],
  })),
});
test("facts match the entire selection, including company, product, order, date and destination", () => {
  assert.equal(checkFacts(report(), scope, "BE", skus).items[0].price_minor, 2795);
  for (const changed of [
    { ...report(), market: "NL" },
    { ...report(), store: second },
    { ...report(), actor: alt },
    { ...report(), currency: "EUR " },
    { ...report(), items: report().items.reverse() },
    { ...report(), items: report().items.slice(1) },
    { ...report(), observed: "invalid" },
    ...[
      { sku: keyFor(2) },
      { product: keyFor(3) },
      { price_minor: 2.4 },
      { price_conflict: true },
      { price_until: "2026-01-01T00:00:00Z" },
      { assignments: [{ mode: "platform_fulfilled", origin: null }] },
      { publication: "promoted" },
    ].map((detail) => {
      const r = report();
      Object.assign(r.items[0], detail);
      return r;
    }),
  ])
    assert.throws(() => checkFacts(changed, scope, "BE", skus));
});
test("only the supplemental read is used, an absent function, scope change or partial response cannot show prices", async () => {
  const log: string[] = [];
  let reply: unknown = report(),
    actor = person;
  const db = createClient("http://127.0.0.1:4148", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const path = new URL(String(url)).pathname;
        log.push(path);
        assert.equal(path, "/rest/v1/rpc/seller_store_facts_v1");
        assert.deepEqual(JSON.parse(String(init?.body)), {
          p_company_id: org,
          p_store_id: shop,
          p_destination: "BE",
          p_skus: skus.map((i) => i.sku),
        });
        if (reply === "change") {
          actor = alt;
          return Response.json(report());
        }
        return reply === null
          ? Response.json({ code: "PGRST202", message: "private" }, { status: 404 })
          : Response.json(reply);
      },
    },
  });
  db.auth.getUser = async () => ({ data: { user: { id: actor } }, error: null }) as never;
  await assert.rejects(readFacts(db, scope, "ES" as never, skus));
  await assert.rejects(readFacts(db, scope, "BE", []));
  await assert.rejects(readFacts(db, scope, "BE", [...skus, ...skus]));
  await assert.rejects(readFacts(db, { ...scope, store: null }, "BE", skus));
  assert.equal(log.length, 0);
  assert.equal((await readFacts(db, scope, "BE", skus)).items[1].price_minor, null);
  reply = null;
  await assert.rejects(readFacts(db, scope, "BE", skus), /facts_unavailable/);
  reply = report().items[0];
  await assert.rejects(readFacts(db, scope, "BE", skus));
  reply = "change";
  await assert.rejects(readFacts(db, scope, "BE", skus));
  assert.equal(log.length, 4);
});
