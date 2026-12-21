import assert from "node:assert/strict";
import test from "node:test";
import { checkScan, pickList } from "../src/picking.mjs";
import { createDesk, queue } from "../src/workflows.mjs";
test("one pick per physical SKU group keeps separate order labels and exact pack counts", () => {
  const s = createDesk(),
    ids = queue(s).map((o) => o.id);
  const plan = pickList(s, ids);
  assert.equal(plan.count, 9);
  assert.equal(plan.items.length, 8);
  assert.equal(plan.packs, 11);
  assert.equal(plan.units, 13);
  assert.deepEqual(pickList(s, ids.slice().reverse()), plan);
  const first = plan.items.find((row) => row.sku === "N-5012");
  assert.deepEqual(
    first.orders.map((o) => o.id),
    ["BV-N-1001", "BV-N-1006"],
  );
  assert.equal(checkScan(first, first.gtin), true);
  assert.equal(checkScan(first, "0" + first.gtin), true);
  assert.equal(checkScan(first, "N-5012"), true);
  assert.equal(checkScan(first, plan.items[1].gtin), false);
  assert.throws(() => pickList(s, [...ids, ids[0]]), /selection/);
  assert.throws(() => pickList(s, ["BV-N-1010"]), /selection/);
  assert.throws(() => pickList(s, ["BV-L-1001"]), /selection/);
  const split = structuredClone(s);
  split.orders[5].channel = "warehouse";
  assert.equal(pickList(split, ids).items.length, 9);
  split.orders[5].pack = 2;
  assert.throws(() => pickList(split, ids), /pack/);
});
