import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { annualFiles } from "../../packages/commerce-server/annual-goods.mjs";
import {
  yearReview,
  sampleYear,
} from "../../scripts/commerce-integration/lab/year-check.mjs";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { testSalesCatalog } from "./_sales-catalog.mjs";
import { ORIGIN } from "./_payments-support.mjs";

const summary = (book, id = "demo-a") => annualFiles(book, id).original.summary;
const checksum = ({ digest, ...body }) =>
  assert.equal(
    digest,
    createHash("sha256").update(JSON.stringify(body)).digest("hex"),
  );

test("annual synthetic goods examples distinguish 29 at EUR 2000, 30 at EUR 1 and 1 at EUR 2000.01", () => {
  const book = sampleYear();
  for (const [seller, n, total, count, amount, threshold] of [
    ["demo-a", 29, 200000, true, true, true],
    ["demo-b", 30, 100, false, true, false],
    ["sample-c", 1, 200001, true, false, false],
    ["sample-d", 33, 250000, false, false, false],
  ]) {
    const r = summary(book, seller);
    assert.deepEqual(
      [
        r.sales,
        r.amountCents,
        r.countBelow30,
        r.amountAtMost2000,
        r.goodsThresholdMet,
      ],
      [n, total, count, amount, threshold],
    );
    assert.equal(r.quarters.length, 4);
    assert.equal(
      r.quarters.reduce((a, q) => a + q.sales, 0),
      n,
    );
    assert.equal(
      r.quarters.reduce((a, q) => a + q.amountCents, 0),
      total,
    );
    assert.equal(
      r.otherExclusion,
      book.sellers.find((x) => x.seller === seller).otherExclusion,
    );
  }
  const base = summary(book);
  book.sellers[0].otherExclusion = "separate-example";
  assert.deepEqual(summary(book), {
    ...base,
    otherExclusion: "separate-example",
  });
  const combined = annualFiles(book, "demo-a");
  assert.equal(combined.original.outlets, 2);
  assert.equal(combined.correction.summary.otherExclusion, "separate-example");
  assert.equal(combined.correction.summary.goodsThresholdMet, false);
});
test("one-cent replacement affects one eligible seller, quarter and edition, in either direction", () => {
  const book = sampleYear();
  const pristine = structuredClone(book);
  for (const [id, amount, q, meets] of [
    ["demo-a", 200001, 4, false],
    ["sample-c", 200000, 1, true],
  ]) {
    const pair = annualFiles(book, id);
    checksum(pair.original);
    checksum(pair.correction);
    assert.equal(pair.correction.replaces, pair.original.digest);
    assert.equal(pair.correction.summary.sales, pair.original.summary.sales);
    assert.equal(pair.correction.summary.amountCents, amount);
    assert.equal(pair.correction.summary.goodsThresholdMet, meets);
    assert.equal(pair.correction.submission, false);
    assert.equal(pair.correction.edition, 2);
    assert.deepEqual(pair.correction.changed, [
      {
        before: pair.original.summary.quarters[q - 1],
        after: pair.correction.summary.quarters[q - 1],
      },
    ]);
    assert.doesNotMatch(
      JSON.stringify(pair),
      /address|customer|phone|email|liability|activity|example-a-west|demo-b/,
    );
    const reordered = structuredClone(book);
    reordered.activities.reverse();
    reordered.sellers.reverse();
    reordered.edits.reverse();
    assert.deepEqual(annualFiles(reordered, id), pair);
  }
  assert.equal(annualFiles(book, "demo-b").correction, null);
  assert.deepEqual(book, pristine);
  const own = annualFiles(book, "demo-a");
  book.activities.find((a) => a.shop === "example-b").amountCents = 999;
  assert.deepEqual(annualFiles(book, "demo-a"), own);
});
test("the Amsterdam calendar includes the local first midnight and excludes the next year's midnight", () => {
  const book = sampleYear();
  book.activities = [
    "2024-12-31T22:59:59.999Z",
    "2024-12-31T23:00:00.000Z",
    "2025-03-31T21:59:59.999Z",
    "2025-03-31T22:00:00.000Z",
    "2025-06-30T21:59:59.999Z",
    "2025-06-30T22:00:00.000Z",
    "2025-09-30T21:59:59.999Z",
    "2025-09-30T22:00:00.000Z",
    "2025-12-31T22:59:59.999Z",
    "2025-12-31T23:00:00.000Z",
  ].map((at, i) => ({
    at,
    amountCents: 2 ** i,
    activity: "a-" + i,
    shop: "example-a-west",
  }));
  book.edits = [
    {
      activity: "a-0",
      shop: "example-a-west",
      priorVersion: 1,
      priorCents: 1,
      amountCents: 200001,
    },
  ];
  const row = summary(book);
  assert.deepEqual(
    row.quarters.map((q) => [q.quarter, q.sales, q.amountCents]),
    [
      [1, 2, 6],
      [2, 2, 24],
      [3, 2, 96],
      [4, 2, 384],
    ],
  );
  assert.equal(row.sales, 8);
  assert.equal(row.amountCents, 510);
  assert.equal(annualFiles(book, "demo-a").correction, null);
  book.year = 2024;
  assert.equal(summary(book).amountCents, 1);
  assert.equal(
    annualFiles(book, "demo-a").correction.summary.amountCents,
    200001,
  );
});
test("an amount replacement counts once and a withdrawal removes a sale, with no inference on an empty year", () => {
  const book = sampleYear();
  const last = book.edits[1];
  book.edits.push({
    ...last,
    priorVersion: 2,
    priorCents: last.amountCents,
    amountCents: null,
  });
  const { correction } = annualFiles(book, "sample-c");
  assert.equal(correction.summary.amountCents, 0);
  assert.equal(correction.summary.sales, 0);
  assert.equal(correction.summary.goodsThresholdMet, null);
  assert.equal(correction.changed.length, 1);
  book.edits.push({
    ...last,
    priorVersion: 3,
    priorCents: null,
    amountCents: 20,
  });
  assert.throws(() => annualFiles(book, "sample-c"), /YEAR_FIXTURE_INVALID/);
});

test("invalid mappings, repeated activity keys, cross-outlet revisions and stale versions are rejected", () => {
  const cases = [
    (x) => x.sellers.push({ ...x.sellers[0], shops: ["fourth-shop"] }),
    (x) => x.sellers[1].shops.push(x.sellers[0].shops[1]),
    (x) => (x.sellers[1].otherExclusion = true),
    (x) => (x.sellers[0].name = "invented"),
    (x) => (x.activities[0].activity = x.activities.at(-1).activity),
    (x) => (x.activities[0].at = "2025-02-29T10:00:00.000Z"),
    (x) => (x.activities[0].at = "2025-05-01"),
    (x) => (x.activities[0].shop = "unknown"),
    (x) => (x.activities[0].buyer = "buyer"),
    (x) => (x.activities[0].amountCents = -1),
    (x) => (x.activities[0].amountCents = 1.25),
    (x) => (x.activities[0].amountCents = Number.MAX_SAFE_INTEGER),
    (x) => x.edits.push({ ...x.edits[0] }),
    (x) => (x.edits[0].activity = "absent"),
    (x) => (x.edits[0].shop = "example-a-west"),
    (x) => (x.edits[0].shop = "example-b"),
    (x) => (x.edits[0].priorVersion = 2),
    (x) => x.edits[0].priorCents++,
    (x) => x.edits[0].amountCents--,
    (x) => (x.edits[0].amountCents = Number.NaN),
    (x) => (x.edits[0].at = "2025-03-31T23:30:00.000Z"),
    (x) => (x.year = "2025"),
  ];
  for (const mutate of cases) {
    const book = sampleYear();
    mutate(book);
    assert.throws(
      () => annualFiles(book, "demo-a"),
      /YEAR_FIXTURE_INVALID/,
      mutate.toString(),
    );
  }
  assert.throws(
    () => annualFiles(sampleYear(), "absent"),
    /YEAR_FIXTURE_INVALID/,
  );
});

function ui(t) {
  const lab = setupLab(testSalesCatalog(), { inviteThird: true });
  t.after(lab.close);
  const { store: s } = lab;
  const book = yearReview(s);
  const tokens = Object.fromEntries(
    ["admin", "demo-a", "demo-b", "demo-c", "guest"].map((id) => [
      id,
      s.createSession(id === "guest" ? undefined : id).token,
    ]),
  );
  const call = (user, data, mode = "on") => {
    const secure = mode === "https",
      origin = secure ? "https://example.test" : ORIGIN;
    const handle = createCommerceHandler({
      store: s,
      origin,
      testYear: mode === "disabled" ? null : book,
    });
    return handle(
      new Request(
        origin + "/api/commerce/" + (data ? "year-check" : "offers"),
        {
          method: data ? "POST" : "GET",
          headers: {
            origin,
            "content-type": "application/json",
            cookie: (secure ? "__Host-" : "") + "borvat-test=" + tokens[user],
          },
          ...(data && { body: JSON.stringify(data) }),
        },
      ),
    );
  };
  return { s, book, tokens, call };
}
const request = (row, version = "original") => ({
  seller: row.seller,
  digest: row[version].digest,
  edition: row[version].edition,
});

test("lab preview and export are scoped to the active shop, including revised data. The invitee sees no example", async (t) => {
  const { s, book, tokens, call } = ui(t);
  const admin = (await (await call("admin")).json()).annual;
  assert.deepEqual(
    admin.map((r) => r.seller),
    ["demo-a", "demo-b", "sample-c", "sample-d"],
  );
  assert.deepEqual((await (await call("demo-a")).json()).annual, [admin[0]]);
  assert.deepEqual((await (await call("demo-b")).json()).annual, [admin[1]]);
  assert.deepEqual(book.list(tokens["demo-c"]), []);
  const input = request(admin[0], "correction");
  const res = await call("demo-a", input);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = await res.json();
  assert.deepEqual(body, annualFiles(sampleYear(), "demo-a").correction);
  checksum(body);
  const original = await (await call("admin", request(admin[0]))).json();
  assert.equal(original.digest, body.replaces);
  for (const id of ["demo-b", "demo-c", "guest"])
    assert.equal((await call(id, input)).status, 403);
  for (const row of admin.slice(1))
    assert.equal((await call("demo-a", request(row))).status, 403);
  assert.equal(
    (await call("demo-a", { ...input, digest: "changed" })).status,
    409,
  );
  assert.equal(
    (await call("demo-b", { ...request(admin[1]), edition: 2 })).status,
    409,
  );
  for (const patch of [
    { amountCents: 1 },
    { edition: 3 },
    { seller: [] },
    { digest: 5 },
    { edits: [] },
  ]) {
    assert.equal((await call("admin", { ...input, ...patch })).status, 422);
  }
  s.db.prepare("UPDATE sellers SET state='suspended' WHERE id='demo-a'").run();
  assert.deepEqual(book.list(tokens["demo-a"]), []);
  assert.equal((await call("demo-a", input)).status, 403);
  assert.equal((await call("admin", input)).status, 200);
  assert.equal(s.db.prepare("SELECT count(*) n FROM orders").get().n, 0);
});
test("no annual training feed or export is mounted on the normal or HTTPS service", async (t) => {
  const { book, tokens, call } = ui(t);
  const req = request(book.list(tokens.admin)[0]);
  for (const mode of ["https", "disabled"]) {
    const view = await call("admin", null, mode);
    assert.equal(view.status, 200);
    assert.equal((await view.json()).annual, undefined);
    assert.equal((await call("admin", req, mode)).status, 404);
  }
});
