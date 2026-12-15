import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { registerFixture } from "./_invoice-pages-support.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { ORIGIN } from "./_payments-support.mjs";
import { invoicePreviewCsv } from "../../packages/markets/invoice-usage.mjs";

const options = (r) => ({
  docs: {
    action: "documents",
    offset: 0,
    revision: r.page.revision,
    query: "",
  },
  originals: {
    action: "originals",
    offset: 0,
    revision: r.page.revision,
    week: r.usage.weeks[0].from,
    query: "",
    paidOnly: false,
  },
  csv: {
    action: "csv",
    offset: 0,
    revision: r.page.revision,
    week: r.usage.weeks[0].from,
  },
});
async function json(response, status = 200) {
  const res = await response;
  const result = await res.json();
  assert.equal(res.status, status, JSON.stringify(result.error));
  if (status !== 200) assert.deepEqual(Object.keys(result), ["error"]);
  return result;
}

test("Weekly allowance, search, credits and projections stay complete over page boundaries", async (t) => {
  const { a, b, read, book, ids } = await registerFixture(t);
  const r = await json(read(a));
  assert.deepEqual(r.usage, book.list(a).usage);
  assert.equal(r.orders.length, 50);
  assert.equal(r.page.total, 65);
  const week = r.usage.weeks[0];
  assert.deepEqual([week.quantity, week.feeCents], [65, 305]);
  const { docs, originals, csv } = options(r);
  const next = await json(read(a, { ...docs, offset: 50 }));
  assert.deepEqual(
    [...r.orders, ...next.rows].map((x) => x.order),
    ids.toReversed(),
  );
  const first = next.rows.at(-1);
  const credit = first.credits[0].id;
  for (const query of [
    credit.toLowerCase(),
    first.invoice.id.toUpperCase(),
    " " + ids[0] + " ",
  ]) {
    const hits = await json(read(a, { ...docs, query }));
    assert.equal(hits.total, 1);
    assert.deepEqual(hits.rows, [first]);
  }
  for (const query of ["%", credit, ".*"])
    assert.equal((await json(read(a, { ...originals, query }))).total, 0);
  assert.equal(
    (await json(read(a, { ...originals, query: ids[0] }))).rows[0].position,
    1,
  );
  const last = await json(
    read(a, { ...originals, paidOnly: true, offset: 50 }),
  );
  assert.equal(last.total, 55);
  assert.deepEqual(
    last.rows.map((d) => d.position),
    [61, 62, 63, 64, 65],
  );
  const file = await json(read(a, csv));
  assert.equal(file.rows.length, 65);
  const data = invoicePreviewCsv({ ...week, originals: file.rows });
  assert.equal(data.trim().split("\r\n").length, 66);
  assert(!data.includes(credit) && !data.includes(ids[0]));
  for (const key of ["position", "rateCents", "id"]) {
    const altered = structuredClone(file.rows);
    altered[10][key] = altered[9][key];
    assert.equal(invoicePreviewCsv({ ...week, originals: altered }), null);
  }
  const current = book.overview(a);
  current.orders[0].invoice.id = "WRONG";
  current.page.exportWeeks.length = 0;
  current.usage.weeks[0].feeCents = 0;
  book.page(a, docs).rows[0].order = "WRONG";
  assert.deepEqual(book.overview(a), r);
  assert.equal((await json(read(b))).orders.length, 0);
  assert.deepEqual(await json(read(a)), r);
});

test("Every page rechecks scope. No caller-defined seller, week arithmetic, export filter, size or foreign session", async (t) => {
  const { s, book, a, b, admin, buyer, read } = await registerFixture(t, 51);
  const { docs, originals, csv } = options(book.overview(a));
  const other = createCommerceHandler({ store: s, origin: ORIGIN });
  for (const body of [docs, originals, csv]) {
    await json(read("missing", body), 401);
    await json(read(buyer, body), 403);
    await json(read(admin, body), 403);
    await json(read(b, body), 409);
    await json(read(a, body, "merchant-invoice-pages?seller=seller-a"), 422);
    for (const bad of [
      { seller: "seller-a" },
      { limit: 51 },
      { offset: 1 },
      { offset: -1 },
      { offset: 0.1 },
      { offset: 500 },
      { offset: "50" },
      { revision: "!" },
      { action: ["documents"] },
      { version: 1 },
      { extra: true },
      { feeCents: 0 },
    ]) {
      await json(read(a, { ...body, ...bad }), 422);
    }
    const res = await other(
      new Request(ORIGIN + "/api/commerce/merchant-invoice-pages", {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          cookie: "borvat-test=" + a,
        },
        body: JSON.stringify(body),
      }),
    );
    assert.equal(res.status, 404);
  }
  for (const bad of [
    { ...docs, query: "x".repeat(151) },
    { ...originals, paidOnly: 1 },
    { ...originals, query: null },
    { ...docs, week: csv.week },
    { ...csv, query: "" },
    { ...csv, paidOnly: true },
    { ...csv, offset: 50 },
    { ...csv, week: "2026-12-01" },
    { ...csv, week: "today" },
  ])
    await json(read(a, bad), 422);
  s.approve(admin, "seller-a", "suspended");
  await json(read(a, csv), 403);
  await json(read(a), 403);
});

test("Mid-export writes, Amsterdam week changes and loss of hidden evidence invalidate the revision", async (t) => {
  const { a, issue, read, setTime, s, ids } = await registerFixture(t, 53);
  const r = await json(read(a));
  const { csv } = options(r);
  await issue();
  assert.equal(
    (await json(read(a, csv), 409)).error,
    "INVOICE_REGISTER_CHANGED",
  );
  const next = await json(read(a));
  assert.equal(next.page.total, 54);
  setTime(Date.parse("2026-12-06T23:00:00Z"));
  await json(read(a, options(next).originals), 409);
  const monday = await json(read(a));
  assert.deepEqual(
    monday.usage.weeks.map((x) => x.quantity),
    [0, 54],
  );
  const prior = { ...csv, revision: monday.page.revision };
  assert.equal((await json(read(a, prior))).total, 54);
  // A second SQLite connection updates no local total_changes counter.
  const second = new DatabaseSync(s.db.location());
  try {
    assert.equal(
      second
        .prepare("DELETE FROM audit WHERE resource=? AND action='invoice'")
        .run(ids[0]).changes,
      1,
    );
  } finally {
    second.close();
  }
  await json(read(a, prior), 409);
  const review = await json(read(a));
  assert.equal(review.usage.state, "review");
  assert.deepEqual(review.page.exportWeeks, []);
  assert(!JSON.stringify(review).includes("issuedAt"));
  await json(read(a, { ...csv, revision: review.page.revision }), 422);
  assert.equal(
    (
      await json(
        read(a, {
          ...options(r).docs,
          revision: review.page.revision,
          offset: 50,
        }),
      )
    ).rows.length,
    4,
  );
});
