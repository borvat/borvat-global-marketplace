import assert from "node:assert/strict";
import { test } from "node:test";
import { createCommercialDemoAdapter } from "../src/lib/commercial/demo-adapter";
import { rehearsalInventory } from "../src/lib/commercial/rehearsal-inventory";
import { groundShoppingCatalogue } from "../src/lib/commercial/shopping-assistant";
const source = createCommercialDemoAdapter().getServerSnapshot();
const offer = source.offers.find((o) => o.state === "published")!;

test("the test catalogue never substitutes a hosted session or includes private seller details", () => {
  const { status, snapshots } = rehearsalInventory([{ ...offer, priceCents: 4321 }], true);
  assert.equal(status, "loaded");
  assert.equal(snapshots[0].priceCents, 4321);
  assert.equal(snapshots[0].packQuantity, offer.packQuantity);
  assert.equal("sellerId" in snapshots[0], false);
  assert.equal(rehearsalInventory([offer], false).status, "unavailable");
  assert.equal(rehearsalInventory([offer, offer], true).status, "unavailable");
  assert.equal(rehearsalInventory([{ ...offer, priceCents: NaN }], true).status, "unavailable");
  assert.deepEqual(rehearsalInventory([{ ...offer, state: "draft" }], true).snapshots, []);
});

test("a shopping assistant cannot quote a different shop, pack or SKU or guess between duplicate receipts", () => {
  const inventory = rehearsalInventory(source.offers, true);
  const row = inventory.snapshots[0];
  for (const patch of [
    { packQuantity: row.packQuantity + 1 },
    { commerceSellerId: "another" },
    { skuId: "another" },
    { priceCents: -1 },
    { availableQuantity: 0.1 },
  ])
    assert.throws(
      () => groundShoppingCatalogue(source, { ...inventory, snapshots: [{ ...row, ...patch }] }),
      /CATALOGUE_UNAVAILABLE/,
    );
  assert.throws(
    () => groundShoppingCatalogue(source, { ...inventory, snapshots: [row, row] }),
    /CATALOGUE_UNAVAILABLE/,
  );
  assert.equal(
    groundShoppingCatalogue(source, inventory).offers.find((o) => o.id === offer.id)!.priceCents,
    offer.priceCents,
  );
});
