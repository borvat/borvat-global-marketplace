// Opt-in local load exercise. No staged production files, real invoices or
// network services. Run with the same no-external-network preload as tests.
import assert from "node:assert/strict";
import { start } from "../../tests/commerce-server/_lab-support.mjs";
import { installInvoiceRoutes } from "../../packages/commerce-server/test-invoicing.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { ORIGIN } from "../../tests/commerce-server/_payments-support.mjs";
import { invoicePreviewCsv } from "../../packages/markets/invoice-usage.mjs";
const clean = [];
const checkpoints = new Map([
  [1, 0],
  [50, 230],
  [51, 235],
  [1001, 3357],
  [1999, 5353],
  [2000, 5355],
  [2001, 5357],
  [5000, 11355],
]);
const elapsed = (t) => Math.round((performance.now() - t) * 100) / 100;
try {
  const { s, a, b, admin, provider, place } = start(
    {
      after(fn) {
        clean.push(fn);
      },
    },
    5990,
    5200,
  );
  let clock = Date.parse("2026-12-06T21:15:00Z");
  s.now = () => clock;
  const book = (s.testInvoicing = installInvoiceRoutes(s));
  book.configure(a, {
    seller: "seller-a",
    route: "delegated",
    version: 0,
    acknowledged: true,
  });
  const request = createCommerceHandler({
    store: s,
    origin: ORIGIN,
    testMerchants: { scope: "test-merchant-desk-v1" },
    payments: { provider, enableTestCapture: true },
  });
  const read = async (body) => {
    const t = performance.now();
    const res = await request(
      new Request(
        ORIGIN +
          "/api/commerce/" +
          (body ? "merchant-invoice-pages" : "merchant-invoicing"),
        {
          method: body ? "POST" : "GET",
          headers: {
            cookie: "borvat-test=" + a,
            "content-type": "application/json",
            origin: ORIGIN,
          },
          body: body && JSON.stringify(body),
        },
      ),
    );
    const payload = await res.text();
    assert.equal(res.status, 200);
    return {
      value: JSON.parse(payload),
      ms: elapsed(t),
      bytes: Buffer.byteLength(payload),
    };
  };
  const ids = [];
  let initial;
  for (let n = 1; n <= 5000; n++) {
    clock += 1000;
    const { id } = await place("a1", "pre-scale-" + n);
    ids.push(id);
    await testCapture(s, admin, id, provider);
    for (const action of ["pick", "pack", "ship", "invoice", "receipt"]) {
      const response = await s.executePortion(
        a,
        id,
        "seller-a",
        action,
        {},
        action,
      );
      assert.equal(response.command.state, "completed");
    }
    if (n % 250 === 0) console.log("Processed:", n);
    if (checkpoints.has(n)) {
      const observations = [];
      for (let j = 0; j < 3; j++) {
        const { value: item, ms, bytes } = await read();
        assert.equal(item.orders.length, Math.min(n, 50));
        assert.equal(item.page?.total ?? item.orders.length, n);
        assert.equal(item.usage.weeks.length, 1);
        assert.equal(item.usage.weeks[0].quantity, n);
        assert.equal(item.usage.weeks[0].feeCents, checkpoints.get(n));
        assert(bytes < 20000);
        observations.push({
          ms,
          bytes,
          rows: item.orders.length,
          cents: item.usage.weeks[0].feeCents,
        });
        initial = item;
      }
      console.log(JSON.stringify({ n, observations }));
    }
  }
  const revision = initial.page.revision;
  const summary = initial.usage.weeks[0];
  const week = summary.from;
  const page = async (action, offset, rest = {}) =>
    (await read({ action, offset, revision, ...rest })).value;
  const t = performance.now();
  const documents = [];
  for (let i = 0; i < ids.length; i += 50) {
    const value = await page("documents", i, { query: "" });
    assert.equal(value.total, ids.length);
    documents.push(...value.rows.map((r) => r.order));
  }
  assert.deepEqual(documents, ids.toReversed());
  const ms = elapsed(t);
  const original = await page("originals", 4950, {
    week,
    query: "",
    paidOnly: true,
  });
  assert.equal(original.total, 4990);
  assert.equal(original.rows.length, 40);
  assert.equal(original.rows.at(-1).order, ids.at(-1));
  assert.equal(original.rows.at(-1).position, 5000);
  const lookup = await page("documents", 0, { query: ids[0].toUpperCase() });
  assert.equal(lookup.total, 1);
  assert.equal(lookup.rows[0].order, ids[0]);
  const startCsv = performance.now();
  const originals = [];
  for (let i = 0; i < summary.quantity; i += 250) {
    const data = await page("csv", i, { week });
    assert.equal(data.total, summary.quantity);
    for (const row of data.rows) {
      assert.deepEqual(Object.keys(row).sort(), [
        "id",
        "position",
        "rateCents",
      ]);
      originals.push(row);
    }
  }
  assert.equal(originals[0].id, lookup.rows[0].invoice.id);
  const csv = invoicePreviewCsv({ ...summary, originals });
  assert(csv);
  assert.equal(csv.trimEnd().split("\r\n").length, 5001);
  assert(!csv.includes(ids[0]));
  const cents = originals.reduce((sum, row) => sum + row.rateCents, 0);
  assert.equal(cents, 11355);
  const csvMs = elapsed(startCsv);
  assert.equal(book.overview(b).orders.length, 0);
  console.log(
    JSON.stringify({
      documents: documents.length,
      pages: 100,
      documentsMs: ms,
      otherSeller: 0,
      paid: original.total,
      cents,
      lookup: lookup.total,
      csvRows: originals.length,
      csvPages: 20,
      csvBytes: Buffer.byteLength(csv),
      csvMs,
    }),
  );
} finally {
  for (const handler of clean.reverse()) handler();
}
