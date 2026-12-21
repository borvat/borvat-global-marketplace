import test from "node:test";
import assert from "node:assert/strict";
import {
  createDesk,
  experimentStart,
  dispatch,
  command,
  saveDesk,
  restoreDesk,
  usage,
  statement,
  planCheck,
  returnBacklog,
  serial,
  available,
} from "../src/workflows.mjs";

const apply = (s, kind, payload) =>
  dispatch(s, command(s, kind, payload, s.at + 1));
function sample({
  shop = "noord",
  condition = "sealed",
  choice = "refund",
  qty = 1,
  reason = "size",
  order = 984,
} = {}) {
  let s = createDesk(shop);
  const id = s.orders.find((o) => o.id.endsWith("-" + order)).id;
  s = apply(s, "openReturn", { id, qty, reason });
  const ticket = s.returns[0].id;
  s = apply(s, "receive", { id: ticket });
  s = apply(s, "inspect", { id: ticket, condition });
  if (choice)
    s = apply(s, "decision", {
      id: ticket,
      choice,
      explanation: choice === "refund" ? null : "damage",
    });
  return s;
}
function form(s, extra = {}) {
  const r = s.returns[0],
    sale = s.orders.find((o) => o.id === r.order);
  return {
    id: r.id,
    number: 1,
    scan: sale.gtin,
    units: sale.pack,
    control: "checked",
    condition: r.inspected,
    previous: null,
    ...extra,
  };
}
function balances(s) {
  return [
    s.products,
    s.products.map((p) => available(s, p)),
    s.invoices,
    s.credits,
    usage(s),
    statement(s, experimentStart + 250),
  ];
}
test("a sale keeps the pack GTIN, one recommendation per returned pack, nothing is put away or auctioned", () => {
  const s = sample();
  const sale = s.orders.find((o) => o.id.endsWith("-984"));
  assert.equal(sale.gtin, "0206400000224");
  const input = form(s, { scan: "0" + sale.gtin });
  const before = balances(s);
  const preview = planCheck(s, input);
  assert.equal(preview.next, "stockReview");
  assert.equal(preview.gtin, serial(sale.gtin));
  assert.equal(preview.pack, 2);
  assert.equal(preview.receivedAt, s.returns[0].receivedAt);
  assert.equal(preview.order, sale.id);
  assert.equal(preview.company, s.company);
  assert.equal(preview.seller, s.seller);
  assert.equal(preview.shop, s.shop);
  assert.equal(preview.ticket, s.returns[0].id);
  assert.equal(preview.number, 1);
  assert.equal(preview.sku, sale.sku);
  assert.equal(preview.credit, s.credits[0].id);
  assert.equal(preview.original, s.credits[0].original);
  assert.equal(preview.quarantined, true);
  assert.equal(s.checks.length, 0);
  const e = command(s, "checkPack", input, s.at + 1),
    saved = dispatch(s, e);
  assert.deepEqual(saved.checks, [{ ...preview, checkedAt: s.at + 1 }]);
  assert.equal(dispatch(saved, e), saved);
  assert.deepEqual(before, balances(saved));
  assert.deepEqual(restoreDesk(s.shop, saveDesk(saved)), saved);
  assert.throws(() => apply(saved, "checkPack", input), /stale/);
  assert.throws(
    () => planCheck(saved, { ...input, previous: preview.ref }),
    /unchanged/,
  );
});
test("a mixed parcel keeps two independent packs, a repeated count does not replace history", () => {
  const s = sample({ qty: 2, condition: "mixed" });
  const input = form(s, { number: 2, condition: "opened" });
  const a = apply(s, "checkPack", input);
  assert.equal(a.checks[0].next, "boxReview");
  assert.deepEqual(returnBacklog(a, a.returns[0]), [1]);
  const b = apply(a, "checkPack", form(a, { condition: "damaged" }));
  assert.equal(b.checks[1].next, "repairReview");
  assert.deepEqual(returnBacklog(b, b.returns[0]), []);
  const c = apply(b, "checkPack", {
    ...input,
    units: 1,
    previous: a.checks[0].ref,
  });
  assert.deepEqual(c.checks.slice(0, 2), b.checks);
  assert.equal(c.checks[2].previous, a.checks[0].ref);
  assert.equal(c.checks[2].next, "packReview");
  assert.deepEqual(returnBacklog(c, c.returns[0]), []);
  assert.deepEqual(balances(s), balances(c));
  assert.deepEqual(restoreDesk(c.shop, saveDesk(c)), c);
  assert.throws(
    () => apply(c, "checkPack", { ...input, previous: b.checks[1].ref }),
    /stale/,
  );
  assert.throws(() => apply(c, "checkPack", { ...input, number: 3 }), /stage/);
});
test("a premature, foreign or mismatched label, unit, credit, shop or issuer cannot suggest a stock move", () => {
  const s = sample(),
    input = form(s);
  const refused = (x, e = /scope|stage|match/) =>
    assert.throws(() => planCheck(x, input), e);
  refused(createDesk());
  refused(sample({ choice: null }));
  for (const shop of ["atelier", "linde"]) refused(sample({ shop }));
  for (const mutate of [
    (x) => (x.returns[0].sku = x.orders[1].sku),
    (x) => (x.returns[0].receivedAt = x.at + 1),
    (x) => (x.returns[0].qty = 3),
    (x) => (x.orders.find((o) => o.id === x.returns[0].order).pack = 1),
    (x) =>
      (x.products.find((p) => p.sku === x.returns[0].sku).gtin =
        x.products[1].gtin),
    (x) => (x.company = "sample-co-2"),
    (x) => (x.seller = "test-atelier"),
    (x) => (x.credits[0].original = "TEST-INV-L-1"),
    (x) => (x.credits[0].amountCents = 1),
    (x) => x.credits.push(x.credits[0]),
    (x) => (x.returns[0].status = "released"),
  ]) {
    const edited = structuredClone(s);
    mutate(edited);
    refused(edited);
  }
  for (const payload of [
    { scan: "0206400000255" },
    { scan: "0206400000223" },
    { scan: 206400000224 },
    { scan: "buyer@example.invalid" },
    { units: 1.5 },
    { units: -1 },
    { units: "2" },
    { condition: "opened" },
    { control: "" },
    { number: 0 },
    { previous: {} },
    { contact: "buyer@example.invalid" },
    { next: "stockReview" },
  ])
    assert.throws(() => apply(s, "checkPack", { ...input, ...payload }));
  assert.equal(s.checks.length, 0);
});
test("unknown, risky or disputed packs stay separate from the resolver, even with a credit", () => {
  for (const [condition, edits, next] of [
    ["sealed", { scan: null }, "identityReview"],
    ["sealed", { units: null }, "packReview"],
    ["sealed", { units: 0 }, "packReview"],
    ["incomplete", {}, "partsReview"],
    ["opened", {}, "boxReview"],
    ["damaged", {}, "repairReview"],
    ["sealed", { control: "safety" }, "safetyReview"],
    ["sealed", { control: "data" }, "privacyReview"],
    ["opened", { control: "unknown" }, "controlReview"],
    ["opened", { control: "ownership" }, "rightsReview"],
  ]) {
    const s = sample({ condition });
    assert.equal(planCheck(s, form(s, edits)).next, next);
  }
  for (const choice of ["decline", "repair", "replace"]) {
    const s = sample({ choice }),
      e = apply(s, "checkPack", form(s));
    assert.equal(e.checks[0].next, "rightsReview");
    assert.equal(e.checks[0].credit, null);
    assert.deepEqual(balances(s), balances(e));
  }
  for (const reason of ["wrongItem", "damage"]) {
    const s = sample({ reason });
    assert.equal(planCheck(s, form(s)).next, "itemReview");
  }
});
test("a corrected scan never clears an earlier safety or private data alert by itself", () => {
  for (const [control, next] of [
    ["safety", "safetyReview"],
    ["data", "privacyReview"],
  ]) {
    const s = sample(),
      a = apply(s, "checkPack", form(s, { control, scan: null }));
    const b = apply(a, "checkPack", form(a, { previous: a.checks[0].ref }));
    assert.equal(a.checks[0].next, next);
    assert.equal(b.checks[1].next, next);
    assert.equal(b.checks[1].previous, a.checks[0].ref);
    assert.deepEqual(restoreDesk(b.shop, saveDesk(b)), b);
  }
});

test("combined safety and privacy flags stay visible together after a second check", () => {
  const s = sample();
  const a = apply(
    s,
    "checkPack",
    form(s, { control: "both", scan: null, units: null }),
  );
  const b = apply(a, "checkPack", form(a, { previous: a.checks[0].ref }));
  assert.deepEqual(a.checks[0].alerts, ["safety", "data"]);
  assert.deepEqual(b.checks[1].alerts, ["safety", "data"]);
  assert.equal(b.checks[1].next, "safetyReview");
});
test("all four shops bind the original pack even with identical GTINs, old session data and a new catalogue price", () => {
  for (const shop of ["noord", "atelier", "mare", "linde"]) {
    const s = sample({ shop });
    const p = s.products[10];
    const updated = apply(s, "edit", {
      sku: p.sku,
      priceCents: p.priceCents + 100,
      stock: p.stock,
      state: p.state,
      service: p.service,
    });
    const input = form(updated);
    const old = restoreDesk(shop, saveDesk(updated));
    const checked = apply(old, "checkPack", input);
    assert.equal(checked.checks[0].next, "stockReview");
    assert.deepEqual(checked.products, updated.products);
    assert.equal(checked.checks[0].shop, shop);
    assert.equal(checked.checks[0].company, s.company);
    assert.equal(checked.checks[0].seller, s.seller);
    assert.equal(checked.credits[0].amountCents, p.priceCents);
    assert.throws(() =>
      restoreDesk(shop === "noord" ? "atelier" : "noord", saveDesk(checked)),
    );
  }
});
