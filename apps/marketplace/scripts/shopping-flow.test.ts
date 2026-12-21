import { test } from "node:test";
import { recallSummary, suppressRecalled, updateRecalls } from "../src/lib/commercial/recall-inbox";
import { projectCatalog as recallCatalog } from "../src/lib/commercial/buyer-discovery";
import {
  comparisonColumn,
  pickOffer,
  sameValues,
  selectedProducts,
  visibleColumns,
} from "../src/lib/commercial/comparison";
import type { ProductQuery } from "../src/lib/commercial/product-listing";
import { onePack, packEstimates } from "../src/lib/commercial/one-pack";
import { createHash } from "node:crypto";
import { yearJson } from "../src/lib/commercial/year-review";
import { basketOption, checkedSwitch } from "../src/lib/commercial/basket-check";
import type { ServerOrder } from "../src/lib/commercial/server-adapter";
import {
  orderSummary,
  currentPurchaseOffer,
  verifiedReturns,
} from "../src/lib/commercial/order-summary";
import { localOrderPage, initialOrders } from "../src/lib/commercial/order-feed";
import assert from "node:assert/strict";
import {
  createCommercialDemoAdapter,
  selectDemoProducts,
} from "../src/lib/commercial/demo-adapter";
import { orderTotals, shippingCents } from "../src/lib/commercial/shop-pricing";
import { validateCheckout, type CheckoutInput } from "../src/lib/commercial/checkout-validation";
import { memoryTestStorage } from "../src/lib/commercial/test-storage";
import { isolatedCommerceRequestStatus } from "../src/lib/commercial/runtime-mode";
import {
  giftEstimates,
  giftBudget,
  budgetAmount,
  giftFilters,
  giftIds,
  giftDate,
} from "../src/lib/commercial/gift-selection";
import { buyerHref, buyerLocation } from "../src/lib/commercial/buyer-discovery";

const valid: CheckoutInput = {
  firstName: "Test",
  lastName: "Koper",
  email: "test@voorbeeld.nl",
  phone: "0612345678",
  street: "Teststraat",
  houseNumber: "12",
  addition: "",
  postalCode: "1234ab",
  city: "Utrecht",
  country: "NL",
  shippingMethod: "standaard",
  paymentMethod: "test-ideal",
  acceptTest: true,
};

test("paid standard shipping below €50 and express are applied to TEST- orders", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  a.setQuantity("demo-offer-6-medium", 1);
  const id = a.placeTestOrder(valid, "s1");
  assert.equal(a.getSnapshot().orders.find((o) => o.id === id)?.totalCents, 2995 + 495);
  a.setQuantity("demo-offer-6-medium", 1);
  const ex = a.placeTestOrder({ ...valid, shippingMethod: "express" }, "s2");
  assert.equal(a.getSnapshot().orders.find((o) => o.id === ex)?.checkout?.shippingCents, 795);
});

const ids = () => {
  let n = 0;
  return () => `TEST-UNIT${++n}`;
};

test("shipping rules: standard €4,95 free from €50, express €7,95, integer cents", () => {
  assert.equal(shippingCents("standaard", 4999), 495);
  assert.equal(shippingCents("standaard", 5000), 0);
  assert.equal(shippingCents("express", 100_000), 795);
  assert.equal(shippingCents("standaard", 0), 0);
  const t = orderTotals([{ unitPriceCents: 1999, quantity: 3 }], "standaard");
  assert.deepEqual([t.subtotalCents, t.shippingCents, t.totalCents], [5997, 0, 5997]);
  assert.equal(t.vatIncludedCents, Math.round((5997 * 21) / 121));
  const small = orderTotals([{ unitPriceCents: 10, quantity: 3 }], "express");
  assert.equal(small.totalCents, 30 + 795);
});

test("search, price, availability filters and sorting", () => {
  const s = createCommercialDemoAdapter().getSnapshot();
  const base = { query: "", category: "Alles", sort: "title" as const };
  assert.ok(selectDemoProducts(s, { ...base, query: "eettafel" }).some((p) => p.id === "prd_001"));
  assert.equal(selectDemoProducts(s, { ...base, query: "xyz-bestaat-niet" }).length, 0);
  assert.ok(selectDemoProducts(s, { ...base, query: "Gietijzer" }).some((p) => p.id === "prd_009"));
  // Invariants that do not freeze the demo catalogue: the price cap must reduce the
  // result set, and the cheapest article overall must be inside it.
  const all = selectDemoProducts(s, base);
  const cheap = selectDemoProducts(s, { ...base, maxCents: 10_000 });
  assert.ok(cheap.length > 0 && cheap.length < all.length);
  const byPrice = selectDemoProducts(s, { ...base, sort: "price" });
  assert.ok(cheap.some((p) => p.id === byPrice[0].id));
  const priceOf = (id: string) =>
    Math.min(
      ...s.offers
        .filter((o) => o.productId === id && o.state === "published")
        .map((o) => o.priceCents),
    );
  const asc = selectDemoProducts(s, { ...base, sort: "price" }).map((p) => p.id);
  const desc = selectDemoProducts(s, { ...base, sort: "price-desc" }).map((p) => p.id);
  // Ties make a strict reversal wrong; the ordering itself is what has to hold.
  const ascPrices = asc.map(priceOf);
  const descPrices = desc.map(priceOf);
  assert.ok(
    ascPrices.every((p, i) => i === 0 || p >= ascPrices[i - 1]),
    "ascending prices",
  );
  assert.ok(
    descPrices.every((p, i) => i === 0 || p <= descPrices[i - 1]),
    "descending prices",
  );
  assert.deepEqual([...asc].sort(), [...desc].sort(), "same articles in both orders");
  assert.equal(buyerLocation("/discover?min=10&max=abc&stock=1&sort=price-desc").maxPrice, null);
});

test("quantity limits reject unavailable stock, over-availability and over-maximum", () => {
  const a = createCommercialDemoAdapter();
  assert.throws(() => a.setQuantity("demo-offer-9", 1), /niet leverbaar/);
  assert.throws(() => a.setQuantity("demo-offer-4", 3), /nog maar 2/);
  assert.throws(() => a.setQuantity("demo-offer-6", 11), /maximaal 10/);
  assert.throws(() => a.setQuantity("demo-offer-6", 1.5), /heel aantal/);
  a.setQuantity("demo-offer-6", 2);
  a.setQuantity("demo-offer-6", 0);
  assert.equal(a.getSnapshot().cart.length, 0);
});

test("checkout validation flags missing and malformed fields", () => {
  assert.deepEqual(validateCheckout(valid), {});
  const e = validateCheckout({
    ...valid,
    firstName: "",
    email: "x@",
    postalCode: "123",
    phone: "12",
    acceptTest: false,
  });
  assert.ok(e.firstName && e.email && e.postalCode && e.phone && e.acceptTest);
  const oversized = validateCheckout({
    ...valid,
    street: "x".repeat(201),
    city: "x".repeat(201),
    phone: "0" + " ".repeat(200) + "612345678",
  });
  assert.ok(oversized.street && oversized.city && oversized.phone);
  assert.ok(
    validateCheckout({ ...valid, country: "BE", postalCode: "1000" }).postalCode === undefined,
  );
  assert.ok(validateCheckout({ ...valid, country: "BE", postalCode: "1234 AB" }).postalCode);
});

test("TEST- order: idempotent, totals match cart, clears cart, survives reload via storage", () => {
  const storage = memoryTestStorage();
  const a = createCommercialDemoAdapter(() => "2026-10-24T10:00:00.000Z", ids());
  a.restore(storage);
  a.setQuantity("demo-offer-6", 2);
  a.setQuantity("demo-offer-4", 1);
  const cartTotal = a.quote().totalCents;
  // Cart persists across a new JS context.
  const reloadedCart = createCommercialDemoAdapter();
  reloadedCart.restore(memoryTestStorage(storage.value));
  assert.equal(reloadedCart.getSnapshot().cart.length, 2);
  assert.throws(() => a.placeTestOrder({ ...valid, email: "" }, "k1"), /gemarkeerde/);
  const id = a.placeTestOrder(valid, "k1");
  assert.equal(a.placeTestOrder(valid, "k1"), id);
  assert.match(id, /^TEST-/);
  const s = a.getSnapshot();
  assert.equal(s.orders.length, 1);
  assert.equal(s.cart.length, 0);
  const order = s.orders[0];
  assert.equal(order.checkout?.subtotalCents, cartTotal);
  assert.equal(order.totalCents, cartTotal + (cartTotal >= 5000 ? 0 : 495));
  assert.equal(order.checkout?.postalCode, "1234 AB");
  assert.equal(order.payment, "test-ideal");
  const reloaded = createCommercialDemoAdapter();
  reloaded.restore(memoryTestStorage(storage.value));
  assert.equal(reloaded.getSnapshot().orders[0].id, id);
  assert.equal(reloaded.getSnapshot().cart.length, 0);
  assert.throws(() => a.placeTestOrder(valid, "k2"), /leeg/);
});

test("corrupt or foreign storage is ignored safely", () => {
  for (const raw of [
    "{not json",
    JSON.stringify({ version: 2 }),
    JSON.stringify({
      version: 1,
      cart: [
        { offerId: "x", quantity: 1 },
        { offerId: "demo-offer-6", quantity: 99 },
      ],
      orders: [{ id: "<script>" }],
    }),
  ]) {
    const a = createCommercialDemoAdapter();
    a.restore(memoryTestStorage(raw));
    assert.equal(a.getSnapshot().cart.length, 0);
    assert.equal(a.getSnapshot().orders.length, 0);
    assert.equal(a.getSnapshot().restored, true);
  }
});

test("isolated surface serves checkout and confirmation paths only via GET/HEAD", () => {
  assert.equal(isolatedCommerceRequestStatus("GET", "/afrekenen"), 200);
  assert.equal(isolatedCommerceRequestStatus("GET", "/bestelling/TEST-ABC"), 200);
  assert.equal(isolatedCommerceRequestStatus("POST", "/afrekenen"), 405);
  assert.equal(isolatedCommerceRequestStatus("GET", "/checkout"), 404);
});

test("complete persisted order validation drops malformed rows but retains valid siblings", () => {
  const a = createCommercialDemoAdapter(() => "2026-10-24T10:00:00.000Z", ids());
  a.setQuantity("demo-offer-6-medium", 1);
  a.placeTestOrder(valid, "schema-key");
  const good = a.getSnapshot().orders[0];
  for (const change of [
    { lines: [null] },
    { createdAt: "bad-date" },
    { status: "paid" },
    { lines: [{ ...good.lines[0], quantity: -1 }] },
    { lines: [{ ...good.lines[0], packQuantity: 0 }] },
    { preparedSellerIds: ["foreign-seller"] },
    { preparedSellerIds: null },
    { totalCents: good.totalCents + 1 },
    { checkout: { ...good.checkout, email: null } },
    { checkout: { ...good.checkout, subtotalCents: 0 } },
    { payment: "real-card" },
    { idempotencyKey: undefined },
    { lines: [good.lines[0], good.lines[0]] },
  ]) {
    const b = createCommercialDemoAdapter();
    b.restore(
      memoryTestStorage(
        JSON.stringify({
          version: 1,
          cart: [null],
          orders: [{ ...good, id: "TEST-BAD", ...change }, good],
        }),
      ),
    );
    assert.equal(b.getSnapshot().orders.length, 1, JSON.stringify(change));
    assert.equal(b.getSnapshot().orders[0].id, good.id);
  }
  const b = createCommercialDemoAdapter();
  b.restore(
    memoryTestStorage(
      JSON.stringify({
        version: 1,
        cart: [
          { offerId: "demo-offer-6", quantity: 1 },
          { offerId: "demo-offer-6", quantity: 1 },
        ],
        orders: [good, good],
      }),
    ),
  );
  assert.equal(b.getSnapshot().cart.length, 1);
  assert.equal(b.getSnapshot().orders.length, 1);
});

test("failed storage never confirms an order or clears the cart; same-key retry saves once", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  let fail = false;
  const box = memoryTestStorage();
  a.restore({
    ...box,
    write(value) {
      if (fail) throw Error("quota");
      box.write(value);
    },
  });
  a.setQuantity("demo-offer-6-medium", 1);
  fail = true;
  assert.throws(() => a.placeTestOrder(valid, "retry-save"), /Opslaan is mislukt/);
  assert.equal(a.getSnapshot().orders.length, 0);
  assert.equal(a.getSnapshot().cart.length, 1);
  assert.equal(a.getSnapshot().storageStatus, "unavailable");
  fail = false;
  a.placeTestOrder(valid, "retry-save");
  a.placeTestOrder(valid, "retry-save");
  assert.equal(a.getSnapshot().orders.length, 1);
  assert.equal(a.getSnapshot().storageStatus, "saved");
});

test("unavailable storage and changed idempotent payload fail explicitly", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  a.restore(null);
  a.setQuantity("demo-offer-6-medium", 1);
  assert.throws(() => a.placeTestOrder(valid, "missing-storage"), /Browseropslag/);
  const b = createCommercialDemoAdapter(undefined, ids());
  b.setQuantity("demo-offer-6-medium", 1);
  b.placeTestOrder(valid, "bound-key");
  assert.throws(
    () => b.placeTestOrder({ ...valid, city: "Amsterdam" }, "bound-key"),
    /andere bestelgegevens/,
  );
  const throwing = createCommercialDemoAdapter();
  assert.doesNotThrow(() =>
    throwing.restore({
      read() {
        throw Error("privacy");
      },
      write() {},
      clear() {},
    }),
  );
  assert.equal(throwing.getSnapshot().storageStatus, "unavailable");
});

test("order ID collision is bounded and never replaces a previous order", () => {
  const a = createCommercialDemoAdapter(undefined, () => "TEST-COLLISION");
  a.setQuantity("demo-offer-6-medium", 1);
  a.placeTestOrder(valid, "id-1");
  a.setQuantity("demo-offer-6-medium", 1);
  assert.throws(() => a.placeTestOrder(valid, "id-2"), /uniek testbestelnummer/);
  assert.equal(a.getSnapshot().orders.length, 1);
  assert.equal(a.getSnapshot().cart.length, 1);
});

test("hydration boot snapshot remains empty and stable while browser storage is restored", () => {
  const storage = memoryTestStorage();
  const a = createCommercialDemoAdapter(undefined, ids());
  a.restore(storage);
  a.setQuantity("demo-offer-6-medium", 1);
  a.placeTestOrder(valid, "ssr-replay");
  const browser = createCommercialDemoAdapter();
  const initial = browser.getServerSnapshot();
  browser.restore(storage);
  assert.equal(browser.getSnapshot().orders.length, 1);
  assert.equal(browser.getSnapshot().restored, true);
  assert.equal(browser.getServerSnapshot(), initial);
  assert.equal(initial.orders.length, 0);
  assert.equal(initial.restored, false);
  assert.equal(createCommercialDemoAdapter().getServerSnapshot().restored, false);
});

import {
  chooseOffer,
  listProducts,
  overLimit,
  relatedItems,
  spellingOptions,
} from "../src/lib/commercial/product-listing";
import { collectionKeys } from "../src/lib/commercial/catalog-locale";
import { buyerCatalog, rehearsalCatalog } from "../src/lib/commercial/catalog-rehearsal";

const listing = { query: "", category: "Alles", sort: "price" as const };
test("twelve categories are round-trippable and partition all published products", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  const ids = collectionKeys.flatMap((category) => {
    const route = buyerLocation("/discover?category=" + category);
    assert.equal(route.category, category);
    const rows = listProducts(snapshot, { ...listing, category: route.category });
    assert.ok(rows.length && rows.every(({ product }) => product.category === category));
    return rows.map(({ product }) => product.id);
  });
  assert.equal(ids.length, 29);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(buyerLocation("/discover?category=bad").category, "Alles");
});
test("qualifying offer determines the card price, detail selection and real seller count", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  const [pot] = listProducts(snapshot, { ...listing, category: "Tuin", maxCents: 3000 });
  assert.equal(pot.offer.id, "demo-offer-6-medium");
  assert.equal(chooseOffer(pot.offers, pot.offer.skuId, pot.offer.id).active.priceCents, 2995);
  const [large] = listProducts(snapshot, { ...listing, query: "pot", minCents: 5000 });
  assert.equal(large.offer.id, "demo-offer-6");
  const [table] = listProducts(snapshot, { ...listing, query: "eettafel" });
  assert.equal(table.sellers, 2);
  assert.equal(table.variants, 2);
  assert.equal(table.offers.length, 3);
  assert.equal(chooseOffer(table.offers, "missing", "missing").changed, true);
  const item = snapshot.offers.find((o) => o.id === "demo-offer-1")!;
  item.availabilityExample = 0;
  assert.equal(
    listProducts(snapshot, { ...listing, query: "eettafel" })[0].offer.id,
    "demo-offer-alternative",
  );
  item.countries = ["BE"];
  const catalog = buyerCatalog(rehearsalCatalog(snapshot));
  assert.equal(
    listProducts(catalog, { ...listing, query: "eettafel", country: "NL" })[0].offers.length,
    2,
  );
  assert.equal(
    listProducts(catalog, { ...listing, query: "eettafel", country: "BE" })[0].offers.length,
    3,
  );
});
test("search resolves Arabic diacritics, localised titles, aliases and specific variants", () => {
  const catalog = createCommercialDemoAdapter().getSnapshot();
  for (const [query, id] of [
    ["طَاوِلَة طعام", "demo-offer-1"],
    ["الأرِيكة", "demo-offer-2"],
    ["sand beige sofa", "demo-offer-2-zandbeige"],
    ["planter ٣٠", "demo-offer-6-medium"],
    ["tafellamp", "demo-offer-10"],
  ]) {
    const hits = listProducts(catalog, { ...listing, query });
    assert.equal(hits[0]?.offer.id, id, query);
  }
  assert.equal(listProducts(catalog, { ...listing, query: "wandkast" }).length, 0);
});

import {
  acceptsPhone,
  acceptsPostalCode,
  streetLine,
  MARKETS,
  COUNTRIES,
} from "../../../packages/markets/index.mjs";
test("destination and language are independent across all four euro markets", () => {
  for (const [country, locale] of [
    ["NL", "nl-NL"],
    ["DE", "de-DE"],
    ["BE", "nl-BE"],
    ["FR", "fr-FR"],
  ]) {
    assert.equal(buyerLocation("/?country=" + country).locale, locale);
    assert.equal(buyerLocation("/?country=" + country + "&lang=ar").locale, "ar-" + country);
  }
  assert.equal(buyerLocation("/?country=BE&lang=fr").locale, "fr-BE");
  assert.equal(buyerLocation("/?country=DE&lang=invalid").locale, "de-DE");
  assert.equal(buyerLocation("/?country=invalid").locale, "nl-NL");
  assert.equal(acceptsPostalCode("DE", "01067"), true);
  assert.equal(acceptsPostalCode("DE", "999"), false);
  assert.equal(acceptsPostalCode("FR", "00000"), false);
  assert.equal(acceptsPostalCode("FR", "75001"), true);
  assert.equal(acceptsPhone("+49 30 1234567", "NL"), true);
  assert.equal(acceptsPhone("+33 1 23 45 67 89", "BE"), true);
  assert.equal(acceptsPhone("+33 1 2", "FR"), false);
  assert.equal(
    streetLine({ country: "FR", houseNumber: "7", addition: "bis", street: "rue Test" }),
    "7 bis rue Test",
  );
});
test("isolated checkout persists the destination and included test tax, independent of display language", () => {
  for (const country of COUNTRIES) {
    const store = memoryTestStorage();
    const a = createCommercialDemoAdapter(undefined, ids());
    a.restore(store);
    const payload = {
      ...valid,
      country,
      paymentMethod: marketPayments(country)[0],
      postalCode: MARKETS[country].postalExample,
    };
    const invalidMethod = country === "NL" ? "test-bancontact" : "test-ideal";
    assert.ok(validateCheckout({ ...payload, paymentMethod: invalidMethod }).paymentMethod);
    assert.throws(
      () => a.placeTestOrder({ ...payload, paymentMethod: invalidMethod }, "bad-method"),
      /Controleer/,
    );
    assert.deepEqual(validateCheckout(payload), {});
    a.setQuantity("demo-offer-6-medium", 1);
    a.placeTestOrder(payload, "order-" + country);
    const second = createCommercialDemoAdapter();
    second.restore(store);
    const c = second.getSnapshot().orders[0].checkout!;
    assert.equal(c.country, country);
    assert.equal(c.vatIncludedCents, { NL: 606, BE: 606, DE: 557, FR: 582 }[country]);
  }
});

import {
  cartLines,
  priceImpact,
  sellerGroups,
  remainingCart,
  priceAgreement,
  matchesQuote,
} from "../src/lib/commercial/basket";
import { marketPayments } from "../src/lib/commercial/shop-pricing";
import { catalogText } from "../src/lib/commercial/catalog-locale";
import { productDetails } from "../src/lib/commercial/demo-product-details";
test("separate seller checkout charges shipping only for that order and retains the other cart", () => {
  const store = memoryTestStorage(),
    a = createCommercialDemoAdapter(undefined, ids());
  a.restore(store);
  a.setQuantity("demo-offer-1", 1);
  a.setQuantity("demo-offer-6-medium", 1);
  assert.equal(a.quote("demo-b").totalCents, 2995);
  assert.equal(a.quote("demo-a").totalCents, 74900);
  assert.throws(() => a.placeTestOrder(valid, "wrong", "not-in-basket"), /leeg/);
  const id = a.placeTestOrder(valid, "separate", "demo-b");
  assert.equal(a.placeTestOrder(valid, "separate", "demo-b"), id);
  assert.throws(() => a.placeTestOrder(valid, "separate", "demo-a"), /bestelsleutel/);
  const restored = createCommercialDemoAdapter();
  restored.restore(store);
  assert.deepEqual(restored.getSnapshot().cart, [{ offerId: "demo-offer-1", quantity: 1 }]);
  const [order] = restored.getSnapshot().orders;
  assert.equal(order.sellerScope, "demo-b");
  assert.equal(order.checkout?.shippingCents, 495);
  assert.equal(order.totalCents, 3490);
  assert.equal(order.lines.length, 1);
  assert.equal(order.lines[0].sellerId, "demo-b");
});
test("group by seller identity even when store labels coincide, and respect country changes", () => {
  const a = createCommercialDemoAdapter();
  a.setQuantity("demo-offer-1", 1);
  a.setQuantity("demo-offer-alternative", 1);
  const snapshot = a.getSnapshot();
  snapshot.offers.forEach((o) => (o.sellerName = "Same display name"));
  snapshot.offers[0].countries = ["DE"];
  const groups = sellerGroups(cartLines(snapshot, "FR"), "FR");
  assert.equal(groups.length, 2);
  assert.equal(groups[0].blocked, true);
  assert.equal(groups[1].blocked, false);
  assert.equal(cartLines(snapshot, "DE", "demo-a")[0].issue, "");
  assert.throws(() => a.placeTestOrder(valid, "nl"), /dit land/);
  assert.equal(snapshot.cart.length, 2);
  assert.deepEqual(
    remainingCart(
      [
        { offerId: "a", quantity: 3 },
        { offerId: "b", quantity: 1 },
      ],
      [{ offerId: "a", quantity: 2 }],
    ),
    [
      { offerId: "a", quantity: 1 },
      { offerId: "b", quantity: 1 },
    ],
  );
});
test("quoted totals, selected merchant, variant, packs and destination cannot change silently", () => {
  const a = createCommercialDemoAdapter();
  a.setQuantity("demo-offer-1", 1);
  a.setQuantity("demo-offer-2", 1);
  const agreement = priceAgreement(cartLines(a.getSnapshot(), "FR"), "express", "FR");
  const quote = {
    ...structuredClone(agreement),
    id: "quote-1",
    expiresAt: Date.now() + 10000,
    currency: "EUR",
    tax: "synthetic-native-zero-v1",
  };
  assert.equal(matchesQuote(quote, agreement), true);
  assert.equal(matchesQuote({ ...quote, lines: [...quote.lines].reverse() }, agreement), true);
  for (const change of [
    { country: "NL" as const },
    { currency: "USD" },
    { checkoutPolicy: "separate" as const },
    { shippingPolicy: "another-tariff" },
    { tax: "other" },
    { shippingMethod: "standaard" as const },
    { totalCents: 0 },
    { shippingCents: 0 },
    { subtotalCents: 0 },
    { lines: [quote.lines[0], quote.lines[0]] },
  ])
    assert.equal(matchesQuote({ ...quote, ...change }, agreement), false);
  for (const key of [
    "offerId",
    "skuId",
    "sellerId",
    "productId",
    "packQuantity",
    "unitPriceCents",
    "quantity",
  ]) {
    const lines = [{ ...quote.lines[0], [key]: "changed" }, quote.lines[1]];
    assert.equal(matchesQuote({ ...quote, lines }, agreement), false, key);
  }
});
test("all launch languages have product names and descriptions and actual market payment choices", () => {
  for (const lang of ["de", "fr", "en", "ar"] as const) {
    for (const product of createCommercialDemoAdapter().getSnapshot().products) {
      const details = productDetails(product.id);
      assert.ok(details.description && details.specs.length);
      assert.notEqual(catalogText(product.title, lang), product.title);
      assert.notEqual(catalogText(details.description, lang), details.description);
    }
  }
  assert.equal(marketPayments("NL")[0], "test-ideal");
  assert.equal(marketPayments("BE")[0], "test-bancontact");
  assert.equal(marketPayments("DE")[0], "test-card");
  assert.equal(marketPayments("FR")[0], "test-card");
});

test("seller edits survive a reload, require review and cause cart re-confirmation without changing receipts", () => {
  const storage = memoryTestStorage();
  function open() {
    const adapter = createCommercialDemoAdapter();
    adapter.restore(storage);
    return adapter;
  }
  const item = "demo-offer-1";
  const seller = open();
  seller.setQuantity(item, 1);
  seller.placeTestOrder(valid, "at-original-price");
  seller.setQuantity(item, 2);
  seller.setOfferPrice(item, 60100);
  assert.throws(() => open().quote(), /zichtbaar/);
  assert.throws(() => open().moderate(item, "publish"));
  open().requestReview(item);
  open().moderate(item, "draft");
  open().setOfferPrice(item, 62350);
  open().requestReview(item);
  open().moderate(item, "publish");
  const buyer = open();
  const before = buyer.getSnapshot();
  assert.equal(before.history?.length, 6);
  assert.equal(before.offers[0].state, "published");
  assert.equal(before.offers[0].priceCents, 62350);
  assert.equal(before.orders[0].lines[0].unitPriceCents, 74900);
  assert.equal(before.cart[0].previousCents, 74900);
  assert.equal(cartLines(before, "NL")[0].priceChanged, true);
  assert.throws(() => buyer.placeTestOrder(valid, "pending-change"), /prijs/);
  buyer.setQuantity(item, 2);
  assert.equal(open().quote().totalCents, 124700);
  assert.equal(cartLines(open().getSnapshot(), "NL")[0].issue, "");
  open().placeTestOrder(valid, "after-change");
  assert.deepEqual(
    open()
      .getSnapshot()
      .orders.map((o) => o.totalCents),
    [74900, 124700],
  );
});

test("offer history ignores foreign identities and out-of-order transitions without touching other data", () => {
  const storage = memoryTestStorage();
  const a = createCommercialDemoAdapter();
  a.restore(storage);
  a.setQuantity("demo-offer-1", 1);
  a.setOfferPrice("demo-offer-2", 4500);
  const raw = JSON.parse(storage.value!);
  const edit = raw.history[0];
  for (const invalid of [
    { ...edit, kind: "publish", previousCents: 4500 },
    { ...edit, id: "demo-offer-1", priceCents: 1 },
    { ...edit, sellerId: "demo-a" },
    { ...edit, at: "now" },
    { ...edit, previousCents: 4500, priceCents: 0 },
    { ...edit, previousCents: 4500, availabilityExample: 99 },
    { ...edit, skuId: "another" },
    null,
  ])
    raw.history.push(invalid);
  const b = createCommercialDemoAdapter();
  b.restore(memoryTestStorage(JSON.stringify(raw)));
  const snapshot = b.getSnapshot();
  assert.equal(snapshot.history?.length, 1);
  assert.equal(snapshot.cart.length, 1);
  assert.equal(snapshot.offers[0].priceCents, 74900);
  assert.equal(snapshot.offers[1].state, "draft");
  assert.equal(snapshot.offers[1].priceCents, 4500);
  assert.equal(b.getServerSnapshot().offers[1].state, "published");
});

test("a stale tab cannot overwrite another tab's receipt or catalog change", () => {
  const store = memoryTestStorage();
  const first = createCommercialDemoAdapter(),
    stale = createCommercialDemoAdapter();
  first.restore(store);
  first.setQuantity("demo-offer-1", 1);
  stale.restore(store);
  first.placeTestOrder(valid, "tab-1");
  assert.throws(() => stale.placeTestOrder(valid, "tab-2"), /tabblad/);
  assert.throws(() => stale.setOfferPrice("demo-offer-1", 100), /tabblad/);
  assert.equal(stale.getSnapshot().orders.length, 0);
  const fresh = createCommercialDemoAdapter();
  fresh.restore(store);
  assert.equal(fresh.getSnapshot().orders.length, 1);
  assert.equal(fresh.getSnapshot().cart.length, 0);
  assert.equal(fresh.getSnapshot().offers[0].priceCents, 74900);
});

test("legacy Belgian test receipts stay readable and new checkouts use a local payment choice", () => {
  const store = memoryTestStorage();
  const a = createCommercialDemoAdapter();
  a.restore(store);
  const checkout = {
    ...valid,
    country: "BE" as const,
    postalCode: "1000",
    paymentMethod: "test-bancontact" as const,
  };
  a.setQuantity("demo-offer-6-medium", 1);
  a.placeTestOrder(checkout, "old");
  const original = JSON.parse(store.value!);
  const [first] = original.orders;
  first.payment = first.checkout.paymentMethod = "test-ideal";
  const after = createCommercialDemoAdapter();
  after.restore(memoryTestStorage(JSON.stringify(original)));
  assert.equal(after.getSnapshot().orders[0].payment, "test-ideal");
  assert.ok(validateCheckout({ ...checkout, paymentMethod: "test-ideal" }).paymentMethod);
});

import { operations, filterOffers } from "../src/lib/commercial/operations";
test("seller projection contains only scoped line snapshots and counts pack units, without private or payment fields", () => {
  const a = createCommercialDemoAdapter();
  a.setQuantity("demo-offer-1", 1);
  a.setQuantity("demo-offer-pack-2", 1);
  a.setQuantity("demo-offer-6-medium", 2);
  const id = a.placeTestOrder({ ...valid, shippingMethod: "express" }, "secret-key");
  a.setOfferPrice("demo-offer-1", 1000);
  a.requestReview("demo-offer-1");
  const scoped = () => operations(a.getSnapshot(), "demo-a");
  const all = operations(a.getSnapshot(), null),
    b = operations(a.getSnapshot(), "demo-b");
  assert.equal(all.totals.units, 5);
  assert.equal(scoped().totals.units, 3);
  assert.equal(all.totals.cents, scoped().totals.cents + b.totals.cents);
  assert.equal(all.totals.cents + 795, a.getSnapshot().orders[0].totalCents);
  assert.equal(all.totals.skus, 33);
  assert.equal(scoped().totals.review, 2);
  assert.equal(b.totals.review, 0);
  assert.equal(b.events.length, 0);
  assert.equal(scoped().events.length, 2);
  assert.equal(b.totals.cents, 5990);
  assert.equal(scoped().totals.cents, 224700);
  assert.doesNotMatch(
    JSON.stringify(b),
    /secret-key|test@voorbeeld|Teststraat|test-ideal|demo-a|Voorbeeldwinkel A/,
  );
  assert.equal(operations(a.getSnapshot(), "unlisted").orders.length, 0);
  assert.equal(filterOffers(scoped().offers, "review", "sku prd 001", "fr").length, 1);
  assert.equal(filterOffers(b.offers, "all", "übertopf 30", "de")[0].id, "demo-offer-6-medium");
  a.prepareOrder(id, "demo-a");
  assert.equal(scoped().totals.open, 0);
  assert.equal(operations(a.getSnapshot(), null).totals.open, 1);
  a.prepareOrder(id, "demo-b");
  assert.equal(operations(a.getSnapshot(), null).totals.open, 0);
});

test("cancel once before preparation, keep the receipt, exclude cancelled units and stop seller work", () => {
  const storage = memoryTestStorage(),
    a = createCommercialDemoAdapter();
  a.restore(storage);
  a.setQuantity("demo-offer-1", 1);
  a.setQuantity("demo-offer-6-medium", 2);
  const id = a.placeTestOrder(valid, "cancel-order");
  const receipt = a.getSnapshot().orders[0];
  a.cancelTestOrder(id);
  const cancelled = storage.read();
  a.cancelTestOrder(id);
  assert.equal(storage.read(), cancelled);
  const b = createCommercialDemoAdapter();
  b.restore(storage);
  const restored = b.getSnapshot().orders[0];
  assert.ok(restored.cancelledAt);
  assert.equal(restored.totalCents, receipt.totalCents);
  assert.deepEqual(restored.lines, receipt.lines);
  assert.equal(b.placeTestOrder(valid, "cancel-order"), id);
  assert.throws(() => b.prepareOrder(id, "demo-a"), /geannuleerd/);
  assert.throws(() => b.requestTestReturn(id, "demo-offer-1", 1), /status/);
  for (const scope of [null, "demo-a", "demo-b"]) {
    const data = operations(b.getSnapshot(), scope);
    assert.equal(data.orders.length, 1);
    assert.equal(data.totals.open, 0);
    assert.equal(data.totals.units, 0);
    assert.equal(data.totals.cents, 0);
  }
});

test("return notices follow the purchased seller, offer and physical pack units across reloads", () => {
  const storage = memoryTestStorage(),
    a = createCommercialDemoAdapter();
  a.restore(storage);
  a.setQuantity("demo-offer-1", 1);
  a.setQuantity("demo-offer-pack-2", 1);
  a.setQuantity("demo-offer-6-medium", 2);
  const id = a.placeTestOrder(valid, "return-order");
  const receipt = a.getSnapshot().orders[0];
  assert.throws(() => a.requestTestReturn(id, "demo-offer-pack-2", 1), /status/);
  a.prepareOrder(id, "demo-a");
  assert.throws(() => a.cancelTestOrder(id), /mogelijk/);
  for (const units of [0, -1, 1.5, 3, NaN])
    assert.throws(() => a.requestTestReturn(id, "demo-offer-pack-2", units), /aantal/);
  a.requestTestReturn(id, "demo-offer-pack-2", 2);
  const first = storage.read();
  a.requestTestReturn(id, "demo-offer-pack-2", 2);
  assert.equal(storage.read(), first);
  assert.throws(() => a.requestTestReturn(id, "demo-offer-1", 1), /retour/);
  assert.throws(() => a.seeTestReturn(id, "demo-b"), /status/);
  assert.equal(operations(a.getSnapshot(), "demo-b").orders[0].notices.length, 0);
  assert.equal(operations(a.getSnapshot(), "demo-a").totals.open, 1);
  const b = createCommercialDemoAdapter();
  b.restore(storage);
  b.seeTestReturn(id, "demo-a");
  const seen = storage.read();
  b.seeTestReturn(id, "demo-a");
  assert.equal(storage.read(), seen);
  assert.equal(operations(b.getSnapshot(), "demo-a").totals.open, 0);
  b.prepareOrder(id, "demo-b");
  b.requestTestReturn(id, "demo-offer-6-medium", 1);
  const c = createCommercialDemoAdapter();
  c.restore(storage);
  const order = c.getSnapshot().orders[0];
  assert.equal(order.returnNotices?.length, 2);
  assert.ok(order.returnNotices?.[0].seenAt);
  assert.equal(order.returnNotices?.[1].seenAt, undefined);
  assert.equal(order.totalCents, receipt.totalCents);
  assert.deepEqual(order.checkout, receipt.checkout);
  assert.deepEqual(order.lines, receipt.lines);
  const data = JSON.parse(storage.read()!);
  data.orders[0].returnNotices[0].units = 200;
  const d = createCommercialDemoAdapter();
  d.restore(memoryTestStorage(JSON.stringify(data)));
  assert.equal(d.getSnapshot().orders.length, 0);
});

test("regional product vocabulary, German transliteration and measurements retain the matching variant", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  for (const [query, productId] of [
    ["eettafel 180x90", "prd_001"],
    ["cremeweiss uebertopf", "prd_006"],
    ["Kopfhoerer", "prd_015"],
    ["koptelefoons", "prd_015"],
    ["casque sans fil", "prd_015"],
    ["gsm 128GB", "prd_016"],
    ["Handy 128 GB", "prd_016"],
    ["téléphone portable 128Go", "prd_016"],
    ["bluetooth box", "prd_017"],
    ["appareil photo", "prd_018"],
    ["parfum 50ml", "prd_019"],
    ["Foehn 1800w", "prd_020"],
    ["Holzspielzeug", "prd_021"],
    ["camion jouet", "prd_022"],
    ["sportschoenen", "prd_023"],
    ["tapis de yoga", "prd_024"],
    ["Trinkflasche 500ml", "prd_025"],
    ["sac à dos", "prd_026"],
    ["handgepaeck 55cm", "prd_027"],
    ["koffiezetapparaat", "prd_028"],
    ["machine a cafe", "prd_028"],
    ["airfryer", "prd_029"],
    ["bouilloires", "prd_030"],
  ]) {
    const matches = listProducts(snapshot, { ...listing, query });
    assert.ok(
      matches.some(({ product }) => product.id === productId),
      query,
    );
  }
  assert.equal(
    listProducts(snapshot, { ...listing, query: "cache-pot 30cm" })[0].offer.id,
    "demo-offer-6-medium",
  );
  assert.equal(
    listProducts(snapshot, { ...listing, query: "übertopf 45cm" })[0].offer.id,
    "demo-offer-6",
  );
});

test("feedback follows a prepared test line and preserves the decision and original comment", () => {
  const box = memoryTestStorage();
  const a = createCommercialDemoAdapter(undefined, ids());
  a.restore(box);
  const offer = "demo-offer-1";
  a.setQuantity(offer, 1);
  const id = a.placeTestOrder(valid, "review");
  const input = {
    received: true,
    stars: 4,
    comment: "Het blad is mooi afgewerkt en stevig.",
    language: "nl" as const,
  };
  assert.throws(() => a.writeFeedback!(id, offer, input), /beoordeeld/);
  a.prepareOrder(id, "demo-a");
  for (const invalid of [
    { stars: 0 },
    { comment: "Te kort" },
    { received: false },
    { comment: "Mail naar iemand@example.test" },
  ])
    assert.throws(() => a.writeFeedback!(id, offer, { ...input, ...invalid }), /score/);
  a.writeFeedback!(id, offer, input);
  const row = a.getSnapshot().feedback![0];
  assert.equal(row.status, "pending");
  assert.throws(() => a.writeFeedback!(id, offer, { ...input, stars: 5 }), /beoordeeld/);
  a.moderateFeedback!(row.id, "pending", "publish");
  assert.throws(() => a.moderateFeedback!(row.id, "pending", "private"), /status/);
  assert.equal(a.getSnapshot().feedback![0].status, "published");
  a.moderateFeedback!(row.id, "published", "irrelevant");
  assert.throws(() => a.moderateFeedback!(row.id, "removed", "publish"), /status/);
  const data = JSON.parse(box.read()!);
  data.feedback.push(data.feedback[0], { ...data.feedback[0], id: "missing", stars: 9 });
  const after = createCommercialDemoAdapter();
  after.restore(memoryTestStorage(JSON.stringify(data)));
  const reviews = after.getSnapshot().feedback!;
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].reason, "irrelevant");
  assert.equal(reviews[0].comment, input.comment);
  data.feedback[0].productId = "prd_008";
  data.feedback[1].reason = null;
  const recovered = createCommercialDemoAdapter();
  recovered.restore(memoryTestStorage(JSON.stringify(data)));
  assert.equal(recovered.getSnapshot().feedback!.length, 0);
  assert.equal(recovered.getSnapshot().orders[0].id, id);
});

test("support keeps a scoped message history and cannot change order amounts or service events", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  const box = memoryTestStorage();
  a.restore(box);
  const offer = "demo-offer-1";
  a.setQuantity(offer, 1);
  a.setQuantity("demo-offer-alternative", 1);
  const id = a.placeTestOrder(valid, "case");
  const order = structuredClone(a.getSnapshot().orders[0]);
  const open = {
    action: "open",
    version: 0,
    topic: "wrongItem",
    message: "Er ontbreekt een onderdeel aan het product.",
    language: "nl",
  } as const;
  assert.throws(() => a.updateCase!(id, "missing", "buyer", open), /bericht/);
  a.updateCase!(id, offer, "buyer", open);
  a.updateCase!(id, offer, "buyer", open);
  assert.equal(operations(a.getSnapshot(), "demo-a").orders[0].cases.length, 0);
  assert.equal(operations(a.getSnapshot(), "demo-b").orders[0].cases.length, 0);
  assert.equal(operations(a.getSnapshot(), null).orders[0].cases[0].state, "waitingPlatform");
  assert.throws(
    () => a.updateCase!(id, offer, "seller", { ...open, action: "accept", version: 1 }),
    /bericht/,
  );
  const consult = {
    ...open,
    action: "consult",
    version: 1,
    message: "Wilt u de inhoud van de doos nakijken?",
  } as const;
  assert.throws(
    () => a.updateCase!(id, offer, "seller", { ...open, action: "reply", version: 1 }),
    /bericht/,
  );
  assert.throws(
    () => a.updateCase!(id, offer, "admin", { ...consult, message: open.message }),
    /nieuw bericht/,
  );
  a.updateCase!(id, offer, "admin", consult);
  const seller = operations(a.getSnapshot(), "demo-a").orders[0].cases;
  assert.equal(seller.length, 1);
  assert.deepEqual(
    seller[0].events.map((e) => e.message),
    [consult.message],
  );
  assert.equal(seller[0].version, 2);
  a.updateCase!(id, offer, "seller", {
    ...open,
    action: "reply",
    version: 2,
    message: "Is de doos onbeschadigd aangekomen?",
  });
  a.updateCase!(id, offer, "buyer", {
    ...open,
    action: "escalate",
    version: 3,
    message: "Graag hulp bij mijn bestelling.",
  });
  a.updateCase!(id, offer, "admin", {
    ...open,
    action: "accept",
    version: 4,
    message: "Het artikel is inderdaad incompleet.",
  });
  const stored = JSON.parse(box.read()!);
  stored.cases[0].state = "closed";
  stored.cases[0].dueAt = null;
  const reload = createCommercialDemoAdapter();
  reload.restore(memoryTestStorage(JSON.stringify(stored)));
  const thread = reload.getSnapshot().cases![0];
  assert.equal(thread.events.length, 5);
  assert.equal(thread.state, "decided");
  assert.ok(thread.dueAt);
  assert.deepEqual(reload.getSnapshot().orders[0], order);
  stored.cases[0].events[1].role = "seller";
  const malformed = createCommercialDemoAdapter();
  malformed.restore(memoryTestStorage(JSON.stringify(stored)));
  assert.deepEqual(malformed.getSnapshot().cases, []);
  assert.deepEqual(malformed.getSnapshot().orders[0], order);
});

test("A legacy direct reply is preserved for support and never becomes a new referral or a buyer-visible answer", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  const box = memoryTestStorage();
  a.restore(box);
  const offer = "demo-offer-1";
  a.setQuantity(offer, 1);
  const id = a.placeTestOrder(valid, "old-support");
  const initial = {
    action: "open",
    version: 0,
    topic: "wrongItem",
    language: "nl",
    message: "Er ontbreekt een onderdeel aan het product.",
  } as const;
  a.updateCase!(id, offer, "buyer", initial);
  const old = JSON.parse(box.read()!);
  const raw = old.cases[0];
  raw.events.push({
    ...raw.events[0],
    role: "seller",
    action: "reply",
    message: "Kunnen wij het onderdeel nog bezorgen?",
  });
  const forged = createCommercialDemoAdapter();
  forged.restore(memoryTestStorage(JSON.stringify(old)));
  assert.deepEqual(forged.getSnapshot().cases, []);
  delete raw.version;
  const saved = memoryTestStorage(JSON.stringify(old));
  const current = createCommercialDemoAdapter();
  current.restore(saved);
  assert.equal(operations(current.getSnapshot(), null).orders[0].cases[0].state, "waitingPlatform");
  assert.deepEqual(operations(current.getSnapshot(), "demo-a").orders[0].cases, []);
  current.updateCase!(id, offer, "admin", {
    ...initial,
    version: 2,
    action: "reply",
    message: "We kijken of het onderdeel nog op voorraad is.",
  });
  const later = createCommercialDemoAdapter();
  later.restore(saved);
  assert.equal(operations(later.getSnapshot(), null).orders[0].cases[0].events.length, 3);
  assert.deepEqual(operations(later.getSnapshot(), "demo-a").orders[0].cases, []);
  assert.equal(later.getSnapshot().cases![0].state, "waitingBuyer");
});

test("browser order filters find older receipts and follow the current support participant", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  const offer = "demo-offer-1";
  const idsPlaced: string[] = [];
  for (let n = 0; n < 12; n++) {
    a.setQuantity(offer, 1);
    idsPlaced.push(a.placeTestOrder(valid, "filter-" + n));
  }
  const id = idsPlaced[0];
  assert.equal(localOrderPage(a.getSnapshot(), initialOrders).orders.length, 10);
  assert.deepEqual(
    localOrderPage(a.getSnapshot(), { ...initialOrders, page: 2 }).orders.map((o) => o.id),
    idsPlaced.slice(0, 2).reverse(),
  );
  const open = {
    action: "open",
    version: 0,
    topic: "wrongItem",
    message: "Er ontbreekt een onderdeel aan het product.",
    language: "nl",
  } as const;
  a.updateCase!(id, offer, "buyer", open);
  const query = { ...initialOrders, queue: "reply" as const };
  assert.equal(localOrderPage(a.getSnapshot(), query).orderPage.total, 0);
  a.updateCase!(id, offer, "admin", {
    ...open,
    action: "reply",
    version: 1,
    message: "Is de doos onbeschadigd aangekomen?",
  });
  assert.equal(
    localOrderPage(a.getSnapshot(), { ...query, number: id.toLowerCase() }).orders[0].id,
    id,
  );
  assert.equal(localOrderPage(a.getSnapshot(), { ...query, number: "other" }).orderPage.total, 0);
  assert.equal(localOrderPage(a.getSnapshot(), { ...query, queue: "returns" }).orderPage.total, 0);
});

test("redacted statements retain the original amounts and omit buyer and operator data", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  a.setQuantity("demo-offer-6-medium", 1);
  a.placeTestOrder(valid, "local-attempt-key");
  const order = a.getSnapshot().orders[0];
  const value = orderSummary(order)!;
  assert.equal(value.subtotalCents, 2995);
  assert.equal(value.shippingCents, 495);
  assert.equal(value.totalCents, 3490);
  assert.equal(value.afterRefundCents, 3490);
  assert.equal(value.vatIncludedCents, order.checkout!.vatIncludedCents);
  const bytes = JSON.stringify(value);
  for (const key of [
    "email",
    "phone",
    "firstName",
    "lastName",
    "postalCode",
    "address",
    "street",
    "city",
    "idempotencyKey",
    "preparedSellerIds",
    "local-attempt-key",
    valid.email,
    valid.phone,
  ]) {
    assert.equal(bytes.includes(key), false, key);
  }
  assert.equal(orderSummary({ ...order, checkout: undefined }), null);
});
test("buy again requires the same current supplier, SKU and pack in the selected destination", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  const offer = a.getSnapshot().offers.find((o) => o.id === "demo-offer-6-medium")!;
  const line = {
    offerId: offer.id,
    skuId: offer.skuId,
    sellerId: offer.sellerId,
    packQuantity: offer.packQuantity,
    productId: offer.productId,
  };
  assert.equal(
    currentPurchaseOffer(line, [{ ...offer, priceCents: 2850 }], "BE")?.priceCents,
    2850,
  );
  for (const change of [
    { skuId: "other-size" },
    { sellerId: "other" },
    { packQuantity: 2 },
    { id: "other" },
    { productId: "other" },
    { availabilityExample: 0 },
    { countries: ["DE" as const] },
    { state: "review" as const },
    { state: "draft" as const },
  ]) {
    assert.equal(currentPurchaseOffer(line, [{ ...offer, ...change }], "BE"), undefined);
  }
});

function bottleBasket() {
  const store = memoryTestStorage(),
    adapter = createCommercialDemoAdapter(undefined, ids());
  adapter.restore(store);
  adapter.setQuantity("demo-offer-6-medium", 1);
  adapter.setQuantity("demo-offer-25", 1);
  const original = adapter.getSnapshot();
  return { store, adapter, original };
}

test("single shop switch can lower the final amount even when one item costs more", () => {
  const { store, adapter, original } = bottleBasket();
  const choice = basketOption(original, "NL")!;
  assert.equal(choice.title, original.products.find((p) => p.id === "prd_025")?.title);
  assert.equal(choice.source.priceCents, 1995);
  assert.equal(choice.target.priceCents, 2095);
  assert.deepEqual(choice.before, { items: 4990, shipping: 495, total: 5485 });
  assert.deepEqual(choice.after, { items: 5090, shipping: 0, total: 5090 });
  assert.equal(adapter.getSnapshot(), original);
  const other = basketOption({ ...original, checkoutPolicy: "separate" }, "BE")!;
  assert.deepEqual(other.before, { items: 4990, shipping: 990, total: 5980 });
  assert.deepEqual(other.after, choice.after);
  assert.throws(() => checkedSwitch(original, "BE", choice.key), /gewijzigd/);
  assert.throws(() => adapter.acceptBasketOption("NL", other.key), /gewijzigd/);
  assert.equal(adapter.getSnapshot(), original);
  adapter.acceptBasketOption("NL", choice.key);
  assert.equal(basketOption(adapter.getSnapshot(), "NL"), null);
  assert.throws(() => adapter.acceptBasketOption("NL", choice.key), /gewijzigd/);
  const restored = createCommercialDemoAdapter();
  restored.restore(store);
  assert.deepEqual(restored.getSnapshot().cart, [
    { offerId: "demo-offer-6-medium", quantity: 1 },
    { offerId: "demo-offer-bottle-b", quantity: 1 },
  ]);
  assert.equal(restored.getSnapshot().orders.length, 0);
  const order = adapter.placeTestOrder(valid, "all-choices-final");
  const placed = adapter.getSnapshot().orders.find((x) => x.id === order)!;
  assert.equal(placed.totalCents, 5090);
  assert.deepEqual(
    placed.lines.map((l) => [l.quantity, l.sellerId]),
    [
      [1, "demo-b"],
      [1, "demo-b"],
    ],
  );
});
test("the basket never proposes a different product, SKU, pack size, variant, unavailable or ineligible offer", () => {
  const { original } = bottleBasket();
  const candidate = basketOption(original, "DE")!;
  for (const delta of [
    { packQuantity: 2 },
    { variant: "andere" },
    { skuId: "another" },
    { productId: "prd_001" },
    { state: "review" as const },
    { availabilityExample: 0 },
    { countries: ["BE" as const] },
    { priceCents: 3000 },
    { sellerId: "demo-a" },
  ]) {
    const offers = original.offers.map((o) =>
      o.id === candidate.target.id ? { ...o, ...delta } : o,
    );
    assert.equal(basketOption({ ...original, offers }, "DE"), null);
  }
  const offers = original.offers.map((o) =>
    o.id === candidate.target.id ? { ...o, priceCents: 2096 } : o,
  );
  assert.throws(() => checkedSwitch({ ...original, offers }, "DE", candidate.key), /gewijzigd/);
  const cart = original.cart.map((l) => ({ ...l, previousCents: 3900 }));
  assert.equal(basketOption({ ...original, cart }, "DE"), null);
  assert.equal(basketOption({ ...original, connectionError: "offline" }, "DE"), null);
});
test("a switch merges existing lines within the quantity ceiling and checks the sum across stores", () => {
  const { adapter } = bottleBasket();
  adapter.setQuantity("demo-offer-6-medium", 0);
  adapter.setQuantity("demo-offer-bottle-b", 2);
  const contents = adapter.getSnapshot();
  const choice = basketOption(contents, "FR")!;
  assert.equal(choice.after.total, 5985);
  assert.equal(choice.target.id, "demo-offer-25");
  assert.deepEqual(checkedSwitch(contents, "FR", choice.key), [
    { offerId: "demo-offer-25", quantity: 3 },
  ]);
  const offers = contents.offers.map((o) =>
    o.id === choice.target.id ? { ...o, availabilityExample: 2 } : o,
  );
  assert.equal(basketOption({ ...contents, offers }, "FR"), null);
  adapter.setQuantity("demo-offer-25", 9);
  assert.equal(basketOption(adapter.getSnapshot(), "FR"), null);
  assert.throws(() => adapter.acceptBasketOption("FR", choice.key), /gewijzigd/);
});
test("an explicit switch is one cart mutation and cannot overwrite a change from another tab", () => {
  const { adapter, store, original } = bottleBasket();
  const other = createCommercialDemoAdapter();
  other.restore(store);
  const option = basketOption(original, "NL")!;
  other.setQuantity("demo-offer-25", 2);
  const saved = store.value;
  assert.throws(() => adapter.acceptBasketOption("NL", option.key), /ander tabblad/);
  assert.equal(store.value, saved);
  assert.equal(adapter.getSnapshot(), original);
});

test("selected pack price follows the exact seller, without changing other variants", () => {
  const [table] = listProducts(createCommercialDemoAdapter().getSnapshot(), {
    ...listing,
    query: "eettafel",
  });
  const selected = chooseOffer(table.offers, table.offer.skuId, "demo-offer-alternative");
  assert.equal(selected.active.priceCents, 75900);
  assert.equal(selected.variants.length, 2);
  assert.equal(
    selected.variants.find((o) => o.skuId === selected.active.skuId),
    selected.active,
  );
  assert.equal(selected.variants.find((o) => o.packQuantity === 2)?.id, "demo-offer-pack-2");
  assert.equal(table.offer.priceCents, 74900);
  assert.equal(selected.options[0], table.offer);
});

test("related products form useful sets, excluding withdrawn and unavailable stock across languages", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  for (const language of ["nl", "de", "fr", "en", "ar"] as const) {
    const rows = listProducts(snapshot, { ...listing, language, sort: "title" });
    for (const row of rows) {
      const related = relatedItems(rows, row);
      const ids = related.map((x) => x.product.id);
      assert.ok(ids.length >= 1 && ids.length <= 8);
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(!ids.includes(row.product.id));
      assert.ok(!ids.includes("prd_003"));
      assert.ok(related.every((x) => x.offer.availabilityExample > 0));
      if (row.product.id === "prd_001") {
        assert.equal(ids[0], "prd_011");
        assert.ok(!ids.includes("prd_019"));
      }
    }
  }
  snapshot.offers.find((o) => o.productId === "prd_011")!.availabilityExample = 0;
  const filtered = listProducts(snapshot, listing);
  const table = filtered.find((row) => row.product.id === "prd_001")!;
  assert.ok(!relatedItems(filtered, table).some((row) => row.product.id === "prd_011"));
  assert.deepEqual(relatedItems([table], table), []);
});

test("explicit spelling suggestions retain local accents and the rest of the query", () => {
  const catalog = createCommercialDemoAdapter().getSnapshot();
  for (const [language, query, expected] of [
    ["nl", "koptelefon", "koptelefoon"],
    ["de", "Kopfhörre", "Kopfhörer"],
    ["fr", "casqeu sans fil", "Casque sans fil"],
    ["fr", "ceramiquue", "céramique"],
    ["nl", "koptelefpon", "koptelefoon"],
    ["en", "headphxnes", "headphones"],
    ["ar", "سمعات", "سماعات"],
  ] as const) {
    const options = { ...listing, language, query };
    assert.equal(listProducts(catalog, options).length, 0, query);
    const suggestions = spellingOptions(catalog, options);
    assert.ok(suggestions.includes(expected), query + " → " + suggestions);
    assert.ok(listProducts(catalog, { ...options, query: expected }).length);
  }
});

test("correction never changes filters, seller, pack counts, destination or publication status", () => {
  const catalog = createCommercialDemoAdapter().getSnapshot();
  const options = { ...listing, query: "koptelefon" };
  assert.deepEqual(
    spellingOptions(catalog, { ...options, merchant: "demo-b", maxCents: 7000 }),
    [],
  );
  assert.deepEqual(spellingOptions(catalog, { ...options, includeIds: new Set(["prd_006"]) }), []);
  assert.deepEqual(spellingOptions(catalog, { ...options, category: "Sport" }), []);
  assert.deepEqual(spellingOptions(catalog, { ...options, query: "koptelefon 99999" }), []);
  assert.deepEqual(spellingOptions(catalog, { ...options, query: "zzz-nothing" }), []);
  assert.deepEqual(spellingOptions(catalog, { ...options, query: "x".repeat(200) }), []);
  for (const o of catalog.offers.filter((x) => x.productId === "prd_015")) o.countries = ["NL"];
  assert.deepEqual(spellingOptions(catalog, { ...options, country: "BE" }), []);
  assert.deepEqual(spellingOptions(catalog, { ...options, country: "NL" }), ["koptelefoon"]);
  for (const o of catalog.offers.filter((x) => x.productId === "prd_015")) o.state = "draft";
  assert.deepEqual(spellingOptions(catalog, options), []);
});

test("German ae, oe, ue spelling aliases still find their exact items", () => {
  const catalog = createCommercialDemoAdapter().getSnapshot();
  const matches = listProducts(catalog, { ...listing, language: "de", query: "Kopfhoerer" });
  assert.deepEqual(
    matches.map(({ product }) => product.id),
    ["prd_015"],
  );
  assert.equal(
    listProducts(catalog, { ...listing, language: "de", query: "Kopfhöer" })[0].product.id,
    "prd_015",
  );
});

import { deliveryWindow } from "../../../packages/markets/delivery-calendar.mjs";
import type { DeliveryCommand, ProfileId } from "../../../packages/markets/delivery-rates.mjs";
import { localDelivery } from "../src/lib/commercial/local-delivery";

function reviewStep(
  adapter: ReturnType<typeof createCommercialDemoAdapter>,
  action: DeliveryCommand["action"],
  version: number,
  profileId: ProfileId,
  country: DeliveryCommand["country"] = "NL",
  sellerId = "demo-b",
) {
  adapter.reviewDelivery!({
    role: action === "propose" || action === "withdraw" ? "seller" : "admin",
    command: { action, version, profileId, country, sellerId },
  });
}
test("a pending or declined rate cannot change either store, and a second decision needs a fresh proposal", () => {
  const { adapter: a, original } = bottleBasket();
  reviewStep(a, "propose", 0, "regional");
  const view = a.getSnapshot();
  assert.deepEqual(view.offers, original.offers);
  assert.equal(view.checkoutPolicy, undefined);
  const panel = localDelivery(view.offers, view.deliveryActions!);
  assert.equal(panel.rows.length, 8);
  assert.deepEqual(
    panel.rows.filter((r) => r.pending).map((r) => [r.sellerId, r.country, r.pending]),
    [["demo-b", "NL", "regional"]],
  );
  assert.throws(() => reviewStep(a, "approve", 1, "included"), /INVALID_DELIVERY/);
  assert.throws(
    () =>
      a.reviewDelivery!({
        role: "seller",
        command: {
          sellerId: "demo-b",
          country: "NL",
          version: 1,
          profileId: "regional",
          action: "approve",
        },
      }),
    /INVALID_DELIVERY/,
  );
  assert.equal(view, a.getSnapshot());
  reviewStep(a, "decline", 1, "regional");
  assert.throws(() => reviewStep(a, "approve", 1, "regional"), /REVIEW_CHANGED/);
  reviewStep(a, "propose", 2, "large");
  reviewStep(a, "withdraw", 3, "large");
  assert.deepEqual(a.getSnapshot().offers, original.offers);
  assert.equal(a.getSnapshot().checkoutPolicy, undefined);
});
test("approved terms only affect one store in one country, survive reload and preserve the original receipt", () => {
  const { adapter: a, store } = bottleBasket();
  reviewStep(a, "propose", 0, "light");
  reviewStep(a, "approve", 1, "light");
  const second = createCommercialDemoAdapter(undefined, ids());
  second.restore(store);
  const s = second.getSnapshot();
  assert.equal(s.checkoutPolicy, "separate");
  assert.deepEqual(
    sellerGroups(cartLines(s, "NL"), "NL").map((g) => g.totals.shippingCents),
    [295, 495],
  );
  assert.deepEqual(
    sellerGroups(cartLines(s, "BE"), "BE").map((g) => g.totals.shippingCents),
    [495, 495],
  );
  assert.throws(() => second.placeTestOrder(valid, "not-together"), /per verkoper/);
  const id = second.placeTestOrder(valid, "first", "demo-b");
  assert.deepEqual(second.getSnapshot().cart, [{ offerId: "demo-offer-25", quantity: 1 }]);
  const receipt = second.getSnapshot().orders[0];
  assert.equal(receipt.totalCents, 3290);
  assert.deepEqual(receipt.deliveryRate, { id: "light", revision: 2 });
  assert.deepEqual(orderSummary(receipt)?.estimate, {
    from: receipt.deliveryWindow!.from,
    to: receipt.deliveryWindow!.to,
  });
  reviewStep(second, "propose", 2, "included");
  reviewStep(second, "approve", 3, "included");
  second.setQuantity("demo-offer-6-medium", 1);
  assert.equal(second.placeTestOrder(valid, "first", "demo-b"), id);
  assert.equal(second.getSnapshot().cart.length, 2);
  second.placeTestOrder(valid, "second", "demo-b");
  reviewStep(second, "propose", 4, "base");
  reviewStep(second, "approve", 5, "base");
  const third = createCommercialDemoAdapter();
  third.restore(store);
  const current = third.getSnapshot();
  assert.equal(current.checkoutPolicy, "separate");
  assert.deepEqual(
    current.orders.map((o) => [o.totalCents, o.deliveryRate?.revision]),
    [
      [3290, 2],
      [2995, 4],
    ],
  );
  assert.deepEqual(current.orders[0], receipt);
  assert.deepEqual(current.offers.find((o) => o.id === "demo-offer-6-medium")?.rates?.NL, {
    id: "base",
    revision: 6,
  });
});
test("standard-only merchants reject express even when selected directly", () => {
  const { adapter: a } = bottleBasket();
  reviewStep(a, "propose", 0, "large");
  reviewStep(a, "approve", 1, "large");
  const current = a.getSnapshot();
  assert.throws(
    () => a.placeTestOrder({ ...valid, shippingMethod: "express" }, "x", "demo-b"),
    /DELIVERY_METHOD_UNAVAILABLE/,
  );
  assert.equal(a.getSnapshot(), current);
  a.placeTestOrder(valid, "ok", "demo-b");
  assert.equal(a.getSnapshot().orders[0].checkout?.shippingCents, 1295);
});
test("a cutoff while checkout is suspended requires a new display before a local order can proceed", () => {
  const now = "2026-12-14T15:00:00.001Z";
  const a = createCommercialDemoAdapter(() => now, ids());
  a.setQuantity("demo-offer-6-medium", 1);
  const current = a.getSnapshot();
  const before = deliveryWindow(Date.parse(now) - 2, "NL", "standaard");
  const after = deliveryWindow(Date.parse(now), "NL", "standaard");
  assert.notEqual(after.dispatch, before.dispatch);
  for (const displayed of [
    { estimate: before },
    { estimate: null },
    { estimate: after, rate: { id: "base" as const, revision: 4 } },
  ]) {
    assert.throws(() => a.placeTestOrder(valid, "edge", null, displayed), /bezorging is gewijzigd/);
    assert.equal(a.getSnapshot(), current);
  }
  a.placeTestOrder(valid, "edge", null, { estimate: after });
  assert.deepEqual(a.getSnapshot().orders[0].deliveryWindow, after);
});
test("shipping thresholds change a proposed switch and never carry consent across a tariff revision", () => {
  const { adapter: a } = bottleBasket();
  reviewStep(a, "propose", 0, "light");
  reviewStep(a, "approve", 1, "light");
  const choice = basketOption(a.getSnapshot(), "NL")!;
  assert.deepEqual([choice.before.total, choice.after.total], [5780, 5090]);
  reviewStep(a, "propose", 2, "regional");
  reviewStep(a, "approve", 3, "regional");
  const other = basketOption(a.getSnapshot(), "NL")!;
  assert.deepEqual([other.before.total, other.after.total], [6130, 5735]);
  reviewStep(a, "propose", 4, "light");
  reviewStep(a, "approve", 5, "light");
  const s = a.getSnapshot();
  assert.deepEqual(basketOption(s, "NL")?.after, choice.after);
  assert.throws(() => a.acceptBasketOption("NL", choice.key), /gewijzigd/);
  assert.equal(a.getSnapshot(), s);
});
test("the agreement binds rate, revision and complete delivery window even at a zero fee", () => {
  const { adapter: a } = bottleBasket();
  reviewStep(a, "propose", 0, "included");
  reviewStep(a, "approve", 1, "included");
  const lines = cartLines(a.getSnapshot(), "NL", "demo-b");
  assert.throws(() => priceAgreement(lines, "standaard", "NL", "combined"), /per verkoper/);
  const agreement = priceAgreement(lines, "standaard", "NL", "separate");
  const now = Date.parse("2026-12-14T14:00:00Z");
  const estimate = deliveryWindow(now, "NL", "standaard", agreement.deliveryRate);
  const q = {
    ...agreement,
    currency: "EUR",
    tax: "synthetic-native-zero-v1",
    id: "demo",
    expiresAt: now + 300000,
    deliveryWindow: estimate,
  };
  assert.equal(agreement.shippingCents, 0);
  assert.equal(matchesQuote(q, agreement), true);
  for (const change of [
    { deliveryRate: undefined },
    { deliveryRate: { id: "included" as const, revision: 4 } },
    { expiresAt: q.expiresAt + 1 },
    { deliveryWindow: undefined },
    { deliveryWindow: { ...estimate, from: estimate.dispatch } },
    { deliveryWindow: { ...estimate, dispatch: estimate.to } },
  ]) {
    assert.equal(matchesQuote({ ...q, ...change }, agreement), false);
  }
});
test("malformed history cannot reprice receipts and malformed estimates do not survive replay", () => {
  const { adapter: a, store } = bottleBasket();
  reviewStep(a, "propose", 0, "light");
  reviewStep(a, "approve", 1, "light");
  a.placeTestOrder(valid, "test", "demo-b");
  const data = JSON.parse(store.value!);
  data.deliveryActions[1].command.sellerId = "not-a-shop";
  const after = createCommercialDemoAdapter();
  after.restore(memoryTestStorage(JSON.stringify(data)));
  assert.ok(after.getSnapshot().offers.every((o) => !o.rates));
  assert.equal(after.getSnapshot().deliveryReset, true);
  assert.equal(after.getSnapshot().orders[0].checkout?.shippingCents, 295);
  data.orders[0].deliveryWindow.to = "2040-01-01";
  const invalid = createCommercialDemoAdapter();
  invalid.restore(memoryTestStorage(JSON.stringify(data)));
  assert.equal(invalid.getSnapshot().orders.length, 0);
  assert.equal(invalid.getSnapshot().cart.length, 1);
});

import {
  basketPlan,
  checkedBasket,
  basketRecommendations,
} from "../src/lib/commercial/basket-plan";
function combinationBasket() {
  const storage = memoryTestStorage(),
    adapter = createCommercialDemoAdapter(undefined, ids());
  adapter.restore(storage);
  adapter.setQuantity("demo-offer-headphones-b", 1);
  adapter.setQuantity("demo-offer-bottle-b", 1);
  // Leave BE unchanged. A reviewed rate elsewhere turns on per-shop checkout.
  reviewStep(adapter, "propose", 0, "large");
  reviewStep(adapter, "approve", 1, "large");
  return { storage, adapter };
}
function prioritiesBasket() {
  const snapshot = combinationBasket().adapter.getSnapshot();
  const offer = (
    id: string,
    sellerId: string,
    priceCents: number,
    profile: "light" | "regional" | "base" | "large",
  ) => ({
    ...snapshot.offers.find((o) => o.id === id)!,
    id: id + "-" + sellerId,
    sellerId,
    priceCents,
    sellerName: sellerId,
    countries: ["NL" as const, "FR" as const],
    rates: { NL: { id: profile, revision: 1 } },
  });
  const a = "demo-offer-25",
    b = "demo-offer-15";
  return {
    ...snapshot,
    offers: [
      offer(a, "original", 1500, "regional"),
      offer(b, "second", 8000, "base"),
      offer(a, "second", 3900, "base"),
      offer(a, "low", 100, "large"),
      offer(a, "fast", 1200, "base"),
    ],
    cart: [
      { offerId: a + "-original", quantity: 1 },
      { offerId: b + "-second", quantity: 1 },
    ],
  };
}
const monday = Date.parse("2026-11-16T08:30:00Z");
test("a buyer can choose among distinct totals, latest expected dates, and seller counts, with every shipping charge", () => {
  const snapshot = prioritiesBasket();
  const choices = basketRecommendations(snapshot, "NL", monday);
  assert.deepEqual(
    choices.map((i) => [
      i.goals,
      i.before.total,
      i.after.total,
      i.proposed.length,
      i.changes[0].target.sellerId,
    ]),
    [
      [["price"], 10145, 9395, 2, "low"],
      [["earlier"], 10145, 9695, 2, "fast"],
      [["together"], 10145, 11900, 1, "second"],
    ],
  );
  assert.deepEqual(
    basketRecommendations({ ...snapshot, offers: [...snapshot.offers].reverse() }, "NL", monday),
    choices,
  );
  for (const c of choices) {
    const cart = checkedBasket(snapshot, "NL", c.key, monday + 60000);
    assert.equal(cart.length, 2);
    assert.equal(cart[0].offerId, c.changes[0].target.id);
    assert.throws(() => checkedBasket(snapshot, "FR", c.key, monday), /gewijzigd/);
    assert.throws(
      () =>
        checkedBasket(
          { ...snapshot, cart: [{ ...snapshot.cart[0], previousCents: 1400 }, snapshot.cart[1]] },
          "NL",
          c.key,
          monday,
        ),
      /gewijzigd/,
    );
  }
  assert.equal(snapshot.cart[0].offerId, "demo-offer-25-original");
});
test("same-day changes to cutoff, shipping revision or stock invalidate a timed suggestion without rewriting any line", () => {
  const snapshot = prioritiesBasket();
  for (const plan of basketRecommendations(snapshot, "NL", monday)) {
    assert.throws(
      () => checkedBasket(snapshot, "NL", plan.key, Date.parse("2026-11-16T14:00:00Z")),
      /gewijzigd/,
    );
    for (const offers of [
      snapshot.offers.map((o) =>
        o.sellerId === plan.changes[0].target.sellerId ? { ...o, availabilityExample: 0 } : o,
      ),
      snapshot.offers.map((o) =>
        o.sellerId === plan.changes[0].target.sellerId
          ? { ...o, rates: { NL: { ...o.rates.NL, revision: 5 } } }
          : o,
      ),
    ])
      assert.throws(
        () => checkedBasket({ ...snapshot, offers }, "NL", plan.key, monday),
        /gewijzigd/,
      );
  }
  assert.equal(basketRecommendations(snapshot, "NL", null).length, 1);
  assert.ok(
    !basketRecommendations(snapshot, "FR", monday).some((i) => i.goals.includes("earlier")),
  );
  assert.deepEqual(basketRecommendations(snapshot, "DE", monday), []);
});
test("a cheaper and faster single-shop basket only needs one decision, tied to the same calendar", () => {
  const snapshot = prioritiesBasket();
  snapshot.offers[2].priceCents = 900;
  const choices = basketRecommendations(snapshot, "NL", monday);
  assert.equal(choices.length, 1);
  assert.deepEqual(choices[0].goals, ["price", "earlier", "together"]);
  assert.equal(choices[0].after.total, 8900);
  assert.throws(
    () => checkedBasket(snapshot, "NL", choices[0].key, Date.parse("2026-11-16T14:00:00Z")),
    /gewijzigd/,
  );
});
test("two same-SKU changes can save four euros when every single move costs more", () => {
  const { adapter: a, storage } = combinationBasket();
  const start = a.getSnapshot();
  assert.equal(basketOption(start, "BE"), null);
  const option = basketPlan(start, "BE")!;
  assert.equal(a.getSnapshot(), start);
  assert.equal(option.separate, true);
  assert.deepEqual(option.before, { items: 9390, shipping: 0, total: 9390 });
  assert.deepEqual(option.after, { items: 8990, shipping: 0, total: 8990 });
  assert.equal(option.changes.length, 2);
  assert.deepEqual(
    option.changes.map((c) => [c.source.id, c.target.id, c.quantity]),
    [
      ["demo-offer-headphones-b", "demo-offer-15", 1],
      ["demo-offer-bottle-b", "demo-offer-25", 1],
    ],
  );
  assert.deepEqual(
    option.original.map((o) => o.sellerId),
    ["demo-b"],
  );
  assert.deepEqual(
    option.proposed.map((o) => o.sellerId),
    ["demo-a"],
  );
  let writes = 0;
  a.subscribe(() => writes++);
  a.acceptBasketOption("BE", option.key);
  assert.equal(writes, 1);
  const changed = a.getSnapshot();
  assert.deepEqual(changed.cart, [
    { offerId: "demo-offer-15", quantity: 1 },
    { offerId: "demo-offer-25", quantity: 1 },
  ]);
  assert.equal(basketPlan(changed, "BE"), null);
  const reloaded = createCommercialDemoAdapter();
  reloaded.restore(storage);
  assert.deepEqual(reloaded.getSnapshot().cart, changed.cart);
  assert.throws(() => reloaded.undoBasketOption("BE", option.key), /gewijzigd/);
  assert.throws(() => a.undoBasketOption("DE", option.key), /gewijzigd/);
  a.undoBasketOption("BE", option.key);
  assert.equal(writes, 2);
  assert.deepEqual(a.getSnapshot().cart, start.cart);
  assert.throws(() => a.undoBasketOption("BE", option.key), /gewijzigd/);
  assert.equal(a.getSnapshot().orders.length, 0);
});
test("a combination binds destination, checkout policy, shelf terms and quantities before any switch", () => {
  const { adapter: a } = combinationBasket(),
    s = a.getSnapshot();
  const key = basketPlan(s, "BE")!.key;
  for (const snapshot of [
    { ...s, operator: "admin" as const },
    { ...s, connectionError: "offline" },
    { ...s, checkoutPolicy: "combined" as const },
    { ...s, cart: [{ ...s.cart[0], previousCents: 1000 }, s.cart[1]] },
    ...[
      { availabilityExample: 0 },
      { availabilityExample: 6 },
      { priceCents: 1 },
      { state: "review" as const },
      { variant: "other" },
      { packQuantity: 2 },
      { countries: ["NL" as const] },
      { sellerId: "other" },
      { rates: { BE: { id: "included" as const, revision: 2 } } },
    ].map((edit) => ({
      ...s,
      offers: s.offers.map((o) => (o.id === "demo-offer-15" ? { ...o, ...edit } : o)),
    })),
  ])
    assert.throws(() => checkedBasket(snapshot, "BE", key), /gewijzigd/);
  assert.throws(() => a.acceptBasketOption("DE", key), /gewijzigd/);
  a.setQuantity("demo-offer-bottle-b", 2);
  assert.throws(() => a.acceptBasketOption("BE", key), /gewijzigd/);
  assert.equal(a.getSnapshot().cart[1].quantity, 2);
});
test("merged targets respect stock and the ten pack ceiling on the sum, including items already at that store", () => {
  const { adapter: a } = combinationBasket();
  a.setQuantity("demo-offer-15", 9);
  const s = a.getSnapshot();
  const accepted = basketPlan(s, "BE")!;
  assert.equal(accepted.changes.length, 2);
  const cart = checkedBasket(s, "BE", accepted.key);
  assert.deepEqual(
    cart.find((l) => l.offerId === "demo-offer-15"),
    { offerId: "demo-offer-15", quantity: 10 },
  );
  for (const cap of [9, 40]) {
    const other = {
      ...s,
      cart: s.cart.map((l) =>
        l.offerId === "demo-offer-15" ? { ...l, quantity: cap === 9 ? 9 : 10 } : l,
      ),
      offers: s.offers.map((o) =>
        o.id === "demo-offer-15" ? { ...o, availabilityExample: cap } : o,
      ),
    };
    const plan = basketPlan(other, "BE");
    assert.ok(!plan?.changes.some((c) => c.target.id === "demo-offer-15"));
    assert.throws(() => checkedBasket(other, "BE", accepted.key), /gewijzigd/);
  }
});
test("a stale tab or later cart edit cannot revert another choice", () => {
  for (const otherTab of [true, false]) {
    const { adapter: a, storage } = combinationBasket();
    const plan = basketPlan(a.getSnapshot(), "BE")!;
    a.acceptBasketOption("BE", plan.key);
    const actor = otherTab ? createCommercialDemoAdapter() : a;
    if (otherTab) actor.restore(storage);
    actor.setQuantity("demo-offer-15", 3);
    assert.throws(() => a.undoBasketOption("BE", plan.key), /gewijzigd|ander tabblad/);
    const read = createCommercialDemoAdapter();
    read.restore(storage);
    assert.equal(read.getSnapshot().cart.find((l) => l.offerId === "demo-offer-15")?.quantity, 3);
  }
});
test("if all combinations cannot be examined within the limit, use a complete single-switch comparison", () => {
  const s = combinationBasket().adapter.getSnapshot();
  const base = s.offers.find((o) => o.id === "demo-offer-headphones-b")!;
  const offers = Array.from({ length: 14 }, (_, index) =>
    [0, 1].map((n) => ({
      ...base,
      skuId: "unique" + index,
      id: "o" + index + "-" + n,
      sellerId: "shop-" + n,
      priceCents: n === 0 ? 10000 : 9999 - index,
    })),
  ).flat();
  const snapshot = {
    ...s,
    offers,
    cart: offers
      .filter((o) => o.sellerId === "shop-0")
      .map((o) => ({ offerId: o.id, quantity: 1 })),
  };
  assert.equal(basketPlan(snapshot, "NL"), null, "a second oversize fee exceeds the savings");
  const option = basketPlan(snapshot, "BE")!;
  assert.equal(option.changes.length, 1);
  assert.equal(option.changes[0].target.id, "o13-1");
  const reverse = basketPlan({ ...snapshot, offers: [...offers].reverse() }, "BE")!;
  assert.equal(reverse.key, option.key);
});
test("a single switch also has an explicit local undo until the cart or offers change", () => {
  const { adapter: a, original } = bottleBasket();
  const option = basketPlan(original, "FR")!;
  assert.equal(option.changes.length, 1);
  a.acceptBasketOption("FR", option.key);
  a.undoBasketOption("FR", option.key);
  assert.deepEqual(a.getSnapshot().cart, original.cart);
  a.acceptBasketOption("FR", option.key);
  reviewStep(a, "propose", 0, "light", "FR");
  assert.throws(() => a.undoBasketOption("FR", option.key), /gewijzigd/);
});

const choices = (filter: string) => giftFilters(new URLSearchParams(filter));

test("gift amounts use exact euro cents and calendar dates have to exist", () => {
  for (const [input, n] of [
    ["9,95", 995],
    ["24.9", 2490],
    ["١٩٫٩٥", 1995],
    ["٠٫٠١", 1],
    [" 125 ", 12500],
    ["10.00", 1000],
    ["9999999,99", 999999999],
  ] as const) {
    assert.equal(giftBudget(input), n);
    assert.equal(giftBudget(budgetAmount(n)), n);
    assert.equal(giftBudget(budgetAmount(n, ",")), n);
  }
  for (const v of ["", "-5", "1.000", "9,921", "1e4", "0", "0,00", "80000000", "1 200", "5€"])
    assert.equal(giftBudget(v), null);
  for (const v of ["2026-02-29", "2026-13-01", "2026-00-15", "2026-02-10Z", "12/10/2026"])
    assert.equal(giftDate(v), null);
  assert.equal(giftDate("2028-02-29"), "2028-02-29");
  for (const s of ["until=2026-04-31", "budget=5&budget=10", "interest=brand", "budget=1.000"])
    assert.equal(choices(s).invalid, true);
});
test("gift filters survive a product detour and leave no limits on a normal search or checkout", () => {
  const initial =
    "/discover?country=BE&lang=fr&view=gifts&interest=home&budget=35.55&until=2027-01-15&page=2";
  const selected = buyerHref("/product/prd_012", initial, { offer: "first", sku: "mand" });
  assert.deepEqual(buyerLocation(selected).gift, {
    interest: "home",
    budgetCents: 3555,
    until: "2027-01-15",
    invalid: false,
  });
  assert.equal(buyerHref("/discover", selected), initial);
  assert.equal(buyerLocation(buyerHref("/discover", selected, { interest: "away" })).page, 1);
  assert.equal(
    buyerLocation(buyerHref("/discover", selected, { country: "DE" })).gift?.until,
    "2027-01-15",
  );
  assert.equal(buyerHref("/cart", selected), "/cart?country=BE&lang=fr");
  assert.equal(
    buyerHref("/discover", selected, { view: null, q: "box" }),
    "/discover?country=BE&lang=fr&q=box",
  );
});
test("a more expensive article can be the only gift under budget after delivery", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  const first = snapshot.offers.find((x) => x.productId === "prd_025")!;
  const offers = [
    {
      ...first,
      id: "item",
      priceCents: 1995,
      rates: { NL: { id: "large" as const, revision: 2 } },
    },
    {
      ...first,
      id: "total",
      sellerId: "b",
      priceCents: 2100,
      rates: { NL: { id: "included" as const, revision: 4 } },
    },
    { ...first, id: "sold", priceCents: 1490, availabilityExample: 0 },
    { ...first, id: "foreign", priceCents: 1599, countries: ["FR" as const] },
    { ...first, id: "draft", priceCents: 1495, state: "review" as const },
  ];
  const catalog = { products: snapshot.products, offers };
  const nl = (query: string) =>
    listProducts(catalog, {
      ...listing,
      country: "NL",
      delivered: giftEstimates(offers, "NL", choices(query), null),
    });
  assert.equal(listProducts(catalog, listing)[0].offer.id, "item");
  const [row] = nl("interest=away");
  assert.equal(row.offer.id, "total");
  assert.equal(row.sellers, 2);
  assert.equal(row.delivered!.totalCents, 2100);
  assert.equal(nl("budget=21")[0].sellers, 1);
  assert.equal(nl("budget=20.99").length, 0);
  assert.equal(nl("interest=music").length, 0);
  assert.equal(nl("interest=oops").length, 0);
  assert.equal(nl("until=2030-01-01").length, 0);
});
test("a gift must arrive by the deadline even on the last estimated day for the correct destination", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  const first = snapshot.offers.find((x) => x.productId === "prd_025")!;
  const offers = [{ ...first, countries: undefined, rates: undefined }];
  // Monday morning before Bastille Day. France skips Tuesday in the test calendar.
  const morning = Date.parse("2026-07-13T10:00:00Z");
  const until = choices("interest=away&until=2026-07-16");
  const choice = (country: "FR" | "NL", at: number) => giftEstimates(offers, country, until, at);
  assert.equal(choice("NL", morning).get(first.id)!.arrival!.to, "2026-07-16");
  assert.equal(choice("FR", morning).size, 0);
  assert.equal(choice("NL", Date.parse("2026-07-13T14:00:00Z")).size, 0);
  assert.equal(
    giftEstimates(offers, "FR", choices("until=2026-07-17"), morning).get(first.id)!.arrival!.to,
    "2026-07-17",
  );
});
test("each gift listing keeps the cheapest eligible delivered offer and respects the selected country, shop, sort and budget", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  assert.equal(giftIds.length, 16);
  for (const country of ["NL", "BE", "DE", "FR"] as const) {
    const at = Date.parse("2026-12-10T09:00:00Z");
    const delivered = giftEstimates(snapshot.offers, country, choices("budget=50"), at);
    const rows = listProducts(snapshot, { ...listing, delivered, country });
    assert.ok(rows.length > 3);
    for (const [i, row] of rows.entries()) {
      assert.ok(giftIds.includes(row.product.id));
      assert.ok(row.offers.every((o) => o.availabilityExample > 0));
      const total = row.delivered!.totalCents;
      assert.equal(total, row.offer.priceCents + (row.offer.priceCents < 5000 ? 495 : 0));
      assert.ok(total <= 5000 && (i === 0 || rows[i - 1].delivered!.totalCents <= total));
      const own = listProducts(snapshot, {
        ...listing,
        delivered,
        country,
        merchant: row.offer.sellerId,
      }).find((x) => x.product.id === row.product.id)!;
      assert.equal(own.offer.id, row.offer.id);
    }
    assert.equal(
      listProducts(snapshot, { ...listing, delivered, country, maxCents: 1000 }).length,
      0,
    );
    assert.equal(
      listProducts(snapshot, { ...listing, delivered, country, sort: "price-desc" })[0].delivered!
        .totalCents,
      rows.at(-1)!.delivered!.totalCents,
    );
  }
});

function seriesReceipt(): ServerOrder {
  const sellerId = "shop",
    offerId = "pot",
    skuId = "pack",
    createdAt = "2026-11-18T18:24:00.000Z";
  const notice = { offerId, sellerId, requestedAt: createdAt, units: 1 };
  const row = {
    source: "simulator",
    skuId,
    units: 1,
    itemsCents: 1498,
    shippingCents: 0,
    round: 1,
    amountCents: 1498,
  } as const;
  return {
    id: "BVT-TEST-1",
    createdAt,
    subtotalCents: 2995,
    shippingCents: 795,
    totalCents: 3790,
    shippingMethod: "express",
    country: "DE",
    checkoutPolicy: "separate",
    shippingPolicy: null,
    tax: "synthetic-native-zero-v1",
    currency: "EUR",
    payment: { status: "succeeded", mode: "provider:simulated", reference: "private-1" },
    productNotices: [],
    lines: [
      {
        sellerId,
        offerId,
        skuId,
        title: "Pot",
        sellerName: "Shop",
        productId: "prd_006",
        packQuantity: 2,
        unitPriceCents: 2995,
        quantity: 1,
      },
    ],
    portions: [
      {
        sellerId,
        company: "test-b",
        state: "refund_recorded",
        returnRound: 2,
        references: { credit: { reference: "private-2" } },
        priorReturns: [
          {
            return: {},
            credit: {},
            providerRefund: { reference: "private-3" },
            refund: {},
            notice,
          },
        ],
        returnNotice: notice,
        refund: { state: "confirmed", itemsCents: 1497, shippingCents: 495, amountCents: 1992 },
        settledReturns: [
          row,
          { ...row, round: 2, itemsCents: 1497, shippingCents: 495, amountCents: 1992 },
        ],
      },
    ],
  };
}
test("a receipt counts a repeated SKU once per round and leaves the express upgrade untouched", () => {
  const order = seriesReceipt();
  const result = orderSummary(order)!;
  assert.equal(result.refundedCents, 3490);
  assert.equal(result.afterRefundCents, 300);
  assert.equal(result.lines[0].returnRequested, 2);
  assert.deepEqual(
    result.refunds.map((r) => [r.round, r.amountCents, r.shippingCents]),
    [
      [1, 1498, 0],
      [2, 1992, 495],
    ],
  );
  assert.doesNotMatch(
    JSON.stringify(result),
    /private-|reference|company|provider|requestedAt|seenAt/i,
  );
  order.portions[0].settledReturns!.pop();
  order.portions[0].refund!.state = "checking";
  assert.equal(orderSummary(order)!.refundedCents, 1498);
});
test("a statement keeps accounting separate from provider confirmation and hides a contested total", () => {
  const order = seriesReceipt(),
    part = order.portions[0];
  part.settledReturns!.forEach((r) => (r.source = "accounting"));
  part.refund = undefined;
  order.payment.mode = "simulator-no-provider";
  assert.equal(
    orderSummary(order)!.refunds.every((r) => r.source === "accounting"),
    true,
  );
  part.returnReview = true;
  assert.equal(orderSummary(order), null);
  part.returnReview = false;
  part.settledReturns![0].amountCents = 9999;
  assert.equal(orderSummary(order), null);
});
test("a buyer receipt with contradictory refund components or a duplicate seller round is withheld", () => {
  const wrongBreakdown = seriesReceipt();
  wrongBreakdown.portions[0].settledReturns![0].shippingCents = 1;
  assert.equal(orderSummary(wrongBreakdown), null);

  const repeated = seriesReceipt();
  const first = repeated.portions[0].settledReturns![0];
  repeated.portions[0].settledReturns = [first, { ...first }];
  assert.equal(orderSummary(repeated), null);

  const signedButWrong = seriesReceipt();
  signedButWrong.portions[0].settledReturns![0].itemsCents += 1;
  signedButWrong.portions[0].settledReturns![0].shippingCents = -1;
  assert.equal(orderSummary(signedButWrong), null);

  const legacyMismatch = seriesReceipt();
  const legacy = legacyMismatch.portions[0];
  delete legacy.settledReturns;
  delete legacy.priorReturns;
  legacy.refund!.amountCents -= 1;
  assert.equal(orderSummary(legacyMismatch), null);
});
test("verified refunds respect the paid order total without treating a seller subtotal as that total", () => {
  const full = seriesReceipt();
  const first = full.portions[0].settledReturns![0];
  const oversized = { ...first, itemsCents: 3200, shippingCents: 700, amountCents: 3900 };
  full.portions[0].settledReturns = [oversized];
  assert.equal(verifiedReturns(full), null);
  assert.equal(orderSummary(full), null);

  const sellerPreview = { ...full, shippingCents: null, totalCents: full.subtotalCents };
  full.portions[0].settledReturns = [
    { ...first, itemsCents: 2995, shippingCents: 495, amountCents: 3490 },
  ];
  assert.equal(verifiedReturns(sellerPreview)?.[0].amountCents, 3490);
  assert.equal(orderSummary(sellerPreview), null);
});

test("multiple sellers may both have round one, even when their display names match", () => {
  const order = seriesReceipt();
  const first = order.portions[0];
  first.settledReturns = [first.settledReturns![0]];
  const secondId = "another-shop";
  order.lines.push({
    ...order.lines[0],
    sellerId: secondId,
    offerId: "another-offer",
    unitPriceCents: 500,
  });
  order.portions.push({
    ...first,
    sellerId: secondId,
    company: "another-company",
    settledReturns: [{ ...first.settledReturns[0], itemsCents: 500, amountCents: 500 }],
  });
  order.subtotalCents += 500;
  order.totalCents += 500;
  const receipt = orderSummary(order)!;
  assert.equal(receipt.refundedCents, 1998);
  assert.deepEqual(
    receipt.refunds.map(({ seller, round }) => [seller, round]),
    [
      ["Shop", 1],
      ["Shop", 1],
    ],
  );
});
test("a previously issued single simulator refund remains printable without a round history", () => {
  const order = seriesReceipt();
  const part = order.portions[0];
  delete part.settledReturns;
  delete part.returnRound;
  delete part.priorReturns;
  assert.equal(orderSummary(order)!.refundedCents, 1992);
  part.refund!.state = "ready";
  assert.equal(orderSummary(order)!.refundedCents, 0);
});

test("a lower item total can increase the bill, using the same current delivery terms on both sides", () => {
  const a = createCommercialDemoAdapter(undefined, ids());
  a.restore(memoryTestStorage());
  a.setQuantity("demo-offer-22", 1);
  a.setQuantity("demo-offer-26", 1);
  const source = a.getSnapshot();
  assert.equal(priceImpact(cartLines(source, "BE"), "BE", "separate"), null);
  const repriced = {
    ...source,
    offers: source.offers.map((o) => (o.id === "demo-offer-26" ? { ...o, priceCents: 3095 } : o)),
    cart: source.cart.map((l) =>
      l.offerId === "demo-offer-26" ? { ...l, previousCents: 3295 } : l,
    ),
  };
  const lines = cartLines(repriced, "BE");
  assert.deepEqual(priceImpact(lines, "BE", "separate"), {
    before: { items: 5090, shipping: 0, total: 5090 },
    after: { items: 4890, shipping: 495, total: 5385 },
    shippingOutweighsSaving: true,
  });
  assert.ok(lines.some((l) => l.issue));
  const over = lines.map((l) => ({ ...l, quantity: l.max + 1 }));
  assert.equal(priceImpact(over, "BE", "separate"), null);
  const unknown = cartLines(
    { ...repriced, offers: repriced.offers.filter((o) => o.id !== "demo-offer-22") },
    "BE",
  );
  assert.equal(priceImpact(unknown, "BE", "separate"), null);
  const alt = lines.map((l) => ({
    ...l,
    offer: { ...l.offer!, rates: { BE: { id: "included" as const, revision: 5 } } },
  }));
  assert.deepEqual(priceImpact(alt, "BE", "separate"), {
    before: { items: 5090, shipping: 0, total: 5090 },
    after: { items: 4890, shipping: 0, total: 4890 },
    shippingOutweighsSaving: false,
  });
  const split = lines.map((l, i) => ({ ...l, offer: { ...l.offer!, sellerId: "shop" + i } }));
  assert.deepEqual(priceImpact(split, "BE", "separate"), {
    before: { items: 5090, shipping: 990, total: 6080 },
    after: { items: 4890, shipping: 990, total: 5880 },
    shippingOutweighsSaving: false,
  });
  assert.equal(priceImpact(split, "BE", "combined")?.shippingOutweighsSaving, true);
});

test("a charge after cancellation cannot be exported as a product return or expose a provider identifier", () => {
  const sale = seriesReceipt();
  const order: ServerOrder = {
    ...sale,
    cancellationRequested: true,
    portions: [{ sellerId: "shop", company: "test-b", state: "cancelled", references: {} }],
    payment: {
      ...sale.payment,
      status: "cancelled",
      expiredCharge: { state: "review", amountCents: 3790 },
    },
  };
  const pending = orderSummary(order);
  assert.equal(pending?.refundedCents, 0);
  assert.deepEqual(pending?.expiredCharge, { state: "review", amountCents: 3790 });
  const paid = { state: "confirmed" as const, amountCents: 3790, reference: "private-4" };
  order.payment.expiredCharge = paid;
  const proof = orderSummary(order)!;
  assert.deepEqual(proof.expiredCharge, { state: "confirmed", amountCents: 3790 });
  assert.equal(proof.afterRefundCents, 0);
  assert.equal(proof.refundedCents, 3790);
  assert.deepEqual(proof.refunds, []);
  assert.equal(JSON.stringify(proof).includes("private-"), false);
  assert.equal(orderSummary({ ...order, cancellationRequested: false }), null);
  assert.equal(orderSummary({ ...order, portions: sale.portions }), null);
  order.payment.expiredCharge.amountCents = 3789;
  assert.equal(orderSummary(order), null);
});

test("a local annual example exports only the approved version and selected seller", async () => {
  const base = {
    schema: "borvat.example.goods-year.v1",
    purpose: "synthetic-threshold-training",
    submission: false,
    seller: "demo-a",
    year: 2025,
    timeZone: "Europe/Amsterdam",
    currency: "EUR",
    outlets: 2,
  };
  const total = (amountCents: number) => ({
    sales: 1,
    amountCents,
    quarters: [1, 2, 3, 4].map((quarter) => ({
      quarter,
      sales: quarter === 3 ? 1 : 0,
      amountCents: quarter === 3 ? amountCents : 0,
    })),
    countBelow30: true,
    amountAtMost2000: amountCents <= 200000,
    goodsThresholdMet: amountCents <= 200000,
    otherExclusion: "unchecked" as const,
  });
  const hash = (input: object) => createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const v1 = { ...base, edition: 1 as const, summary: total(200000) };
  const v2 = {
    ...base,
    edition: 2 as const,
    replaces: hash(v1),
    changed: [{ before: v1.summary.quarters[2], after: total(200001).quarters[2] }],
    summary: total(200001),
  };
  const original = { ...v1, digest: hash(v1) },
    correction = { ...v2, digest: hash(v2) };
  const record = { ...base, original, correction };
  assert.deepEqual(JSON.parse(await yearJson(record, 1, original)), original);
  assert.deepEqual(JSON.parse(await yearJson(record, 2, correction)), correction);
  for (const file of [
    original,
    { ...correction, customer: "unused" },
    { ...correction, replaces: "missing" },
    { ...correction, changed: [] },
    { ...correction, seller: "demo-b" },
    { ...correction, summary: original.summary },
  ]) {
    await assert.rejects(yearJson(record, 2, file), /INVALID_YEAR_EXAMPLE/);
  }
  for (const change of [
    { seller: "demo-b" },
    { correction: null },
    { original: { ...original, digest: "wrong" } },
    { correction: { ...correction, summary: { ...v2.summary, amountAtMost2000: true } } },
  ]) {
    await assert.rejects(yearJson({ ...record, ...change }, 2, correction), /INVALID_YEAR_EXAMPLE/);
  }
});

test("a comparison keeps the exact choice across searches, scope changes cannot silently substitute an offer", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  const picks = ["demo-offer-6-medium", "demo-offer-headphones-b", "demo-offer-pack-2"].map((id) =>
    pickOffer(snapshot.offers.find((o) => o.id === id)!),
  );
  const compare = (filter: Partial<ProductQuery> = {}) =>
    selectedProducts(snapshot, { ...listing, ...filter }, picks);
  assert.deepEqual(
    compare({ query: "Bluetooth", category: "Tuin" }).map((r) => r.offer.id),
    picks.map((p) => p.id),
  );
  assert.deepEqual(
    compare({ includeIds: new Set(["prd_015"]) }).map((r) => r.offer.sellerId),
    ["demo-b"],
  );
  assert.deepEqual(
    compare({ merchant: "demo-a" }).map((r) => r.offer.id),
    ["demo-offer-pack-2"],
  );
  assert.equal(
    compare({ maxCents: 7100 }).some((r) => r.product.id === "prd_015"),
    false,
  );
  const selected = picks[0];
  const one = compare()[0];
  assert.equal(one.offer.id, selected.id);
  for (const patch of [
    { skuId: "other" },
    { sellerId: "other" },
    { packQuantity: 9 },
    { countries: ["DE" as const] },
    { state: "review" as const },
  ]) {
    const offers = snapshot.offers.map((o) => (o.id === selected.id ? { ...o, ...patch } : o));
    const next = selectedProducts({ ...snapshot, offers }, listing, picks);
    assert.equal(next.length, 2);
    assert.equal(
      next.some((r) => r.product.id === selected.productId),
      false,
    );
  }
  assert.deepEqual(selectedProducts(snapshot, listing, [...picks, selected]), []);
  assert.equal(selectedProducts(snapshot, listing, [selected, selected]).length, 1);
});
test("only a purchasable pack earns a delivery estimate. Size-specific data and seller rates follow the offer", () => {
  const catalog = createCommercialDemoAdapter().getSnapshot();
  const offers = catalog.offers.filter((o) => o.productId === "prd_006");
  const at = Date.parse("2026-07-13T09:00:00Z");
  const row = (id: string) =>
    selectedProducts(catalog, listing, [pickOffer(offers.find((o) => o.id === id)!)])[0];
  const small = comparisonColumn(row("demo-offer-6-medium"), "NL", at, 0);
  assert.equal(small.specs.get("Diameter"), "30 cm");
  assert.equal(small.estimate?.totalCents, 3490);
  assert.equal(small.estimate?.arrival?.to, "2026-07-16");
  const large = comparisonColumn(row("demo-offer-6"), "NL", at, 0);
  assert.equal(large.specs.get("Diameter"), "45 cm");
  assert.equal(large.estimate?.totalCents, 5900);
  assert.equal(large.estimate?.shippingCents, 0);
  assert.equal(onePack(small.offer, "NL", null)?.arrival, null);
  assert.equal(onePack(small.offer, "FR", at)?.arrival?.to, "2026-07-17");
  const seller = { ...small.offer, rates: { NL: { id: "included" as const, revision: 3 } } };
  assert.equal(onePack(seller, "NL", at)?.totalCents, 2995);
  assert.equal(onePack(seller, "DE", at)?.totalCents, 3490);
  for (const patch of [
    { availabilityExample: 0 },
    { availabilityExample: 0.5 },
    { state: "review" as const },
    { countries: ["BE" as const] },
    { priceCents: -1 },
  ]) {
    assert.equal(onePack({ ...seller, ...patch }, "NL", at), null);
  }
});

test("narrow comparison switches among all three pairs and distinguishes free, unknown and paid", () => {
  const items = ["a", "b", "c"];
  assert.deepEqual(visibleColumns(items, true, 0), ["a", "b"]);
  assert.deepEqual(visibleColumns(items, true, 1), ["a", "c"]);
  assert.deepEqual(visibleColumns(items, true, 2), ["b", "c"]);
  assert.deepEqual(visibleColumns(items, false, 2), items);
  assert.deepEqual(visibleColumns([1, 2], true, 1), [1, 2]);
  assert.ok(sameValues([0, 0]));
  assert.equal(sameValues([0, null]), false);
  assert.equal(sameValues([0, 0, 495]), false);
});
test("a hard gift budget and an earlier cutoff keep invalid alternatives out of the comparison control", () => {
  const catalog = createCommercialDemoAdapter().getSnapshot();
  const item = catalog.offers.find((o) => o.id === "demo-offer-15")!;
  const at = Date.parse("2026-07-13T09:00:00Z");
  const scoped = (params: string) =>
    selectedProducts(
      catalog,
      { ...listing, delivered: giftEstimates(catalog.offers, "NL", choices(params), at) },
      [pickOffer(item)],
    );
  assert.deepEqual(
    scoped("budget=70")[0].offers.map((o) => o.id),
    [item.id],
  );
  assert.equal(scoped("budget=73")[0].offers.length, 2);
  assert.equal(scoped("budget=73&until=2026-07-15").length, 0);
});

test("one delivered-price setting resets pagination and follows the chosen offer back to discovery only", () => {
  const href = buyerHref(
    "/discover",
    "/discover?q=pot&category=Tuin&min=20&page=2&country=BE&lang=fr",
    { price: "delivered" },
  );
  const state = buyerLocation(href);
  assert.deepEqual(
    [state.page, state.withDelivery, state.minPrice, state.category, state.country, state.language],
    [1, true, 20, "Tuin", "BE", "fr"],
  );
  const product = buyerHref("/product/prd_006", href, {
    offer: "demo-offer-6-medium",
    sku: "sku-prd_006-medium",
  });
  assert.equal(buyerLocation(product).withDelivery, true);
  assert.equal(buyerHref("/discover", product), href);
  assert.equal(buyerLocation(buyerHref("/discover", href, { price: null })).withDelivery, false);
  for (const path of ["/cart", "/afrekenen", "/bestellingen", "/"])
    assert.equal(buyerHref(path, href).includes("price="), false);
  for (const view of ["studio", "lists", "gifts"])
    assert.equal(buyerHref("/discover", href, { view }).includes("price="), false);
  assert.equal(buyerLocation(buyerHref("/discover", href, { view: "saved" })).withDelivery, true);
  for (const extra of ["&price=delivered", "&price=other", "&view=gifts"])
    assert.equal(buyerLocation(href + extra).withDelivery, false);
  assert.equal(buyerLocation("/discover?price=unknown").withDelivery, false);
});

test("one-pack sort, first eligible offer, price filter and arithmetic use the same tariff and country", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  const bottle = snapshot.offers.find((o) => o.id === "demo-offer-25")!;
  const pot = snapshot.offers.find((o) => o.id === "demo-offer-6-medium")!;
  const a = {
    ...bottle,
    id: "shop-a",
    priceCents: 1995,
    rates: { BE: { id: "large" as const, revision: 4 } },
  };
  const b = {
    ...bottle,
    id: "shop-b",
    sellerId: "demo-b",
    priceCents: 2095,
    rates: { BE: { id: "included" as const, revision: 2 } },
  };
  const offers = [
    a,
    b,
    { ...pot, rates: b.rates },
    { ...a, id: "cheaper", priceCents: 1200, availabilityExample: 0 },
    { ...b, id: "other", priceCents: 50, countries: ["DE" as const] },
  ];
  const catalog = { products: snapshot.products, offers };
  const country = "BE";
  const delivered = packEstimates(offers, country, null);
  assert.equal(delivered.size, 3);
  assert.equal(delivered.get("shop-a")?.totalCents, 3290);
  assert.equal(delivered.get("shop-b")?.totalCents, 2095);
  assert.equal(listProducts(catalog, { ...listing, country })[0].offer.id, a.id);
  const sorted = (options: Partial<ProductQuery>) =>
    listProducts(catalog, { ...listing, country, delivered, ...options });
  assert.deepEqual(
    sorted({}).map((r) => r.offer.id),
    [b.id, pot.id],
  );
  assert.deepEqual(
    sorted({ sort: "price-desc" }).map((r) => r.offer.id),
    [pot.id, b.id],
  );
  assert.deepEqual(
    sorted({ maxCents: 2095 }).map((r) => r.offer.id),
    [b.id],
  );
  assert.equal(sorted({ maxCents: 2094 }).length, 0);
  assert.equal(sorted({ merchant: "demo-a", maxCents: 3200 }).length, 0);
  assert.equal(sorted({ merchant: "demo-a" })[0].delivered?.totalCents, 3290);
  assert.equal(sorted({ minCents: 3000 })[0].offer.id, a.id);
  assert.equal(
    sorted({ country: "FR", delivered: packEstimates(offers, "FR", null) })[0].offer.id,
    a.id,
  );
  assert.equal(
    sorted({ country: "DE", delivered: packEstimates(offers, "DE", null) })[0].offer.id,
    "other",
  );
});
test("equal delivered totals use the underlying price then the fixed offer key, regardless of import order", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  const chosen = snapshot.offers.find((o) => o.id === "demo-offer-25")!;
  const first = { ...chosen, id: "offer-a", priceCents: 2000 };
  const third = {
    ...first,
    id: "offer-0",
    priceCents: 2495,
    sellerId: "demo-c",
    rates: { BE: { id: "included" as const, revision: 1 } },
  };
  const second = { ...first, id: "offer-b", sellerId: "demo-b" };
  for (const offers of [
    [third, second, first],
    [first, second, third],
    [second, first, third],
  ]) {
    const [row] = listProducts(
      { products: snapshot.products, offers },
      { ...listing, country: "BE", delivered: packEstimates(offers, "BE", null) },
    );
    assert.equal(row.priceRange, false);
    assert.equal(row.delivered?.totalCents, 2495);
    assert.deepEqual(
      row.offers.map((o) => o.id),
      ["offer-a", "offer-b", "offer-0"],
    );
  }
});

test("a delivery price hint removes only the cap and leaves every other condition intact", () => {
  const snapshot = createCommercialDemoAdapter().getSnapshot();
  const delivered = packEstimates(snapshot.offers, "BE", null);
  const options: ProductQuery = Object.freeze({
    ...listing,
    country: "BE" as const,
    category: "Tuin",
    maxCents: 3000,
    delivered,
    sort: "price-desc" as const,
  });
  const hint = (overrides: Partial<ProductQuery> = {}) =>
    overLimit(snapshot, { ...options, ...overrides });
  assert.deepEqual(listProducts(snapshot, options), []);
  const found = overLimit(snapshot, options)!;
  assert.equal(found.offer.id, "demo-offer-6-medium");
  assert.equal(found.delivered.totalCents, 3490);
  assert.equal(found.difference, 490);
  assert.equal(
    hint({ merchant: found.offer.sellerId, minCents: 2500, query: "pot" })?.difference,
    490,
  );
  assert.equal(hint({ merchant: "missing" }), null);
  assert.equal(hint({ minCents: 3001 }), null);
  assert.equal(hint({ includeIds: new Set(["prd_009"]) }), null);
  assert.equal(hint({ includeIds: new Set(["prd_008"]) })?.product.id, "prd_008");
  assert.equal(hint({ maxCents: 3490 }), null);
  assert.equal(hint({ maxCents: 3489 })?.difference, 1);
  assert.equal(hint({ maxCents: null }), null);
  assert.equal(hint({ delivered: undefined }), null);
  assert.equal(hint({ query: "not-in-catalog" }), null);
  assert.deepEqual(listProducts(snapshot, options), []);
});

test("reading a recall keeps all affected offers out of a stale shop while preserving the cart for explicit removal", () => {
  const adapter = createCommercialDemoAdapter();
  adapter.setQuantity("demo-offer-25", 1);
  adapter.setQuantity("demo-offer-6-medium", 1);
  const local = adapter.getSnapshot();
  const connected = { ...local, mode: "connected-test" as const };
  const products = ["prd_025"];
  const summary = {
    products,
    unread: 1,
    nextOrderId: "BVT-TEST-10000000-0000-0000-0000-000000000001",
  };
  const isRecalled = (o: { productId: string }) => products.includes(o.productId);
  assert.ok(connected.offers.filter(isRecalled).length >= 2);
  const unread = updateRecalls(connected, recallSummary.parse(summary));
  assert.equal(unread.cart, local.cart);
  assert.equal(
    unread.products.some((p) => products.includes(p.id)),
    false,
  );
  assert.equal(unread.offers.some(isRecalled), false);
  assert.equal(recallCatalog(unread).offers.some(isRecalled), false);
  assert.equal(updateRecalls(unread, summary), unread);
  const read = updateRecalls(unread, { ...summary, unread: 0, nextOrderId: null });
  assert.equal(read.offers.some(isRecalled), false);
  const lines = cartLines(read, "BE");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].issue);
  assert.equal(lines[0].max, 0);
  assert.equal(lines[1].issue, "");
  assert.equal(lines[1].unitPriceCents, 2995);
  assert.equal(suppressRecalled(local, products), local);
  const staff = { ...connected, operator: "seller" as const };
  assert.equal(updateRecalls(staff, summary), staff);
  const failed = updateRecalls({ ...unread, recallUnavailable: true }, summary);
  assert.deepEqual(failed, unread);
});
test("notice links accept just a consistent unread count and a verified test order shape", () => {
  const empty = { unread: 0, products: [], nextOrderId: null };
  assert.ok(recallSummary.safeParse(empty).success);
  const one = {
    unread: 1,
    products: ["prd_001"],
    nextOrderId: "BVT-TEST-12345678-1234-1234-1234-123456789012",
  };
  assert.ok(recallSummary.safeParse(one).success);
  for (const extra of [
    { products: [] },
    { products: [""] },
    { nextOrderId: null },
    { nextOrderId: "unknown" },
    { unread: 0 },
    { unread: 0.1 },
    { unread: -1 },
    { message: "extra field" },
  ])
    assert.equal(recallSummary.safeParse({ ...one, ...extra }).success, false);
});

test("The questions link preserves the destination and language but never carries a product or a private thread", () => {
  const product = "/product/prd_001?country=BE&lang=fr&offer=demo-offer-1&sku=sku-prd_001";
  const url = buyerHref("/requests", product, { view: "questions" });
  assert.equal(url, "/requests?country=BE&lang=fr&view=questions");
  assert.equal(buyerLocation(url).questions, true);
  assert.equal(buyerLocation(url).locale, "fr-BE");
  assert.equal(buyerLocation("/discover?view=questions").questions, false);
  for (const to of ["/discover", "/cart", "/product/prd_001", "/workbench"]) {
    assert.equal(buyerHref(to, url), to + "?country=BE&lang=fr");
  }
});

test("receipt rejects a duplicate shop, an unpaid SKU and cross-subsidised refunds", () => {
  const cases: ((order: ServerOrder) => void)[] = [
    (o) => o.portions.push({ ...o.portions[0], settledReturns: [] }),
    (o) => {
      o.portions[0].sellerId = "another-shop";
    },
    (o) => {
      o.portions[0].settledReturns![0].skuId = "not-ordered";
    },
    (o) => {
      o.portions[0].settledReturns![0].units = 3;
    },
    (o) => {
      o.portions[0].settledReturns![0].itemsCents += 1;
      o.portions[0].settledReturns![0].amountCents += 1;
    },
    (o) => {
      o.totalCents += 1;
    },
    (o) => {
      o.lines[0].unitPriceCents -= 1;
    },
    (o) => {
      o.portions[0].settledReturns![1].shippingCents = 796;
      o.portions[0].settledReturns![1].itemsCents = 1196;
    },
    (o) => {
      o.portions[0].settledReturns![1].source = "unknown" as never;
    },
  ];
  for (const [i, change] of cases.entries()) {
    const order = seriesReceipt();
    change(order);
    assert.equal(verifiedReturns(order), null, "inconsistent receipt " + i);
    assert.equal(orderSummary(order), null);
  }
  const split = seriesReceipt();
  split.lines.push({ ...split.lines[0], sellerId: "shop2", offerId: "pot2" });
  split.portions.push({
    ...split.portions[0],
    sellerId: "shop2",
    company: "other",
    settledReturns: [],
  });
  split.subtotalCents += 2995;
  split.totalCents += 2995;
  assert.ok(orderSummary(split));
  split.portions[0].settledReturns![1].itemsCents += 1;
  split.portions[0].settledReturns![1].amountCents += 1;
  assert.equal(orderSummary(split), null);
});
