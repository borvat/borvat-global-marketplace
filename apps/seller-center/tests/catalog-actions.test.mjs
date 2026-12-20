import test from "node:test";
import assert from "node:assert/strict";
import {
  createDesk,
  dispatch,
  command,
  csvExample,
  csvPreview,
  stockReport,
  saveDesk,
  restoreDesk,
} from "../src/workflows.mjs";
import { checkScan } from "../src/picking.mjs";
const step = (s, k, p) => dispatch(s, command(s, k, p));
const move = (s, mode, csv) => step(s, "import", { mode, csv });

test("stock and price shortcuts accept only the selected column and keep the other values current", () => {
  const s = createDesk();
  const full = stockReport(s),
    price = csvExample(s, "bulkPrice"),
    stock = csvExample(s, "bulkStock");
  assert.equal(price.split("\n")[0], "sku;gtin;pack;price");
  assert.equal(stock.split("\n")[0], "sku;gtin;pack;stock");
  assert.throws(() => move(s, "bulkPrice", full), /invalidBatch/);
  assert.throws(() => move(s, "bulkStock", price), /invalidBatch/);
  assert.throws(() => move(s, "bulkPrice", stock), /invalidBatch/);
  assert.throws(() => move(s, "toString", full), /fields/);
  assert.throws(
    () => move(s, "bulkStock", stock.replace(/;\d+\n/, ";0\n")),
    /invalidBatch/,
  );
  assert.throws(() => step(s, "import", { csv: price }), /invalidBatch/);
  const first = move(s, "bulkPrice", price);
  const second = move(first, "bulkStock", stock);
  assert.equal(first.products[0].stock, s.products[0].stock);
  assert.equal(first.products[0].priceCents, s.products[0].priceCents + 100);
  assert.equal(second.products[0].priceCents, first.products[0].priceCents);
  assert.equal(second.products[0].stock, s.products[0].stock + 1);
  assert.deepEqual(csvPreview(second, stock, "bulkStock").errors, []);
  assert.deepEqual(restoreDesk("noord", saveDesk(second)), second);
  assert.deepEqual(step(second, "undo", {}).products, first.products);
});

test("completing an unfinished test product requests review and cannot publish or change the identifier", () => {
  const s = createDesk(),
    draft = s.products.find((p) => p.state === "draft");
  const payload = { sku: draft.sku, safety: true };
  assert.throws(
    () => step(s, "submitDraft", { ...payload, state: "live" }),
    /fields/,
  );
  assert.throws(
    () => step(s, "submitDraft", { ...payload, safety: false }),
    /safety/,
  );
  assert.throws(
    () => step(s, "submitDraft", { ...payload, sku: s.products[0].sku }),
    /needsReview/,
  );
  const result = step(s, "submitDraft", payload);
  const p = result.products.find((item) => item.sku === draft.sku);
  assert.deepEqual(p, {
    ...draft,
    state: "review",
    complete: true,
    approved: false,
  });
  assert.throws(() => step(result, "submitDraft", payload), /needsReview/);
  assert.deepEqual(restoreDesk(s.shop, saveDesk(result)), result);
});
test("the scanner compares valid GTIN sizes without accepting malformed padding", () => {
  const small = { gtin: "96385074", sku: "LAB-22" };
  assert.ok(checkScan(small, "00000096385074"));
  assert.ok(!checkScan(small, "096385074"));
  assert.ok(!checkScan(small, 96385074));
  assert.ok(!checkScan(small, "00000096385075"));
  assert.ok(checkScan(small, "LAB-22"));
});
