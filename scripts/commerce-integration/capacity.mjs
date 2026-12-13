/** Local rehearsal, with 100 seller records. In-process HTTP handlers and SQLite.
 * No deployed endpoints, credentials, carrier, external inventory or money. */
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { backup, DatabaseSync } from "node:sqlite";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as latency } from "node:timers/promises";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { demoProduct } from "../../packages/markets/demo-product.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import { simulatedBank } from "./lab/bank.mjs";
import { simulatedWarehouse } from "./lab/warehouse.mjs";

const flat = process.argv.includes("--flat");
const dir = mkdtempSync(join(tmpdir(), "borvat-capacity-"));
const mark = () => performance.now();
const round = (ms) => Number(ms.toFixed(2));
const metrics = {
  scope:
    "Disposable in-process test, separate inventory and payment simulations. Elapsed milliseconds under this machine's load, no network.",
  sellers: 100,
  products: 1000,
  offers: 10000,
  buyers: 50,
  minimumInventoryDelayMs: 1,
  profile: flat ? "flat" : "grouped",
};
function measure(times) {
  const ordered = times.slice().sort((a, b) => a - b);
  const percentile = (rate) =>
    round(ordered[Math.ceil(rate * ordered.length) - 1]);
  return {
    calls: ordered.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    maxMs: percentile(1),
  };
}
async function group(name, count, fn) {
  const times = [];
  const start = mark();
  const results = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const at = mark();
      const value = await fn(i);
      times.push(mark() - at);
      return value;
    }),
  );
  metrics[name] = { ...measure(times), groupMs: round(mark() - start) };
  return results;
}
const sellers = Array.from({ length: 100 }, (_, i) => ({
  id: "store-" + i,
  name: "Shop " + i,
  company: "TEST-COMPANY-" + i,
}));
const products = Array.from({ length: 1000 }, (_, i) =>
  demoProduct("demo-" + i),
);
const stock = [];
const offers = sellers.flatMap((s, si) =>
  Array.from({ length: 100 }, (_, item) => {
    const i = Math.floor(si / 10) * 100 + item;
    const product = products[i].productId;
    const sku = "TEST-SKU-" + i;
    stock.push({ company: s.company, sku, pack: 1, units: 20 });
    return {
      id: "offer-" + si + "-" + item,
      seller: s.id,
      product,
      sku,
      pack: 1,
      price: 2000 + si,
      info: {
        title: "Test product " + i,
        variant: "Standard",
        category: "Sport",
        countries: ["NL", "BE", "DE", "FR"],
      },
    };
  }),
);
const checkout = {
  firstName: "Test",
  lastName: "Buyer",
  email: "buyer@example.test",
  phone: "0612345678",
  street: "Teststraat",
  houseNumber: "12",
  addition: "",
  postalCode: "1234 AB",
  city: "Utrecht",
  country: "NL",
};
let store, inventory, bank;
try {
  const started = mark();
  writeFileSync(join(dir, ".borvat-synthetic-only"), "");
  inventory = simulatedWarehouse(dir, stock);
  bank = simulatedBank(dir);
  let reads = 0,
    active = 0,
    peak = 0;
  const receivers = Object.fromEntries(
    Object.entries(inventory.receivers).map(([id, receiver]) => [
      id,
      {
        ...receiver,
        availability: async () => {
          reads++;
          peak = Math.max(peak, ++active);
          try {
            await latency(1);
            return await receiver.availability();
          } finally {
            active--;
          }
        },
      },
    ]),
  );
  const open = (name) =>
    new CommerceStore({
      path: join(dir, name),
      receivers,
      checkoutPolicy: "separate",
    });
  store = open("orders.sqlite");
  store.bootstrap({
    sellers,
    offers,
    products,
    users: [
      {
        id: "manager",
        role: "admin",
        email: "manager@example.test",
        password: randomUUID(),
      },
    ],
  });
  const admin = store.createSession("manager").token;
  for (const s of sellers) store.approve(admin, s.id, "approved");
  const sessions = Array.from(
    { length: 50 },
    () => store.createSession().token,
  );
  metrics.setupMs = round(mark() - started);
  const origin = "http://127.0.0.1:4175";
  const api = createCommerceHandler({ store, origin });
  const request = async (gzip = false) => {
    const r = await api(
      new Request(
        origin + "/api/commerce/catalog" + (flat ? "" : "?view=grouped"),
        { headers: { "accept-encoding": gzip ? "gzip" : "identity" } },
      ),
    );
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-encoding"), gzip ? "gzip" : null);
    return Buffer.from(await r.arrayBuffer());
  };
  const pageStart = mark();
  const raw = await request();
  metrics.firstCatalogMs = round(mark() - pageStart);
  metrics.bytes = Buffer.byteLength(raw);
  metrics.firstCatalogReads = reads;
  assert.equal(reads, 100);
  const data = JSON.parse(raw.toString());
  assert.equal(data.offers.length, 10000);
  assert.equal(data.offers[0].available, 20);
  if (!flat) {
    assert.equal(data.products.length, 1000);
    assert.equal(data.sellers.length, 100);
  }
  const sample = await request(true);
  assert.ok(gunzipSync(sample).equals(raw));
  metrics.gzipBytes = sample.length;
  reads = 0;
  peak = 0;
  await group("catalog", flat ? 3 : 50, async () =>
    assert.ok((await request(true)).equals(sample)),
  );
  metrics.burstReads = reads;
  metrics.burstParallelism = peak;
  if (!flat) {
    assert.equal(reads, 100);
    assert.ok(peak > 1 && peak <= 8);
  }
  reads = 0;
  const quotes = await group("quote", 50, (i) =>
    store.quote(sessions[i], {
      country: "NL",
      lines: [{ offerId: offers[i * 100].id, quantity: 1 }],
    }),
  );
  assert.equal(
    reads,
    50,
    "Public snapshots must not replace fresh checkout reads",
  );
  const payloads = quotes.map((q, i) => ({
    quoteId: q.id,
    idempotencyKey: "capacity-" + i,
    checkout,
  }));
  const orders = await group("placeAndReserve", 50, async (i) => {
    const draft = store.place(sessions[i], payloads[i]);
    const order = await store.reserveOrder(sessions[i], draft.id);
    assert.equal(order.portions[0].state, "reserved");
    assert.equal(order.totalCents, 2495 + i);
    return order;
  });
  const capture = (i) => testCapture(store, admin, orders[i].id, bank.provider);
  const receipts = await group("testCapture", 50, capture);
  const total = receipts.reduce((v, r) => v + r.totalCents, 0);
  assert.equal(new Set(receipts.map((r) => r.payment.reference)).size, 50);
  assert.ok(receipts.every((r) => r.payment.status === "succeeded"));
  assert.equal(total, 125975);
  const backupStarted = mark();
  await backup(store.db, join(dir, "restore.sqlite"));
  metrics.backupMs = round(mark() - backupStarted);
  store.close();
  store = null;
  bank.close();
  bank = null;
  const restore = mark();
  store = open("restore.sqlite");
  bank = simulatedBank(dir);
  assert.equal(
    store.db.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  assert.deepEqual(store.db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(
    store.db.prepare("SELECT count(*) AS n FROM orders").get().n,
    50,
  );
  metrics.reopenWithChecksMs = round(mark() - restore);
  await group("replay", 50, async (i) => {
    const saved = store.place(sessions[i], payloads[i]);
    assert.equal(saved.id, orders[i].id);
    assert.equal(
      (await capture(i)).payment.reference,
      receipts[i].payment.reference,
    );
    assert.equal(store.order(sessions[i], saved.id).totalCents, 2495 + i);
  });
  function count(file, sql) {
    const db = new DatabaseSync(join(dir, file), { readOnly: true });
    try {
      return db.prepare(sql).get().n;
    } finally {
      db.close();
    }
  }
  metrics.ordersAfterReplay = store.db
    .prepare("SELECT count(*) AS n FROM orders")
    .get().n;
  metrics.reservations = count(
    "simulated-warehouse.sqlite",
    "SELECT count(*) AS n FROM moves WHERE stage='reserve'",
  );
  metrics.intents = count(
    "simulated-provider.sqlite",
    "SELECT count(*) AS n FROM simulation WHERE scope='intents'",
  );
  metrics.testReceiptCents = total;
  for (const n of [
    metrics.ordersAfterReplay,
    metrics.reservations,
    metrics.intents,
  ])
    assert.equal(n, 50);
  metrics.maxRssMiB = round(process.resourceUsage().maxRSS / 1024);
  console.log(JSON.stringify({ ...metrics, status: "PASS" }, null, 2));
} finally {
  store?.close();
  bank?.close();
  inventory?.close();
  rmSync(dir, { recursive: true, force: true });
}
