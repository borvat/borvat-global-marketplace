import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { paymentHarness, cart } from "./_payments-support.mjs";
import { recallProduct } from "../../packages/commerce-server/product-safety.mjs";

const get = (h, view = true, encoding = "identity", cookie) =>
  h.handler(
    h.request("/api/commerce/catalog" + (view ? "?view=grouped" : ""), {
      method: "GET",
      cookie,
      headers: { "accept-encoding": encoding },
    }),
  );

test("public catalogues share only an in-progress warehouse read. Each subsequent request and quote read again", async (t) => {
  const h = paymentHarness(t);
  let units = 9,
    reads = 0;
  h.store.receivers["TEST-A"].availability = async () => {
    reads++;
    return { "TEST-C1": units };
  };
  const [a, b, c] = await Promise.all([
    get(h, false),
    get(h, true, "gzip", h.seller),
    get(h, true, "gzip;q=0", h.guest),
  ]);
  assert.equal(reads, 1);
  assert.equal(b.headers.get("content-encoding"), "gzip");
  assert.match(b.headers.get("vary"), /Accept-Encoding/i);
  assert.equal(c.headers.get("content-encoding"), null);
  for (const r of [a, b, c]) {
    assert.equal(r.headers.get("set-cookie"), null);
    assert.equal(r.headers.get("cache-control"), "no-store");
  }
  const compact = await c.json(),
    flat = await a.json();
  assert.deepEqual(
    JSON.parse(gunzipSync(Buffer.from(await b.arrayBuffer())).toString()),
    compact,
  );
  assert.equal(compact.format, "grouped-v1");
  assert.equal(compact.sellers.length, 2);
  assert.equal(compact.skus.length, 1);
  assert.equal(compact.products.length, 1);
  assert.equal(compact.offers.length, 2);
  assert.deepEqual(compact.products[0].productInfo, flat.offers[0].productInfo);
  assert.deepEqual(compact.skus[0], {
    id: "TEST-C1",
    product: "prd_001",
    variant: "Native component C1",
    pack: 1,
  });
  assert.deepEqual(compact.offers[0], {
    id: "demo-offer-1",
    sku: "TEST-C1",
    seller: "seller-a",
    price: 2000,
    available: 9,
  });
  assert.equal(compact.offers[1].available, 100);
  assert.equal(JSON.stringify(compact).includes("TEST-A"), false);
  assert.equal(JSON.stringify(compact).includes("productInfo"), true);
  units = 1;
  assert.equal((await (await get(h)).json()).offers[0].available, 1);
  assert.equal(reads, 2);
  await assert.rejects(h.store.quote(h.guest, cart), /INSUFFICIENT_STOCK/);
  assert.equal(reads, 3);
  assert.equal(h.count("SELECT count(*) FROM quotes"), 0);
});

test("a recall during a shared warehouse call removes the product from both formats immediately", async (t) => {
  const h = paymentHarness(t);
  h.store.receivers["TEST-A"].availability = async () => {
    await Promise.resolve();
    recallProduct(h.store, h.admin, {
      productId: "prd_001",
      reason: "labelling",
    });
    return { "TEST-C1": 50 };
  };
  const [fresh, legacy] = await Promise.all([get(h), get(h, false)]);
  const data = await fresh.json();
  for (const k of ["offers", "products", "skus", "sellers"])
    assert.deepEqual(data[k], []);
  assert.deepEqual(data.reviews, {});
  assert.deepEqual((await legacy.json()).offers, []);
});

test("failed in-flight stock reads do not persist or fall back to old quantities", async (t) => {
  const h = paymentHarness(t);
  const w = h.store.receivers["TEST-A"];
  let unhealthy = true,
    reads = 0;
  w.availability = async () => {
    reads++;
    if (unhealthy) throw Error("test inventory unavailable");
    return { "TEST-C1": 0 };
  };
  const responses = await Promise.all([get(h), get(h, false)]);
  for (const r of responses) {
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { error: "SERVICE_UNAVAILABLE" });
  }
  assert.equal(reads, 1);
  unhealthy = false;
  const page = await (await get(h)).json();
  assert.equal(page.offers[0].available, 0);
  assert.equal(page.offers[1].available, 100);
  assert.equal(reads, 2);
});

test("an operator can suspend one seller while the page is waiting for stock", async (t) => {
  const h = paymentHarness(t);
  h.store.receivers["TEST-B"].availability = async () => {
    h.store.approve(h.admin, "seller-b", "suspended");
    return { "TEST-C1": 100 };
  };
  const page = await (await get(h)).json();
  assert.deepEqual(page.sellers, [{ id: "seller-a", name: "Test A" }]);
  assert.deepEqual(
    page.offers.map((o) => o.seller),
    ["seller-a"],
  );
});
