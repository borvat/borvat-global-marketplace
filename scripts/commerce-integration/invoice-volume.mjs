/** Full synthetic originals through the test receiver, independent of sample
 * calculations. Never reads a company database or activates invoicing. */
import assert from "node:assert/strict";
import { start } from "../../tests/commerce-server/_lab-support.mjs";
import { installInvoiceRoutes } from "../../packages/commerce-server/test-invoicing.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import {
  reviewInvoiceWeeks,
  invoicePreviewCsv,
} from "../../packages/markets/invoice-usage.mjs";

const cleanup = [];
const expected = new Map([
  [1, 0],
  [10, 0],
  [11, 7],
  [20, 70],
  [25, 105],
  [26, 110],
  [125, 605],
  [126, 609],
  [250, 1105],
  [251, 1108],
  [1000, 3355],
  [1001, 3357],
]);
const result = {
  scope:
    "One synthetic seller, one week. Local test receiver, simulated capture, no legal issue, service deduction or transfer.",
  checkpoints: [],
  reads: [],
  duplicates: 0,
};
try {
  const { s, a, b, admin, provider, buyer, place } = start(
    {
      after(fn) {
        cleanup.push(fn);
      },
    },
    5990,
    1100,
  );
  const book = installInvoiceRoutes(s);
  s.testInvoicing = book;
  let clock = Date.parse("2026-12-06T22:30:00Z");
  s.now = () => clock;
  book.configure(a, {
    seller: "seller-a",
    route: "delegated",
    version: 0,
    acknowledged: true,
  });
  const act = (id, op, payload = {}) =>
    s.executePortion(a, id, "seller-a", op, payload, op);
  let latest;
  for (let n = 1; n <= 1001; n++) {
    clock += 1000;
    const { id } = await place("a1", "week-volume-" + n);
    latest = id;
    await testCapture(s, admin, id, provider);
    for (const action of ["pick", "pack", "ship", "invoice", "receipt"]) {
      const res = await act(id, action);
      assert.equal(res.command.state, "completed");
      assert.equal(res.command.dispatches, 1);
    }
    if (!expected.has(n)) continue;
    const r = book.list(a);
    const week = r.usage.weeks[0];
    assert.deepEqual(week, {
      from: "2026-11-30",
      through: "2026-12-06",
      quantity: n,
      feeCents: expected.get(n),
    });
    result.checkpoints.push({ count: n, cents: week.feeCents });
    console.error("Checked", n, "originals", week.feeCents, "cents");
  }
  const last = book.list(a);
  assert.equal(last.orders.length, 1001);
  assert.equal(new Set(last.orders.map((r) => r.invoice.id)).size, 1001);
  assert.equal(book.list(b).usage.weeks[0].quantity, 0);
  assert.equal(book.list(b).orders.length, 0);
  result.otherCompany = 0;
  const replay = await act(latest, "invoice");
  assert.equal(replay.command.dispatches, 1);
  s.requestReturn(buyer, latest, "a1", 1);
  s.seeReturn(a, latest, "seller-a");
  await act(latest, "return", { lineId: "pot-single", quantity: 1 });
  await act(latest, "credit");
  const after = book.list(a);
  assert.equal(after.orders.flatMap((row) => row.credits ?? []).length, 1);
  assert.deepEqual(after.usage, last.usage);
  const [lines] = reviewInvoiceWeeks(after.usage, after.orders);
  const file = invoicePreviewCsv(lines);
  assert.equal(
    file,
    invoicePreviewCsv(reviewInvoiceWeeks(last.usage, last.orders)[0]),
  );
  const csv = file.trim().split("\r\n").slice(1);
  assert.equal(csv.length, 1001);
  assert.equal(lines.originals.at(-1).order, latest);
  assert.equal(
    csv.reduce((sum, value) => sum + Number(value.split(",")[5]), 0),
    3357,
  );
  assert.equal(new Set(csv.map((value) => value.split(",")[4])).size, 1001);
  assert.doesNotMatch(
    file,
    /BVT-TEST-|email|buyer|address|@|CREDIT|-CR-|demo-b/iu,
  );
  result.exported = {
    rows: csv.length,
    cents: lines.feeCents,
    unchangedAfterCredit: true,
  };
  result.creditCount = 1;
  result.afterCreditCents = after.usage.weeks[0].feeCents;
  const audited = () => s.db.prepare("SELECT count(*) n FROM audit").get().n;
  const before = audited();
  for (let i = 0; i < 5; i++) {
    const at = performance.now();
    const x = book.list(a);
    result.reads.push(Number((performance.now() - at).toFixed(2)));
    assert.deepEqual(x, after);
  }
  result.medianReadMs = [...result.reads].sort((a, b) => a - b)[2];
  result.readEffects = audited() - before;
  assert.equal(result.readEffects, 0);
  clock = Date.parse("2026-12-06T23:00:00Z");
  const reset = book.list(a);
  assert.equal(reset.usage.weeks[0].quantity, 0);
  assert.equal(reset.usage.weeks[0].feeCents, 0);
  assert.deepEqual(reset.usage.weeks[1], last.usage.weeks[0]);
  result.afterMidnight = reset.usage.weeks;
  result.status = "PASS";
} finally {
  for (const close of cleanup.reverse()) close();
}
console.log(JSON.stringify(result));
