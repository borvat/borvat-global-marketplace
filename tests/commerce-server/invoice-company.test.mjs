import test from "node:test";
import assert from "node:assert/strict";
import {
  companyInvoices,
  shopInvoiceCsv,
} from "../../packages/markets/company-invoices.mjs";
import { invoicePreviewCsv } from "../../packages/markets/invoice-usage.mjs";
const end = Date.parse("2026-12-20T22:59:59.999Z");
function ledger(north = 8, west = 7, at = end) {
  const company = "company-abc";
  const stores = ["shop-north", "shop-west"];
  const registers = stores.map((store, index) => ({
    store,
    company,
    asOf: at,
    originals: Array.from({ length: index ? west : north }, (_, i) => ({
      id: (index ? "W-" : "N-") + String(i + 1).padStart(6, "0"),
      order: "order-" + i, // same checkout ID can contain multiple stores
      mode: "delegated",
      createdAt: at - 10000,
      issuedAt: at - 100,
    })),
  }));
  return { company, stores, asOf: at, registers };
}
test("combine only the requested company's full store list, order ties deterministically and expose no order keys", () => {
  const data = ledger();
  const base = companyInvoices(data);
  assert.equal(base.state, "ready");
  const [week] = base.weeks;
  assert.equal(week.quantity, 15);
  assert.equal(week.feeCents, 35);
  assert.deepEqual(week.stores, [
    { store: "shop-north", quantity: 8, own: 0 },
    { store: "shop-west", quantity: 7, own: 0 },
  ]);
  assert.deepEqual(week.originals[10], {
    store: "shop-west",
    id: "W-000003",
    position: 11,
    rateCents: 7,
  });
  assert.doesNotMatch(JSON.stringify(base), /order-|issuedAt|createdAt/);
  const csv = invoicePreviewCsv(week);
  assert.equal(csv.split("\r\n").length, 17);
  assert.doesNotMatch(csv, /shop-|order-|company-abc/);
  data.registers.reverse();
  data.stores.reverse();
  for (const scope of data.registers) scope.originals.reverse();
  assert.deepEqual(companyInvoices(data), base);
});
test("absolute thresholds span stores, with no reset on a change of issuer or later download", () => {
  for (const [quantity, cents] of [
    [0, 0],
    [10, 0],
    [11, 7],
    [25, 105],
    [26, 110],
    [125, 605],
    [126, 609],
    [250, 1105],
    [251, 1108],
    [1000, 3355],
    [1001, 3357],
  ]) {
    const data = ledger(Math.floor(quantity / 2), Math.ceil(quantity / 2));
    const reg = data.registers[0];
    const own = {
      id: "OWN-1",
      order: "individual",
      mode: "own",
      issuedAt: end,
      createdAt: end - 1,
    };
    reg.originals.push(own, { ...own });
    if (reg.originals[0]) reg.originals.push({ ...reg.originals[0] });
    const result = companyInvoices(data);
    assert.equal(result.state, "ready");
    const [week] = result.weeks;
    assert.equal(week.quantity, quantity);
    assert.equal(week.feeCents, cents);
    assert.equal(week.stores[0].own, 1);
    assert.equal(
      week.originals.reduce((sum, o) => sum + o.rateCents, 0),
      cents,
    );
  }
});
test("issue seconds decide the Amsterdam week regardless of creation or receipt. Include empty current weeks", () => {
  for (const [sunday, through] of [
    ["2026-12-20T22:59:59.999Z", "2026-12-20"],
    ["2026-03-29T21:59:59.999Z", "2026-03-29"],
    ["2026-10-25T22:59:59.999Z", "2026-10-25"],
  ]) {
    const at = Date.parse(sunday);
    const data = ledger(10, 1, at + 1);
    data.registers[1].originals[0].issuedAt = at + 1;
    const result = companyInvoices(data);
    assert.deepEqual(
      result.weeks.map((w) => [w.quantity, w.feeCents]),
      [
        [1, 0],
        [10, 0],
      ],
    );
    assert.equal(result.weeks[1].through, through);
    data.registers[1].originals[0].issuedAt = at;
    assert.deepEqual(
      companyInvoices(data).weeks.map((w) => [w.quantity, w.feeCents]),
      [
        [0, 0],
        [11, 7],
      ],
    );
  }
});
test("no partial company totals for missing or stale stores, unrecognised documents, contradictions or extra fields", () => {
  for (const mutation of [
    (d) => d.registers.pop(),
    (d) => d.registers.push({ ...d.registers[0] }),
    (d) => d.stores.push(d.stores[1]),
    (d) => (d.stores = []),
    (d) => (d.registers[1].company = "other"),
    (d) => (d.registers[0].store = "another"),
    (d) => d.registers[0].asOf--,
    (d) => (d.registers[0].originals = undefined),
    (d) => (d.registers[0].originals[0].mode = "credit"),
    (d) => (d.registers[0].originals[0].mode = "download"),
    (d) => (d.registers[0].originals[0].issuedAt = end + 1),
    (d) => (d.registers[1].originals[0].createdAt = end),
    (d) => (d.registers[1].originals[0].id = d.registers[0].originals[0].id),
    (d) =>
      (d.registers[0].originals[0].order = d.registers[0].originals[1].order),
    (d) => {
      const register = d.registers[1];
      register.originals.push({ ...register.originals[0], mode: "own" });
    },
    (d) => (d.registers[0].originals[0].id = "=1+1"),
    (d) => (d.registers[1].originals[0].buyer = "private"),
    (d) => (d.registers[0].originals[0].id = "name@example.test"),
    (d) => (d.registers[0].originals[0].id = " "),
    (d) => (d.company = null),
    (d) => (d.asOf = undefined),
  ]) {
    const data = ledger();
    mutation(data);
    assert.deepEqual(
      companyInvoices(data),
      { state: "unavailable" },
      String(mutation),
    );
  }
});

test("a shop export preserves absolute positions without exposing any other reference", () => {
  const [week] = companyInvoices(ledger()).weeks;
  const csv = shopInvoiceCsv(week, "shop-west");
  assert.doesNotMatch(csv, /N-|order|shop/);
  assert.match(csv, /2026-12-20,11,W-000003,7,EUR/);
  assert.equal(csv.split("\r\n").length, 9);
  assert.equal(shopInvoiceCsv(week, "someone"), null);
  for (const bad of [
    (w) => (w.originals[0].store = "shop-west"),
    (w) => w.stores[0].quantity++,
    (w) => w.originals[0].position++,
    (w) => (w.originals[9].id = "=1+2"),
    (w) => w.originals.pop(),
    (w) => w.stores.push({ ...w.stores[0] }),
    (w) => (w.originals[8].rateCents = 7),
  ]) {
    const value = structuredClone(week);
    bad(value);
    assert.equal(shopInvoiceCsv(value, "shop-west"), null, String(bad));
  }
});
