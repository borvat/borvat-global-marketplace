import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { settlement } from "../../../packages/markets/settlement.mjs";
import { merchantCSV, readDesk } from "../src/lib/commercial/merchant-desk";
import { readStatementPages } from "../src/lib/commercial/statement-pages";
import { register } from "../../../tests/commerce-server/_statement-pages-support.mjs";
import { sample } from "../../../tests/commerce-server/_settlement-support.mjs";

const seller = "example";
const company = "company";
const scope = "test-settlement-pages-v1";
const sunday = Date.parse("2026-12-06T22:59:59.999Z");
const asOf = Date.parse("2026-12-14T11:00Z");
function volume(n = 5000) {
  const sales = Array.from({ length: n }, (_, i) => ({
    seller,
    company,
    order: "order-" + i,
    createdAt: sunday - 86400000,
    currency: "EUR",
    grossCents: 500,
    feeCents: 50,
    state: "matched",
    claims:
      i === 0 ? [{ id: "oldest-return", openedAt: sunday, amountCents: 500, status: "open" }] : [],
    parts: [
      {
        parcel: "parcel-" + i,
        receivedAt: i % 2 ? sunday + 1 : sunday,
        grossCents: 500,
        feeCents: 50,
      },
    ],
  }));
  return readDesk(
    { name: "Sample", tasks: [], summary: settlement({ seller, company, asOf, sales }) },
    seller,
  );
}
function responses(input = volume(212)) {
  const {
    tasks,
    name,
    summary: { asOf, deliveries, weeks, claims, transfers, ...summary },
  } = input;
  const parts = [tasks, deliveries, weeks, claims, transfers];
  const header = { name, summary };
  const sizes = parts.map((p) => p.length);
  const rows = parts.flat();
  const revision = createHash("sha256")
    .update(JSON.stringify([scope, header, sizes, rows]))
    .digest("hex");
  const common = { scope, revision, asOf, seller, company };
  const calls: string[] = [];
  async function request(p) {
    calls.push(p.action);
    if (p.action === "open" && p.revision === revision) return { ...common, action: "current" };
    if (p.action === "finish") return structuredClone({ ...common, action: "finish", header });
    const offset = p.offset ?? 0;
    return structuredClone({
      ...common,
      action: "page",
      offset,
      ...(!offset && { sizes }),
      rows: rows.slice(offset, offset + 100),
    });
  }
  return { request, calls };
}
test("The browser reconstructs 5,000 orders before the ordinary checks. A current refresh takes one call and leaves every exported row unchanged", async () => {
  const expected = volume();
  const { calls, request } = responses(expected);
  const data = await readStatementPages(request, seller);
  assert.deepEqual(data, expected);
  assert.equal(merchantCSV(data.summary), merchantCSV(expected.summary));
  assert.equal(calls.length, 52);
  assert.equal(calls.at(-1), "finish");
  assert.equal(data.summary.upcomingCents, 1124500);
  assert.equal(data.summary.laterCents, 1125000);
  calls.length = 0;
  const newer = await readStatementPages(
    async (input) => ({ ...(await request(input)), asOf: asOf + 1 }),
    seller,
    data,
  );
  assert.deepEqual(calls, ["open"]);
  assert.equal(newer.summary.asOf, asOf + 1);
  assert.equal(merchantCSV(newer.summary), merchantCSV(data.summary));
  assert.ok(Object.isFrozen(data.summary.deliveries[0]));
});
test("Actual HTTP projections survive a second read, a hold and expiry. A stale finish or a missing reply publishes nothing", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  const { ok } = await register(f);
  const request = async (input) => (await ok(input)).body;
  const initial = await readStatementPages(request, f.sellerId);
  assert.deepEqual(initial, f.view());
  assert.deepEqual(await readStatementPages(request, f.sellerId, initial), initial);
  await assert.rejects(
    readStatementPages(async (input) => {
      if (input.action === "finish") f.register();
      return request(input);
    }, f.sellerId),
  );
  assert.equal(initial.summary.heldCents, 0);
  const updated = await readStatementPages(request, f.sellerId, initial);
  assert.deepEqual(updated, f.view());
  assert.equal(updated.summary.heldCents, 501);
  f.set("2026-12-15T10:00Z");
  const released = await readStatementPages(request, f.sellerId, updated);
  assert.equal(released.summary.expiredCents, 501);
  await assert.rejects(
    readStatementPages(async (p) => (p.action === "finish" ? null : request(p)), f.sellerId),
  );
});

test("Missing, repeated or mixed pages, unsupported metadata and altered amounts are rejected before display", async () => {
  const { request } = responses();
  await assert.rejects(readStatementPages(request, "sibling"));
  for (const edit of [
    (r) => ({ ...r, offset: 0 }),
    (r) => ({ ...r, offset: 200 }),
    (r) => ({ ...r, rows: r.rows.slice(1) }),
    (r) => ({ ...r, rows: [...r.rows, r.rows[0]] }),
    (r) => ({ ...r, rows: r.rows.toReversed() }),
    (r) => ({ ...r, sizes: [] }),
    (r) => ({ ...r, seller: "sibling" }),
    (r) => ({ ...r, company: "different" }),
    (r) => ({ ...r, scope: "not-the-same" }),
    (r) => ({ ...r, revision: "1".repeat(64) }),
    (r) => ({ ...r, asOf: asOf - 1 }),
    (r) => ({ ...r, action: "current" }),
    () => null,
  ]) {
    await assert.rejects(
      readStatementPages(async (p) => {
        const r = await request(p);
        return p.action === "page" && p.offset === 100 ? edit(r) : r;
      }, seller),
    );
  }
  for (const edit of [
    (r) => ({ ...r, sizes: [0, 0, 0, 0, 0] }),
    (r) => ({ ...r, sizes: [1, 25000, 0, 0, 0] }),
    (r) => ({ ...r, sizes: [0, NaN, 0, 0, 0] }),
    (r) => ({ ...r, header: {} }),
  ]) {
    let count = 0;
    await assert.rejects(
      readStatementPages(async (p) => {
        count++;
        return edit(await request(p));
      }, seller),
    );
    assert.equal(count, 1);
  }
  for (const edit of [
    (r) => ({ ...r, asOf: asOf - 1 }),
    (r) => ({ ...r, company: "different" }),
    (r) => ({ ...r, revision: "0".repeat(64) }),
    (r) => ({ ...r, header: { ...r.header, name: "altered" } }),
    (r) => ({ ...r, header: { ...r.header, summary: { ...r.header.summary, asOf } } }),
  ]) {
    await assert.rejects(
      readStatementPages(async (p) => {
        const r = await request(p);
        return p.action === "finish" ? edit(r) : r;
      }, seller),
    );
  }
  const penny = volume(212);
  penny.summary.upcomingCents!++;
  await assert.rejects(
    readStatementPages(responses(penny).request, seller),
    /INVALID_MERCHANT_DESK/,
  );
});
test("A conditional read needs a verified previous model for this seller, no clock regression, no lapsed ticket and the same Amsterdam day", async () => {
  const f = volume(4);
  const { request } = responses(f);
  const prior = await readStatementPages(request, seller);
  const refresh = async (patch: object, model = prior) =>
    readStatementPages(
      async (p) => {
        assert.equal(p.action, "open");
        const reply = await request(p);
        return { ...reply, ...patch };
      },
      seller,
      model,
    );
  for (const edit of [
    { seller: "sibling" },
    { company: "different" },
    { revision: "0".repeat(64) },
    { asOf: asOf - 1 },
    { asOf: asOf + 86400000 },
    { rows: [] },
  ]) {
    await assert.rejects(refresh(edit));
  }
  let queried: string | undefined;
  const copy = structuredClone(prior);
  copy.summary.heldCents = 0;
  const actual = await readStatementPages(
    async (p) => {
      if (p.action === "open") queried = p.revision;
      return request(p);
    },
    seller,
    copy,
  );
  assert.equal(queried, undefined);
  assert.equal(actual.summary.heldCents, 500);
  const expires = prior.summary.claims[0].deadline!;
  f.summary.asOf = expires - 1;
  // Build a fresh statement on that day to isolate the sub-day expiry.
  const sample = await readStatementPages(
    responses({
      ...f,
      summary: {
        ...f.summary,
        date: "2026-12-26",
        next: "2026-12-30",
        upcomingCents: 1300,
        laterCents: 0,
      },
    }).request,
    seller,
  );
  const onDay = responses(sample);
  await assert.rejects(
    readStatementPages(
      async (p) => ({ ...(await onDay.request(p)), asOf: expires }),
      seller,
      sample,
    ),
  );
});
test("A merchant must never receive a larger hold or credit than its order, even when the weekly totals add up", async () => {
  const f = volume(8);
  const s = f.summary;
  s.claims[0].amountCents++;
  s.weeks[0].offsetCents++;
  s.weeks[0].remainingCents--;
  s.heldCents++;
  s.upcomingCents!--;
  await assert.rejects(readStatementPages(responses(f).request, seller), /INVALID_MERCHANT_DESK/);
  const second = volume(8);
  const r = second.summary;
  r.claims[0].status = "credited";
  r.claims[0].feeRestoredCents = 51;
  r.heldCents = 0;
  r.creditedCents = 500;
  r.restoredCents = 51;
  r.weeks[0].offsetCents -= 51;
  r.weeks[0].remainingCents += 51;
  r.upcomingCents! += 51;
  await assert.rejects(
    readStatementPages(responses(second).request, seller),
    /INVALID_MERCHANT_DESK/,
  );
});
