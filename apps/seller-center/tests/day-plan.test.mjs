import assert from "node:assert/strict";
import test from "node:test";
import {
  createDesk,
  dispatch,
  command,
  cutoff,
  saveDesk,
  statement,
  holdDeadline,
  companyUsage,
} from "../src/workflows.mjs";
import { dayPlan, viewAt, nextRefresh, timeLeft } from "../src/day-plan.mjs";
const step = (s, k, p, at = s.at) => dispatch(s, command(s, k, p, at));
function send(s, count = 3) {
  const ids = s.orders.slice(0, count).map((o) => o.id);
  for (const k of ["pick", "pack", "label", "handOver"])
    s = step(s, k, { ids });
  return s;
}
const minute = 60000,
  day = 86400000;
const task = (s, k) => dayPlan(s).tasks.find((row) => row.kind === k);
const respond = (s, id) =>
  step(s, "reply", { id, message: "Ik kijk de levering voor u na." });
test("nearest action uses the earlier service deadline first, then a group of orders, without sending or prioritising by revenue", () => {
  const s = createDesk(),
    seed = structuredClone(s),
    list = dayPlan(s);
  assert.equal(list.first.kind, "support");
  assert.equal(list.first.ref, "QS-N-1");
  assert.equal(list.first.at, s.at + 60 * minute);
  assert.equal(list.first.count, 4);
  assert.equal(list.first.late, 0);
  assert.equal(list.cutoff, cutoff);
  assert.equal(list.due, 3);
  assert.equal(list.active, 9);
  assert.deepEqual(s, seed);
  const next = respond(s, "QS-N-1");
  const plan = dayPlan(next);
  assert.equal(plan.first.kind, "orders");
  assert.equal(plan.first.at, cutoff);
  assert.equal(plan.first.count, 3);
  assert.equal(task(next, "support").count, 3);
  assert.equal(task(next, "invoices").count, 3);
  assert.equal(task(next, "products").count, 2);
  assert.equal(task(next, "inspection").ref, "RT-N-103");
  assert.equal(task(next, "products").ref, "N-5007");
  const reordered = structuredClone(next);
  reordered.orders.reverse();
  reordered.messages.reverse();
  reordered.products.reverse();
  assert.deepEqual(dayPlan(reordered), plan);
});
test("the cutoff only counts open handovers and the dashboard never reports tomorrow's work as complete", () => {
  const s = send(createDesk());
  const plan = dayPlan(s);
  assert.equal(plan.cutoff, cutoff + day);
  assert.equal(plan.active, 6);
  assert.equal(plan.due, 0);
  assert.equal(timeLeft(plan.cutoff, s.at), 26 * 3600 + 15 * 60);
  assert.equal(task(s, "orders").count, 6);
  assert.equal(task(s, "orders").label, "openOrders");
  assert.equal(timeLeft(plan.cutoff, plan.cutoff - 1), 1);
  assert.equal(timeLeft(plan.cutoff, plan.cutoff), 0);
  const done = dayPlan(send(createDesk(), 9));
  assert.equal(done.cutoff, null);
  assert.equal(timeLeft(done.cutoff, s.at), null);
  assert.ok(!done.tasks.some((r) => r.kind === "orders"));
});
test("a missed deadline and midnight advance without mutating any journal, amount, order or company allowance", () => {
  const s = createDesk(),
    raw = saveDesk(s);
  const pulse = nextRefresh(s);
  assert.equal(pulse, s.at + minute);
  const before = viewAt(s, s.at + 60 * minute - 1);
  assert.equal(nextRefresh(before), s.at + 60 * minute);
  assert.equal(dayPlan(before).first.late, 0);
  const after = viewAt(s, s.at + 60 * minute);
  assert.equal(dayPlan(after).first.late, 1);
  assert.equal(nextRefresh(viewAt(s, cutoff - 1)), cutoff);
  const missed = viewAt(s, cutoff);
  assert.equal(task(missed, "orders").late, 3);
  const midnight = Date.parse("2026-12-20T23:00:00Z");
  assert.equal(nextRefresh(viewAt(s, midnight - 1)), midnight);
  assert.equal(dayPlan(viewAt(s, midnight - 1)).due, 3);
  const monday = viewAt(s, midnight);
  assert.equal(dayPlan(monday).due, 9);
  assert.equal(task(monday, "orders").late, 3);
  const shelf = (x) => ({
    noord: { s: x, storage: "storage" },
    atelier: { s: createDesk("atelier"), storage: "storage" },
  });
  assert.equal(companyUsage("noord", shelf(s)).weeks[0].quantity, 10);
  const renewed = companyUsage("noord", shelf(monday));
  assert.equal(renewed.weeks[0].quantity, 0);
  assert.equal(renewed.weeks[0].from, "2026-12-21");
  assert.deepEqual(
    companyUsage("noord", shelf(s)).weeks,
    renewed.weeks.slice(1),
  );
  assert.equal(saveDesk(s), raw);
  assert.equal(saveDesk(monday), raw);
  assert.deepEqual(statement(s, monday.at), statement(monday));
  assert.throws(() => viewAt(s, s.at - 1));
  assert.equal(viewAt(s, s.at), s);
});
test("a visible inspection stays actionable after condition entry until a remedy is chosen. Pending checks are a separate task", () => {
  const s = createDesk();
  const a = step(s, "inspect", { id: "RT-N-103", condition: "sealed" });
  assert.equal(task(a, "inspection").label, "decision");
  assert.equal(task(a, "inspection").count, 1);
  assert.equal(task(a, "pendingChecks"), undefined);
  const b = step(a, "decision", {
    id: "RT-N-103",
    choice: "repair",
    explanation: "damage",
  });
  assert.equal(task(b, "inspection"), undefined);
  assert.equal(task(b, "pendingChecks").count, 1);
  assert.equal(task(b, "finance").label, "needsAttention");
  assert.equal(statement(b).blocked, true);
  const c = step(b, "checkPack", {
    id: "RT-N-103",
    number: 1,
    scan: null,
    units: null,
    condition: "sealed",
    control: "safety",
    previous: null,
  });
  assert.equal(task(c, "pendingChecks"), undefined);
  assert.equal(dayPlan(c).alerts, 1);
  assert.equal(task(c, "finance").count, 1);
});
test("stock suggestions use available whole packs, omit paused or draft items and honour warnings preferences", () => {
  let s = createDesk("atelier");
  assert.equal(task(s, "products").ref, "A-5007");
  const p = s.products[0];
  s = step(s, "edit", {
    sku: p.sku,
    priceCents: p.priceCents,
    stock: 2,
    service: p.service,
    state: "live",
  });
  assert.equal(task(s, "products").count, 3);
  // Both have zero available. The stable SKU order resolves this tie.
  assert.equal(task(s, "products").ref, "A-5007");
  const other = s.products.find((item) => item.sku === "A-5007");
  s = step(s, "edit", {
    sku: other.sku,
    priceCents: other.priceCents,
    stock: 2,
    service: other.service,
    state: "live",
  });
  assert.equal(task(s, "products").ref, p.sku);
  assert.equal(task(s, "products").free, 0);
  const quiet = step(s, "preference", { field: "warnings", value: false });
  assert.ok(!task(quiet, "products"));
  assert.equal(dayPlan(quiet).first.ref, "QS-A-1");
  assert.throws(() => dayPlan({ ...s, shop: "noord" }), /scope/);
  assert.throws(
    () => dayPlan({ ...s, messages: createDesk().messages }),
    /scope/,
  );
  assert.throws(() => dayPlan(s, statement(createDesk())), /scope/);
});
test("an open 20-day hold changes at its actual local deadline. A handed-in return stays reserved", () => {
  const s = createDesk();
  const id = "BV-N-984",
    o = s.orders.find((o) => o.id === id);
  const claim = step(
    s,
    "openReturn",
    { id, qty: 1, reason: "size" },
    s.at + 13243,
  );
  const at = holdDeadline(claim.at);
  const instant = viewAt(claim, at - 2);
  assert.equal(nextRefresh(instant), at);
  const after = viewAt(claim, at);
  assert.equal(
    statement(instant).heldCents - statement(after).heldCents,
    o.priceCents,
  );
  const onRoute = step(claim, "inTransit", { id: claim.returns[0].id });
  assert.equal(
    statement(viewAt(onRoute, at)).heldCents,
    statement(instant).heldCents,
  );
});
