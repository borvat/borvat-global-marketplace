import { test } from "node:test";
import assert from "node:assert/strict";
import { createCommercialDemoAdapter, type DemoSnapshot } from "../src/lib/commercial/demo-adapter";
import { memoryTestStorage } from "../src/lib/commercial/test-storage";
import {
  listItem,
  readLists,
  serializeLists,
  saveList,
  addListItem,
  type ShoppingList,
} from "../src/lib/commercial/shopping-lists";
import {
  listReview,
  currentChoices,
  budgetStatus,
  listCartCommands,
} from "../src/lib/commercial/list-pricing";
import { listSaving, checkedListSaving } from "../src/lib/commercial/list-saving";
function setup() {
  const adapter = createCommercialDemoAdapter();
  const storage = memoryTestStorage();
  adapter.restore(storage);
  const catalog = adapter.getSnapshot();
  const item = (id: string, q = 1) =>
    listItem(catalog.offers.find((o) => o.id === "demo-offer-" + id)!, q);
  const list: ShoppingList = {
    id: "test-1",
    country: "BE",
    name: "Naar buiten",
    budgetCents: 2490,
    lines: [item("25")],
  };
  return { adapter, storage, catalog, item, list };
}
test("a private list keeps the selected SKU, seller, pack and ceiling without copying prices or order details", () => {
  const { list, item } = setup();
  assert.equal(serializeLists([]), null);
  assert.deepEqual(readLists(null), []);
  const raw = serializeLists([{ ...list, name: "  Naar   buiten " }])!;
  assert.deepEqual(readLists(raw), [list]);
  assert.doesNotMatch(
    raw,
    /price|stock|order|email|address|availability|terms|sellerName|title|delivery|snapshot|created|cookie/i,
  );
  const second = addListItem(list, item("pack-2", 2));
  assert.equal(second.lines[1].packQuantity, 2);
  assert.equal(serializeLists([second]) !== null, true);
  assert.throws(() => addListItem(list, item("bottle-b")), /variant/);
  assert.equal(list.lines.length, 1);
});
test("a corrupt, oversized, ambiguous or non-canonical list is never silently treated as an empty list", () => {
  const { list, item } = setup();
  for (const raw of ["", "false", "null", "[{}", "0".repeat(384001)])
    assert.equal(readLists(raw), null);
  for (const l of [
    { budgetCents: 0 },
    { budgetCents: 9999999999 },
    { lines: [list.lines[0], item("bottle-b")] },
    { lines: [{ ...item("25"), quantity: 0 }] },
    { lines: [{ ...item("25"), quantity: 1.5 }] },
    { lines: [{ ...item("25"), priceCents: 99 }] },
    { name: " \u202e " },
    { name: " " },
    { name: "x".repeat(49) },
    { country: "IT" },
    { name: "Naam\nAdres" },
    { notes: "not allowed" },
  ]) {
    assert.equal(readLists(JSON.stringify([{ ...list, ...l }])), null);
  }
  const another = { ...list, id: "other", name: "Naar BUITEN" };
  assert.throws(() => saveList([list], another), /naam/);
  assert.equal(saveList([list], { ...another, country: "FR" }).length, 2);
  assert.deepEqual(
    saveList([list], { ...list, name: "Planten" }).map((l) => l.name),
    ["Planten"],
  );
  assert.equal(readLists(JSON.stringify([list, list])), null);
  const full = Array.from({ length: 12 }, (_, i) => ({
    ...list,
    id: "copy-" + i,
    name: "Copy " + i,
  }));
  assert.throws(() => saveList(full, list), /12/);
  assert.equal(readLists(serializeLists(full))?.length, 12);
  const filled = {
    ...list,
    lines: Array.from({ length: 30 }, (_, i) => ({
      ...list.lines[0],
      offerId: "o" + i,
      skuId: "s" + i,
    })),
  };
  assert.throws(() => addListItem(filled, item("15")), /30/);
  assert.equal(readLists(serializeLists([filled]))?.[0].lines.length, 30);
});
test("one cent and the standard shipping terms decide a budget match", () => {
  const { list, catalog, item } = setup();
  const bill = listReview(catalog, "BE", list.lines)!;
  assert.equal(bill.standalone.items, 1995);
  assert.equal(bill.standalone.shipping, 495);
  assert.equal(budgetStatus(list, bill), 0);
  assert.equal(budgetStatus({ ...list, budgetCents: 2489 }, bill), -1);
  assert.equal(budgetStatus({ ...list, budgetCents: null }, bill), null);
  assert.equal(budgetStatus(list, null), null);
  const split = { ...catalog, checkoutPolicy: "separate" as const };
  const both = [item("25"), item("6-medium")];
  assert.equal(listReview(split, "BE", both)?.standalone.total, 1995 + 2995 + 2 * 495);
  assert.equal(listReview(catalog, "BE", both)?.standalone.total, 1995 + 2995 + 495);
  assert.equal(
    listReview(split, "BE", [item("bottle-b"), item("6-medium")])?.standalone.total,
    5090,
  );
  const reduced = {
    ...split,
    offers: catalog.offers.map((o) => ({
      ...o,
      rates: { BE: { id: "light" as const, revision: 1 } },
    })),
  };
  assert.equal(listReview(reduced, "BE", both)?.standalone.shipping, 2 * 295);
  assert.equal(listReview(reduced, "FR", both)?.standalone.shipping, 990);
});
test("missing or changed identities, unavailability and non-buyers suppress the entire result", () => {
  const { list, catalog, item } = setup();
  const rows = [...list.lines, item("6-medium")];
  for (const c of [
    { ...catalog, operator: "admin" as const },
    { ...catalog, restored: false },
    { ...catalog, connectionError: "offline" },
    { ...catalog, products: [] },
    ...[
      { availabilityExample: 0 },
      { state: "review" as const },
      { skuId: "another" },
      { sellerId: "another" },
      { packQuantity: 2 },
      { productId: "other" },
      { countries: ["DE" as const] },
    ].map((edit) => ({
      ...catalog,
      offers: catalog.offers.map((o) => (o.id === rows[0].offerId ? { ...o, ...edit } : o)),
    })),
  ]) {
    assert.equal(listReview(c, "BE", rows), null);
    assert.equal(budgetStatus(list, listReview(c, "BE", rows)), null);
  }
  assert.equal(listReview(catalog, "BE", []), null);
  const unavailable = {
    ...catalog,
    offers: catalog.offers.filter((o) => o.id !== rows[0].offerId),
  };
  const choice = currentChoices(unavailable, "BE", rows[0]);
  assert.equal(choice.selected, undefined);
  assert.equal(choice.available, false);
  assert.equal(choice.alternatives[0].sellerId, "demo-b");
  assert.equal(listSaving(unavailable, list), null);
});
test("an explicit two-store change can reach the limit without touching the actual cart", () => {
  const { adapter, item, list } = setup();
  adapter.setQuantity("demo-offer-6-medium", 1);
  const snapshot = { ...adapter.getSnapshot(), checkoutPolicy: "separate" as const };
  const current = { ...list, budgetCents: 8990, lines: [item("headphones-b"), item("bottle-b")] };
  const suggestion = listSaving(snapshot, current)!;
  assert.equal(suggestion.plan.changes.length, 2);
  assert.equal(budgetStatus(current, listReview(snapshot, "BE", current.lines)), -400);
  const better = checkedListSaving(snapshot, current, suggestion.plan.key);
  assert.equal(budgetStatus(better, listReview(snapshot, "BE", better.lines)), 0);
  assert.deepEqual(better.lines, [item("15"), item("25")]);
  assert.equal(suggestion.plan.after.total, 8990);
  assert.deepEqual(snapshot.cart, [{ offerId: "demo-offer-6-medium", quantity: 1 }]);
  assert.throws(() => checkedListSaving(snapshot, better, suggestion.plan.key), /gewijzigd/);
  assert.throws(
    () => checkedListSaving(snapshot, { ...current, country: "NL" }, suggestion.plan.key),
    /gewijzigd/,
  );
});
test("one list write preserves the rest of the basket, joins quantities, and refuses the same stale click", () => {
  const { adapter, item, storage } = setup();
  adapter.setQuantity("demo-offer-6-medium", 1);
  adapter.setQuantity("demo-offer-25", 1);
  const rows = [item("25"), item("15")];
  const review = listReview(adapter.getSnapshot(), "BE", rows)!;
  assert.equal(review.standalone.total, 8990);
  assert.equal(review.after?.total, 13980);
  const before = storage.value;
  adapter.addShoppingList("BE", rows, review.key!);
  const saved = storage.value;
  assert.notEqual(saved, before);
  assert.deepEqual(adapter.getSnapshot().cart, [
    { offerId: "demo-offer-6-medium", quantity: 1 },
    { offerId: "demo-offer-25", quantity: 2 },
    { offerId: "demo-offer-15", quantity: 1 },
  ]);
  assert.throws(() => adapter.addShoppingList("BE", rows, review.key!), /gewijzigd/);
  assert.equal(storage.value, saved);
  assert.equal(adapter.getSnapshot().orders.length, 0);
});
test("existing invalid items, price warnings, cart size and stock all block an atomic merge", () => {
  const { catalog, list, item } = setup();
  const entries = [list.lines[0], item("headphones-b", 3)];
  for (const cart of [
    [{ offerId: "absent", quantity: 1 }],
    [{ offerId: "demo-offer-25", quantity: 10 }],
    [{ offerId: "demo-offer-headphones-b", quantity: 2 }],
    [{ offerId: "demo-offer-25", quantity: 1, previousCents: 5 }],
    [
      { offerId: "demo-offer-25", quantity: 1 },
      { offerId: "demo-offer-25", quantity: 1 },
    ],
    Array.from({ length: 30 }, (_, i) => ({ offerId: "dummy" + i, quantity: 1 })),
  ]) {
    const review = listReview({ ...catalog, cart }, "BE", entries)!;
    assert.equal(review.key, null);
    assert.equal(review.after, null);
    assert.ok(review.standalone.total > 0);
  }
});
test("a changed charge, destination, policy, selected SKU, storage failure or concurrent tab cannot cause a partial addition", () => {
  const { catalog, list, item, adapter, storage } = setup();
  const rows = [list.lines[0], item("6-medium")];
  const key = listReview(catalog, "BE", rows)!.key!;
  const seen: unknown[] = [];
  let current: DemoSnapshot = catalog;
  const command = listCartCommands(
    () => current,
    (cart) => seen.push(cart),
  );
  for (current of [
    { ...catalog, checkoutPolicy: "separate" as const },
    { ...catalog, storageStatus: "unavailable" as const },
    { ...catalog, offers: catalog.offers.map((o) => ({ ...o, priceCents: o.priceCents + 1 })) },
  ])
    assert.throws(() => command.addShoppingList("BE", rows, key), /gewijzigd/);
  current = catalog;
  assert.throws(() => command.addShoppingList("FR", rows, key), /gewijzigd/);
  assert.throws(() => command.addShoppingList("BE", [list.lines[0], item("6")], key), /gewijzigd/);
  assert.deepEqual(seen, []);
  storage.value = "another tab";
  assert.throws(() => adapter.addShoppingList("BE", rows, key), /tabblad/);
  assert.equal(storage.value, "another tab");
  assert.equal(adapter.getSnapshot().cart.length, 0);
});
