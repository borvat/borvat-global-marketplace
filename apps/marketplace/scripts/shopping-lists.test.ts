import { buyerHref, buyerLocation, projectCatalog } from "../src/lib/commercial/buyer-discovery";
import { pickOffer, studioSelection, studioStories } from "../src/lib/commercial/studio";
import {
  listTransfer,
  readTransfer,
  transferBytes,
  transferPreview,
} from "../src/lib/commercial/list-transfer";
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

test("each buyer market leads its own Studio scene and identifies every visible SKU and pack", () => {
  const { catalog } = setup();
  const projection = projectCatalog(catalog);
  const shapes = {
    weekend: ["027", "018", "026", "015"],
    kitchen: ["030", "028", "017", "006-medium"],
    sports: ["024", "016", "025", "023"],
    play: ["022", "021", "002-zandbeige"],
  };
  for (const [country, lead] of [
    ["NL", "weekend"],
    ["DE", "sports"],
    ["FR", "play"],
    ["BE", "kitchen"],
  ] as const) {
    const scenes = studioStories(catalog, country, projection);
    assert.equal(scenes[0].id, lead);
    assert.equal(new Set(scenes.map((s) => s.id)).size, 4);
    for (const story of scenes) {
      assert.deepEqual(
        story.articles.map((p) => p.skuId),
        shapes[story.id].map((s) => "sku-prd_" + s),
      );
      for (const a of story.articles) {
        assert.ok(a.offers.length > 0);
        assert.ok(
          a.offers.every(
            (o) => o.skuId === a.skuId && o.packQuantity === 1 && o.productId === a.product.id,
          ),
        );
        // Non-overlapping 44 px touch targets even on the 320 px phone.
        assert.ok(
          Math.min(a.x, 100 - a.x) * 2.96 >= 22 && (Math.min(a.y, 100 - a.y) * 2.96 * 2) / 3 >= 22,
        );
        for (const b of story.articles)
          if (b !== a)
            assert.ok(
              Math.abs(a.x - b.x) * 2.96 >= 44 || (Math.abs(a.y - b.y) * 2.96 * 2) / 3 >= 44,
            );
      }
    }
  }
});
test("a change of size, colour, pack, state, country or availability retires the entire scene even while the projection catches up", () => {
  const { catalog } = setup(),
    projection = projectCatalog(catalog);
  const kitchen = (s: DemoSnapshot) =>
    studioStories(s, "BE", projection).some((s) => s.id === "kitchen");
  const change = (patch: Partial<DemoSnapshot["offers"][number]>) => ({
    ...catalog,
    offers: catalog.offers.map((o) => (o.skuId === "sku-prd_006-medium" ? { ...o, ...patch } : o)),
  });
  assert.ok(kitchen(catalog));
  for (const patch of [
    { packQuantity: 2 },
    { variant: "XL (45 cm)" },
    { state: "review" as const },
    { skuId: "sku-prd_006" },
    { availabilityExample: 0 },
    { sellerId: "different-seller" },
  ])
    assert.ok(!kitchen(change(patch)));
  const onlyNL = change({ countries: ["NL"] });
  assert.ok(!kitchen(onlyNL));
  assert.ok(studioStories(onlyNL, "NL", projection).find((s) => s.id === "kitchen"));
  assert.equal(studioStories(catalog, "BE", change({ state: "draft" })).length, 3);
  assert.equal(
    studioStories(
      { ...catalog, products: catalog.products.filter((p) => p.id !== "prd_002") },
      "FR",
      projection,
    ).length,
    3,
  );
  const staff = { ...catalog, mode: "connected-test" as const };
  assert.deepEqual(studioStories(staff, "BE"), []);
  assert.deepEqual(studioStories({ ...staff, collections: true, operator: "seller" }, "BE"), []);
  assert.deepEqual(
    studioStories({ ...staff, collections: true, connectionError: "offline" }, "BE"),
    [],
  );
  assert.equal(studioStories({ ...staff, collections: true }, "BE").length, 4);
});
test("studio choices preserve the selected seller when prices move and block an implicit replacement", () => {
  const { catalog } = setup();
  const story = studioStories(catalog, "NL")[0];
  const headphones = story.articles.find((a) => a.productId === "prd_015")!;
  const alt = headphones.offers[1];
  const draft = { [headphones.skuId]: pickOffer(alt, true) };
  const picked = studioSelection(story, draft);
  assert.deepEqual(picked.entries, [listItem(alt, 1)]);
  assert.ok(!picked.stale);
  const changed = structuredClone(catalog);
  const current = changed.offers.find((o) => o.id === alt.id)!;
  current.priceCents += 2600;
  assert.deepEqual(studioSelection(studioStories(changed, "NL")[0], draft).entries, picked.entries);
  current.availabilityExample = 0;
  const missing = studioSelection(studioStories(changed, "NL")[0], draft);
  assert.equal(missing.stale, true);
  assert.deepEqual(missing.entries, []);
  current.availabilityExample = 2;
  current.sellerId = "different-shop";
  assert.equal(studioSelection(studioStories(changed, "NL")[0], draft).stale, true);
});
test("a Studio selection reuses the per-seller and combined standard charges with the shopper's existing items", () => {
  const { catalog, item } = setup();
  const play = studioStories(catalog, "FR")[0];
  const toys = play.articles.slice(0, 2).map((article) => listItem(article.offers[0], 1));
  const withCart = { ...catalog, cart: [{ offerId: item("18").offerId, quantity: 1 }] };
  const together = listReview(withCart, "FR", toys)!;
  assert.equal(together.standalone.total, 4585);
  assert.equal(together.after!.total, 12990);
  const apart = listReview({ ...withCart, checkoutPolicy: "separate" }, "FR", toys)!;
  assert.equal(apart.standalone.total, 5080);
  assert.equal(apart.after!.total, 13485);
  assert.equal(apart.standalone.groups.length, 2);
  assert.deepEqual(withCart.cart, [{ offerId: "demo-offer-18", quantity: 1 }]);
});
test("Studio confirms current complete pricing once, with no implicit repricing or partial additions", () => {
  const { adapter, catalog } = setup();
  const s = studioStories(catalog, "NL")[0];
  const selection = studioSelection(
    s,
    Object.fromEntries(s.articles.map((a) => [a.skuId, pickOffer(a.offers[0], true)])),
  );
  const before = listReview(catalog, "NL", selection.entries)!;
  assert.equal(before.after!.total, 27090);
  const next = {
    ...catalog,
    offers: catalog.offers.map((o) =>
      o.productId === "prd_027" ? { ...o, priceCents: o.priceCents + 1 } : o,
    ),
  };
  let writes = 0;
  const commands = listCartCommands(
    () => next,
    () => writes++,
  );
  assert.throws(() => commands.addShoppingList("NL", selection.entries, before.key!));
  assert.equal(writes, 0);
  adapter.addShoppingList("NL", selection.entries, before.key!);
  assert.throws(() => adapter.addShoppingList("NL", selection.entries, before.key!));
  assert.equal(adapter.getSnapshot().cart.length, 4);
  assert.ok(adapter.getSnapshot().cart.every((l) => l.quantity === 1));
});
test("a Studio link carries the city and market through details, removes stale choices, and distinguishes malformed links", () => {
  const start = "/discover?view=studio&scene=kitchen&lang=fr&country=BE";
  const detail = buyerHref("/product/prd_006", start, {
    sku: "sku-prd_006-medium",
    offer: "demo-offer-6-medium",
  });
  const route = buyerLocation(detail);
  assert.equal(route.scene, "kitchen");
  assert.equal(route.studio, true);
  assert.equal(route.locale, "fr-BE");
  assert.equal(buyerHref("/discover", detail), start);
  assert.equal(buyerLocation("/discover?view=studio").scene, null);
  assert.equal(buyerLocation(start + "&scene=play").scene, "");
  for (const path of [
    buyerHref("/cart", detail),
    buyerHref("/discover", start, { view: "lists" }),
    buyerHref("/discover", start, { view: "gifts" }),
  ]) {
    assert.doesNotMatch(path, /scene=|sku=|offer=/);
    assert.equal(buyerLocation(path).studio, false);
  }
});

test("list transfer contains explicit item intentions only, with no name, destination, budget, contact, price or order metadata", async () => {
  const { list, item } = setup();
  const rows = [
    { ...item("2-zandbeige", 2), ...{ description: "Not part of the transfer", priceCents: 234 } },
    item("6-medium"),
  ];
  const data = listTransfer(rows);
  assert.equal(data.includes(list.name), false);
  assert.deepEqual(JSON.parse(data), {
    version: "borvat.shopping-list.v1",
    lines: [item("2-zandbeige", 2), item("6-medium")],
  });
  assert.doesNotMatch(
    data,
    /budget|price|stock|country|order|email|address|availability|terms|sellerName|title|delivery|snapshot|created|description|reference|phone/i,
  );
  const raw = new Blob([data]);
  assert.ok(raw.size < transferBytes);
  assert.deepEqual(await readTransfer(raw), [item("2-zandbeige", 2), item("6-medium")]);
});
test("a transfer rejects unexpected fields, duplicate items, invalid quantities, empty lists or oversized files before preview", async () => {
  const { item } = setup();
  const one = item("2-zandbeige");
  const base = { version: "borvat.shopping-list.v1", lines: [one] };
  for (const file of [
    "n/a",
    "",
    [],
    null,
    { ...base, version: "borvat.shopping-list.v2" },
    { ...base, lines: [] },
    { ...base, lines: [one, one] },
    { ...base, lines: [{ ...one, quantity: 1.5 }] },
    { ...base, lines: [{ ...one, quantity: 0 }] },
    { ...base, lines: [{ ...one, budgetCents: 500 }] },
    { ...base, priceCents: 1 },
    { ...base, description: "private" },
  ]) {
    await assert.rejects(readTransfer(new Blob([JSON.stringify(file)])), /BORVAT/);
  }
  let touched = false;
  await assert.rejects(
    readTransfer({
      size: transferBytes + 1,
      text: async () => {
        touched = true;
        return JSON.stringify(base);
      },
    }),
    /BORVAT/,
  );
  assert.equal(touched, false);
  assert.throws(() => listTransfer([]), /BORVAT/);
  const largest = Array.from({ length: 30 }, (_, i) => ({
    ...one,
    productId: "p".repeat(160),
    sellerId: "s".repeat(160),
    offerId: i + "a".repeat(158),
    skuId: i + "b".repeat(158),
  }));
  const largestFile = new Blob([listTransfer(largest)]);
  assert.ok(largestFile.size <= transferBytes);
  assert.deepEqual(await readTransfer(largestFile), largest);
});
test("the destination catalogue prices the transferred pack and variant at current terms without touching the sender's list or basket", async () => {
  const { catalog, item } = setup();
  const before = structuredClone(catalog);
  const file = await readTransfer(new Blob([listTransfer([item("21"), item("22")])]));
  const preview = transferPreview(catalog, "BE", file);
  assert.equal(preview.total, 4585);
  assert.equal(preview.shipping, 495);
  const separate = transferPreview({ ...catalog, checkoutPolicy: "separate" }, "FR", file);
  assert.equal(separate.total, 5080);
  assert.equal(separate.groups, 2);
  assert.equal(separate.shipping, 990);
  const next = structuredClone(catalog);
  const toy = next.offers.find((o) => o.id === file[0].offerId)!;
  toy.priceCents += 123;
  toy.countries = ["DE"];
  assert.equal(transferPreview(next, "DE", file).total, 4708);
  const excluded = transferPreview(next, "NL", file);
  assert.equal(excluded.rows[0].available, false);
  assert.equal(excluded.rows[0].product, undefined);
  assert.equal(excluded.ready, false);
  assert.equal(excluded.total, undefined);
  assert.equal(transferPreview(next, "NL", file.slice(1)).total, 2290);
  assert.deepEqual(catalog, before);
  assert.deepEqual(file, [item("21"), item("22")]);
});
test("a transferred list cannot silently replace a missing seller, change a pack or cut the requested number", () => {
  const { catalog, item } = setup();
  const selected = item("headphones-b");
  for (const changed of [
    { sellerId: "demo-a" },
    { packQuantity: 2 },
    { quantity: 5 },
    { skuId: "sku-prd_006" },
    { offerId: "gone" },
  ]) {
    const preview = transferPreview(catalog, "BE", [{ ...selected, ...changed }]);
    assert.equal(preview.ready, false);
    assert.equal(preview.total, undefined);
    assert.equal(preview.rows[0].available, false);
  }
  assert.equal(transferPreview({ ...catalog, operator: "seller" }, "BE", [selected]).ready, false);
  assert.equal(
    transferPreview({ ...catalog, connectionError: "offline" }, "BE", [selected]).ready,
    false,
  );
});
