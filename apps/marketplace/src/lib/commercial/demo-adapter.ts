import {
  deliveryWindow,
  validWindow,
  type DeliveryWindow,
} from "../../../../../packages/markets/delivery-calendar.mjs";
import {
  isRate,
  sameRate,
  type RateMap,
  type DeliveryRate,
} from "../../../../../packages/markets/delivery-rates.mjs";
import { localDelivery, readDeliveryActions, type LocalDeliveryAction } from "./local-delivery";
import type {
  Participant,
  SupportCase,
  CaseInput,
} from "../../../../../packages/markets/support.mjs";
import { postLocalCase, readCases } from "./local-support";
import { decideFeedback, localFeedback, readFeedback } from "./local-feedback";
import type {
  Review,
  ReviewStatus,
  Decision,
  ReviewInput,
  PublicFeedback,
} from "../../../../../packages/markets/reviews.mjs";
import type { CheckoutPolicy } from "../../../../../packages/markets/delivery.mjs";
import type { PriceAgreement, ServerQuote } from "./basket";
import type { ProductSheet } from "../../../../../packages/markets/demo-product.mjs";
import { COUNTRIES, type BuyerCountry } from "../../../../../packages/markets/index.mjs";
import { z } from "zod";
import {
  noticeSchema,
  validServiceState,
  cancelBeforePreparation,
  requestReturn,
  acknowledgeNotice,
  type ReturnNotice,
} from "./after-sales";
import { changeOffer, replayOffers, type OfferChange } from "./offer-history";
import type { ListItem } from "./shopping-lists";
import { basketCommands } from "./basket-plan";
import { cartSelection, remainingCart } from "./basket";
import { assortment } from "./assortment";
import { demoProducts } from "../../demo/products";
export { normalizeSearch, selectDemoProducts, type ProductSort } from "./product-listing";
import { normalizeCheckout, validateCheckout, type CheckoutInput } from "./checkout-validation";
import {
  MAX_LINE_QUANTITY,
  PAYMENT_METHODS,
  lineTotalCents,
  maxOrderable,
  orderTotals,
  type TestPaymentMethod,
} from "./shop-pricing";
import type { ShopStorage } from "./test-storage";

export type DemoProduct = { id: string; title: string; category: string; image: null };
export type DemoOffer = {
  id: string;
  productId: string;
  sellerId: string;
  sellerName: string;
  countries?: BuyerCountry[];
  rates?: RateMap;
  priceCents: number;
  skuId: string;
  variant: string;
  packQuantity: number;
  availabilityExample: number;
  delivery: string;
  state: "published" | "draft" | "review";
};
export type DemoCartLine = { offerId: string; quantity: number; previousCents?: number };
export type TestCheckoutDetails = Omit<CheckoutInput, "acceptTest"> & {
  subtotalCents: number;
  shippingCents: number;
  vatIncludedCents: number;
};
export type DemoOrder = {
  id: string;
  status: "aanvraag" | "voorbereid";
  lines: (DemoCartLine & {
    title: string;
    sellerId: string;
    sellerName: string;
    unitPriceCents: number;
    skuId: string;
    variant: string;
    packQuantity: number;
  })[];
  totalCents: number;
  createdAt: string;
  payment: "disabled" | TestPaymentMethod;
  preparedSellerIds: string[];
  cancelledAt?: string;
  returnNotices?: ReturnNotice[];
  /** Present only on TEST- checkout orders: no payment, shipment or stock movement occurred. */
  checkout?: TestCheckoutDetails;
  deliveryWindow?: DeliveryWindow;
  deliveryRate?: DeliveryRate;
  idempotencyKey?: string;
  sellerScope?: string;
};
export type DemoSnapshot = {
  recallSummary?: import("./recall-inbox").RecallSummary;
  recallUnavailable?: boolean;
  mode: "synthetic-memory-only" | "connected-test";
  products: DemoProduct[];
  checkoutPolicy?: CheckoutPolicy;
  collections?: boolean;
  operator?: "admin" | "seller";
  productSheets?: Record<string, ProductSheet>;
  offers: DemoOffer[];
  cart: DemoCartLine[];
  orders: DemoOrder[];
  history?: OfferChange[];
  deliveryActions?: LocalDeliveryAction[];
  deliveryReset?: boolean;
  feedback?: Review[];
  cases?: SupportCase[];
  publicFeedback?: PublicFeedback;
  /** False until browser test storage has been read (always false during SSR). */
  restored?: boolean;
  /** The connected session exists even while the shop catalogue is loading. */
  serverSessionReady?: boolean;
  storageStatus?: "memory" | "saved" | "unavailable";
  connectionError?: string;
  recoveredOrder?: string;
};
export type DemoQuote = {
  lines: (DemoCartLine & { offer: DemoOffer; product: DemoProduct; lineTotalCents: number })[];
  totalCents: number;
  shipping: "not-calculated";
  paymentEnabled: false;
};
export interface CommercialDemoAdapter {
  getSnapshot(): DemoSnapshot;
  /** Stable empty boot state used for SSR and client hydration, never persisted browser state. */
  getServerSnapshot(): DemoSnapshot;
  subscribe(listener: () => void): () => void;
  quote(sellerId?: string | null): DemoQuote;
  setQuantity(offerId: string, quantity: number): void;
  addShoppingList(country: BuyerCountry, entries: ListItem[], key: string): void;
  acceptBasketOption(country: BuyerCountry, key: string): void;
  undoBasketOption(country: BuyerCountry, key: string): void;
  submitDemoRequest(): string;
  placeTestOrder(
    input: CheckoutInput,
    idempotencyKey: string,
    sellerId?: string | null,
    displayed?: { rate?: DeliveryRate; estimate: DeliveryWindow | null },
  ): string;
  previewQuote?(agreement: PriceAgreement): Promise<ServerQuote>;
  placeServerOrder?(
    input: CheckoutInput,
    idempotencyKey: string,
    sellerId: string | null,
    acceptedQuote?: ServerQuote,
  ): Promise<string>;
  refresh?(): Promise<void>;
  refreshRecalls?(withdrawn?: readonly string[]): Promise<void>;
  restore(storage: ShopStorage | null): void;
  reviewDelivery?(action: LocalDeliveryAction): void;
  setOfferPrice(offerId: string, cents: number): void;
  requestReview(offerId: string): void;
  moderate(offerId: string, decision: "publish" | "draft"): void;
  prepareOrder(orderId: string, sellerId: string): void;
  cancelTestOrder(orderId: string): void;
  updateCase?(orderId: string, offerId: string, role: Participant, input: CaseInput): void;
  writeFeedback?(orderId: string, offerId: string, input: ReviewInput): void;
  moderateFeedback?(id: string, status: ReviewStatus, decision: Decision): void;
  requestTestReturn(orderId: string, offerId: string, units: number): void;
  seeTestReturn(orderId: string, sellerId: string): void;
  reset(): void;
}

const V6_CATEGORY: Record<string, string> = {
  ...Object.fromEntries(assortment.map(({ id, category }) => [id, category])),
  prd_001: "Wonen",
  prd_002: "Wonen",
  prd_003: "Wonen",
  prd_004: "Verlichting",
  prd_005: "Textiel",
  prd_006: "Tuin",
  prd_007: "Tuin",
  prd_008: "Tuin",
  prd_009: "Tuin",
  prd_010: "Verlichting",
  prd_011: "Koken",
  prd_012: "Opbergen",
  prd_013: "Textiel",
  prd_014: "Koken",
};

/** Extra demo articles so the catalogue can carry six categories. Isolated fixtures only. */
const V6_EXTRA = [
  {
    id: "prd_010",
    title: "Keramische tafellamp — zand",
    priceCents: 8900,
    stockAvailable: 14,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_011",
    title: "Keramisch servies 12-delige set",
    priceCents: 7900,
    stockAvailable: 9,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_012",
    title: "Rieten opbergmand met handvatten",
    priceCents: 3500,
    stockAvailable: 22,
    deliveryPromise: "Voorbeeld: 1-3 werkdagen",
  },
  {
    id: "prd_013",
    title: "Katoenen plaid — warm oatmeal",
    priceCents: 4900,
    stockAvailable: 17,
    deliveryPromise: "Voorbeeld: 2-4 werkdagen",
  },
  {
    id: "prd_014",
    title: "Gietijzeren braadpan 28 cm",
    priceCents: 6900,
    stockAvailable: 6,
    deliveryPromise: "Voorbeeld: 3-5 werkdagen",
  },
];

const neutralTitles: Record<string, string> = {
  prd_002: "Linnen bankstel 3-zits",
  prd_006: "Keramische plantenpot — off-white",
};

function initialSnapshot(): DemoSnapshot {
  // Reuse original, explicitly labelled Lovable demo fixtures. No real customer data.
  const selected = [...demoProducts.slice(0, 9), ...V6_EXTRA, ...assortment];
  const products = selected.map((p, i) => ({
    id: p.id,
    // Variant-neutral titles where the test shop offers several colours/sizes.
    title: neutralTitles[p.id] ?? p.title,
    category: V6_CATEGORY[p.id] ?? (i < 6 ? "Wonen" : "Tuin"),
    image: null,
  }));
  const offers: DemoOffer[] = selected.map((p, i) => ({
    id: `demo-offer-${i + 1}`,
    productId: p.id,
    sellerId: i % 2 === 0 ? "demo-a" : "demo-b",
    sellerName: i % 2 === 0 ? "Voorbeeldwinkel A" : "Voorbeeldwinkel B",
    priceCents: p.priceCents,
    skuId: `sku-${p.id}`,
    variant:
      p.id === "prd_002" ? "Antraciet" : p.id === "prd_006" ? "XL (45 cm)" : "Voorbeeldvariant",
    packQuantity: 1,
    availabilityExample: p.stockAvailable,
    delivery: p.deliveryPromise,
    state: i === 2 ? "review" : "published",
  }));
  offers.push({
    ...offers[0],
    id: "demo-offer-alternative",
    sellerId: "demo-b",
    sellerName: "Voorbeeldwinkel B",
    priceCents: offers[0].priceCents + 1000,
    delivery: "Voorbeeld: 5–7 werkdagen",
  });
  offers.push({
    ...offers[14],
    id: "demo-offer-headphones-b",
    sellerId: "demo-b",
    sellerName: "Voorbeeldwinkel B",
    priceCents: 7295,
    availabilityExample: 4,
  });
  // A second offer for the same bottle. Combining it with a pot can reduce the
  // final amount for a customer even when this particular item costs more.
  offers.push({
    ...offers[24],
    id: "demo-offer-bottle-b",
    sellerId: "demo-b",
    sellerName: "Voorbeeldwinkel B",
    priceCents: 2095,
    availabilityExample: 12,
  });
  // Clearly synthetic pack fixture: one two-item pack for exercising SKU selection.
  offers.push({
    ...offers[0],
    id: "demo-offer-pack-2",
    skuId: `sku-pack-2-${selected[0].id}`,
    variant: "Voorbeeldvariant",
    packQuantity: 2,
    priceCents: offers[0].priceCents * 2,
    availabilityExample: Math.floor(offers[0].availabilityExample / 2),
    delivery: "Voorbeeld: verpakking van 2",
  });
  // Synthetic colour variant fixture for exercising variant selection.
  offers.push({
    ...offers[1],
    id: "demo-offer-2-zandbeige",
    skuId: `sku-${selected[1].id}-zandbeige`,
    variant: "Zandbeige",
    priceCents: offers[1].priceCents + 5000,
    availabilityExample: 3,
  });
  // Synthetic low-priced size variant so paid standard shipping (< € 50) is reachable.
  offers.push({
    ...offers[5],
    id: "demo-offer-6-medium",
    skuId: `sku-${selected[5].id}-medium`,
    variant: "Medium (30 cm)",
    priceCents: 2995,
    availabilityExample: 20,
  });
  return { mode: "synthetic-memory-only", products, offers, cart: [], orders: [], restored: false };
}

function money(cents: number) {
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 100_000_000)
    throw new Error("Gebruik een geldige prijs van € 0,01 tot € 1.000.000,00.");
}
export function parseDemoPrice(value: string): number {
  if (!/^\d{1,7}([.,]\d{1,2})?$/.test(value))
    throw new Error("Voer een prijs met maximaal twee decimalen in.");
  const [euros, decimals = ""] = value.replace(",", ".").split(".");
  const cents = Number(euros) * 100 + Number(decimals.padEnd(2, "0"));
  money(cents);
  return cents;
}

function randomTestId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return "TEST-" + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

type Persisted = {
  feedback?: Review[];
  cases?: SupportCase[];
  version: 1;
  cart: DemoCartLine[];
  orders: DemoOrder[];
  history?: OfferChange[];
  deliveryActions?: LocalDeliveryAction[];
};
const SIZE_LIMIT = 2_000_000;
const textValue = z.string().trim().min(1).max(200);
const centsValue = z.number().int().min(0).max(100_000_000_000);
const cartLineSchema = z.object({
  offerId: textValue,
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
});
const savedLineSchema = cartLineSchema.extend({
  previousCents: z.number().int().min(1).max(100_000_000).optional(),
});
const lineSchema = cartLineSchema.extend({
  title: textValue,
  sellerId: textValue,
  sellerName: textValue,
  unitPriceCents: centsValue,
  skuId: textValue,
  variant: textValue,
  packQuantity: z.number().int().min(1).max(10000),
});
const checkoutSchema = z.object({
  firstName: textValue,
  lastName: textValue,
  email: textValue,
  phone: textValue,
  street: textValue,
  houseNumber: textValue,
  addition: z.string().max(6),
  postalCode: textValue,
  city: textValue,
  country: z.enum(COUNTRIES),
  shippingMethod: z.enum(["standaard", "express"]),
  paymentMethod: z.enum(PAYMENT_METHODS),
  subtotalCents: centsValue,
  shippingCents: centsValue,
  vatIncludedCents: centsValue,
});
const orderSchema = z
  .object({
    id: z.string().regex(/^(TEST|DEMO)-[A-Z0-9]+$/),
    status: z.enum(["aanvraag", "voorbereid"]),
    lines: z.array(lineSchema).min(1).max(100),
    totalCents: centsValue,
    createdAt: z.iso.datetime(),
    payment: z.enum(["disabled", ...PAYMENT_METHODS]),
    preparedSellerIds: z.array(textValue).max(100),
    cancelledAt: z.iso.datetime().optional(),
    returnNotices: z.array(noticeSchema).max(100).optional(),
    checkout: checkoutSchema.optional(),
    deliveryWindow: z
      .strictObject({
        calendar: z.literal("destination-test-v1"),
        quotedAt: z.number().int().nonnegative(),
        dispatch: z.string(),
        from: z.string(),
        to: z.string(),
      })
      .optional(),
    deliveryRate: z.custom<DeliveryRate>(isRate).optional(),
    idempotencyKey: textValue.optional(),
    sellerScope: textValue.optional(),
  })
  .superRefine((order, ctx) => {
    const fail = () => ctx.addIssue({ code: "custom", message: "Invalid persisted order" });
    const unique = (values: string[]) => new Set(values).size === values.length;
    if (!unique(order.lines.map((l) => l.offerId)) || !unique(order.preparedSellerIds)) fail();
    if (order.preparedSellerIds.some((id) => !order.lines.some((l) => l.sellerId === id))) fail();
    if (!validServiceState(order)) fail();
    const prepared = order.lines.every((l) => order.preparedSellerIds.includes(l.sellerId));
    if ((order.status === "voorbereid") !== prepared) fail();
    if (!order.checkout && (order.deliveryRate || order.deliveryWindow)) fail();
    if (order.checkout) {
      if (order.sellerScope && order.lines.some((line) => line.sellerId !== order.sellerScope))
        fail();
      const c = order.checkout;
      if (
        !order.id.startsWith("TEST-") ||
        !order.idempotencyKey ||
        order.payment !== c.paymentMethod
      )
        fail();
      // Before local methods were introduced the Belgian demo offered iDEAL.
      // Keep that receipt readable without allowing new BE orders with this method.
      const legacy = c.country === "BE" && c.paymentMethod === "test-ideal";
      if (
        Object.keys(
          validateCheckout({
            ...c,
            paymentMethod: legacy ? "test-card" : c.paymentMethod,
            acceptTest: true,
          }),
        ).length
      )
        fail();
      let totals;
      try {
        if (
          order.deliveryRate &&
          (!order.deliveryWindow || new Set(order.lines.map((l) => l.sellerId)).size !== 1)
        )
          fail();
        if (
          order.deliveryWindow &&
          (order.deliveryWindow.quotedAt !== Date.parse(order.createdAt) ||
            !validWindow(order.deliveryWindow, c.country, c.shippingMethod, order.deliveryRate))
        )
          fail();
        totals = orderTotals(order.lines, c.shippingMethod, c.country, order.deliveryRate);
      } catch {
        fail();
        return;
      }
      if (
        totals.totalCents !== order.totalCents ||
        totals.subtotalCents !== c.subtotalCents ||
        totals.shippingCents !== c.shippingCents ||
        totals.vatIncludedCents !== c.vatIncludedCents
      )
        fail();
    } else if (
      !order.id.startsWith("DEMO-") ||
      order.payment !== "disabled" ||
      order.lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0) !== order.totalCents
    )
      fail();
  });
function readPersisted(
  raw: string | null,
  offers: DemoOffer[],
):
  | (Persisted & { offers: DemoOffer[]; checkoutPolicy?: CheckoutPolicy; deliveryReset?: boolean })
  | null {
  if (!raw || raw.length > SIZE_LIMIT) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || data.version !== 1) return null;
    const seenOffers = new Set<string>();
    const cart = (Array.isArray(data.cart) ? data.cart : []).flatMap((item: unknown) => {
      const parsed = savedLineSchema.safeParse(item);
      if (!parsed.success) return [];
      const line = parsed.data;
      const offer = offers.find((o) => o.id === line.offerId);
      if (!offer || line.quantity > offer.availabilityExample || seenOffers.has(line.offerId))
        return [];
      seenOffers.add(line.offerId);
      return [line];
    });
    const seenIds = new Set<string>(),
      seenKeys = new Set<string>();
    const orders = (Array.isArray(data.orders) ? data.orders : []).flatMap((item: unknown) => {
      const parsed = orderSchema.safeParse(item);
      if (!parsed.success) return [];
      const order = parsed.data;
      if (seenIds.has(order.id) || (order.idempotencyKey && seenKeys.has(order.idempotencyKey)))
        return [];
      seenIds.add(order.id);
      if (order.idempotencyKey) seenKeys.add(order.idempotencyKey);
      return [order];
    });
    const replay = replayOffers(offers, data.history);
    return {
      version: 1,
      cart,
      orders,
      feedback: readFeedback(data.feedback, orders, offers),
      cases: readCases(data.cases, orders),
      ...replay,
      ...readDeliveryActions(data.deliveryActions, replay.offers),
    };
  } catch {
    return null;
  }
}

export function createCommercialDemoAdapter(
  now: () => string = () => new Date().toISOString(),
  newTestId: () => string = randomTestId,
): CommercialDemoAdapter {
  const serverSnapshot = initialSnapshot();
  let snapshot = serverSnapshot;
  let sequence = 0;
  let storage: ShopStorage | null = null;
  let lastRead: string | null = null;
  const listeners = new Set<() => void>();
  const commit = (next: DemoSnapshot) => {
    try {
      if (storage) {
        if (storage.read() !== lastRead) throw new Error("STALE_TAB");
        const raw = JSON.stringify({
          version: 1,
          cart: next.cart,
          orders: next.orders,
          history: next.history,
          deliveryActions: next.deliveryActions,
          feedback: next.feedback,
          cases: next.cases,
        } satisfies Persisted);
        if (raw.length > SIZE_LIMIT) throw new Error("SIZE_LIMIT");
        storage.write(raw);
        lastRead = raw;
      }
    } catch (reason) {
      if (reason instanceof Error && reason.message === "STALE_TAB")
        throw new Error("Deze winkel is in een ander tabblad gewijzigd. Vernieuw de pagina.");
      snapshot = { ...snapshot, storageStatus: "unavailable" };
      listeners.forEach((listener) => listener());
      throw new Error(
        "Opslaan is mislukt. Er is geen testbestelling bevestigd. Maak browseropslag vrij en probeer opnieuw.",
      );
    }
    snapshot = { ...next, storageStatus: storage ? "saved" : (snapshot.storageStatus ?? "memory") };
    listeners.forEach((listener) => listener());
  };
  function updateService(id: string, next: (order: DemoOrder, at: string) => DemoOrder) {
    const order = snapshot.orders.find((item) => item.id === id);
    if (!order || snapshot.storageStatus === "unavailable")
      throw Error("Controleer de status van deze bestelling.");
    const updated = next(order, now());
    if (updated === order) return;
    if (!validServiceState(updated)) throw Error("Controleer de status van deze bestelling.");
    commit({
      ...snapshot,
      orders: snapshot.orders.map((item) => (item === order ? updated : item)),
    });
  }
  const findOffer = (id: string) => {
    const offer = snapshot.offers.find((item) => item.id === id);
    if (!offer) throw new Error("Dit voorbeeldaanbod bestaat niet.");
    return offer;
  };
  function updateOffer(id: string, kind: OfferChange["kind"], cents?: number) {
    const original = findOffer(id);
    const { change, updated } = changeOffer(original, kind, now(), cents);
    const cart = snapshot.cart.map((line) => {
      if (line.offerId !== id || updated.priceCents === original.priceCents) return line;
      const previousCents = line.previousCents ?? original.priceCents;
      return updated.priceCents === previousCents
        ? { offerId: id, quantity: line.quantity }
        : { ...line, previousCents };
    });
    commit({
      ...snapshot,
      cart,
      offers: snapshot.offers.map((offer) => (offer.id === id ? updated : offer)),
      history: [...(snapshot.history ?? []), change],
    });
  }
  function quote(sellerId: string | null = null): DemoQuote {
    const lines = cartSelection(snapshot, sellerId).map((line) => {
      const offer = findOffer(line.offerId);
      const product = snapshot.products.find((p) => p.id === offer.productId);
      if (!product || offer.state !== "published")
        throw new Error("Een aanbod is niet meer zichtbaar. Verwijder het uit je mandje.");
      if (line.previousCents != null && line.previousCents !== offer.priceCents)
        throw new Error("De prijs is gewijzigd. Bevestig de nieuwe prijs in je mandje.");
      if (line.quantity > offer.availabilityExample)
        throw new Error("Pas de hoeveelheid aan de voorbeeldbeschikbaarheid aan.");
      return {
        ...line,
        offer,
        product,
        lineTotalCents: lineTotalCents(offer.priceCents, line.quantity),
      };
    });
    return {
      lines,
      totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
      shipping: "not-calculated",
      paymentEnabled: false,
    };
  }
  const orderLines = (value: DemoQuote) =>
    value.lines.map(({ offer, product, quantity, offerId }) => ({
      offerId,
      quantity,
      title: product.title,
      sellerId: offer.sellerId,
      sellerName: offer.sellerName,
      unitPriceCents: offer.priceCents,
      skuId: offer.skuId,
      variant: offer.variant,
      packQuantity: offer.packQuantity,
    }));
  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => serverSnapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    quote,
    ...basketCommands(
      () => snapshot,
      (cart) => commit({ ...snapshot, cart }),
    ),
    setQuantity(offerId, quantity) {
      const offer = findOffer(offerId);
      if (!Number.isInteger(quantity) || quantity < 0)
        throw new Error("Kies een heel aantal van 1 of meer.");
      if (quantity > 0 && offer.state !== "published")
        throw new Error("Dit artikel is niet meer beschikbaar.");
      if (quantity > 0 && offer.availabilityExample < 1)
        throw new Error("Dit artikel is momenteel niet leverbaar.");
      if (quantity > MAX_LINE_QUANTITY)
        throw new Error(`Je kunt maximaal ${MAX_LINE_QUANTITY} stuks per artikel bestellen.`);
      if (quantity > offer.availabilityExample)
        throw new Error(`Er zijn nog maar ${maxOrderable(offer.availabilityExample)} beschikbaar.`);
      const existing = snapshot.cart.findIndex((line) => line.offerId === offerId);
      const cart = snapshot.cart.filter((line) => line.offerId !== offerId);
      if (quantity > 0)
        cart.splice(existing < 0 ? cart.length : existing, 0, { offerId, quantity });
      commit({ ...snapshot, cart });
    },
    submitDemoRequest() {
      const value = quote();
      if (!value.lines.length) throw new Error("Je mandje is leeg.");
      const id = `DEMO-${String(++sequence).padStart(4, "0")}`;
      const order: DemoOrder = {
        id,
        status: "aanvraag",
        createdAt: now(),
        payment: "disabled",
        preparedSellerIds: [],
        totalCents: value.totalCents,
        lines: orderLines(value),
      };
      // Local review request only: no stock mutation, reservation, invoice or financial entry.
      commit({ ...snapshot, cart: [], orders: [...snapshot.orders, order] });
      return id;
    },
    placeTestOrder(input, idempotencyKey, sellerId = null, displayed) {
      if (!idempotencyKey || idempotencyKey.length > 200)
        throw new Error("Ontbrekende bestelsleutel.");
      if (snapshot.restored && !storage)
        throw new Error("Browseropslag is niet beschikbaar. Er is geen testbestelling bevestigd.");
      const previous = snapshot.orders.find((order) => order.idempotencyKey === idempotencyKey);
      if (previous) {
        const { acceptTest: _accepted, ...customer } = normalizeCheckout(input);
        const stored = previous.checkout;
        if (
          (previous.sellerScope ?? null) !== sellerId ||
          !stored ||
          Object.entries(customer).some(([k, v]) => stored[k as keyof TestCheckoutDetails] !== v)
        )
          throw new Error("Deze bestelsleutel hoort bij andere bestelgegevens.");
        return previous.id;
      }
      const errors = validateCheckout(input);
      if (Object.keys(errors).length) throw new Error("Controleer de gemarkeerde velden.");
      const value = quote(sellerId);
      if (!value.lines.length) throw new Error("Je mandje is leeg.");
      if (
        value.lines.some(({ offer }) => offer.countries && !offer.countries.includes(input.country))
      )
        throw new Error("Niet leverbaar in dit land.");
      const lines = orderLines(value);
      if (snapshot.checkoutPolicy === "separate" && new Set(lines.map((l) => l.sellerId)).size > 1)
        throw Error("Reken in deze testwinkel per verkoper af.");
      const rate = value.lines[0].offer.rates?.[input.country];
      const totals = orderTotals(lines, input.shippingMethod, input.country, rate);
      const createdAt = now();
      const estimate = deliveryWindow(
        Date.parse(createdAt),
        input.country,
        input.shippingMethod,
        rate,
      );
      // Browsers can suspend timers across a cutoff. Refuse a stale display even if
      // the minute tick has not fired since the tab was brought back.
      if (
        displayed &&
        (!sameRate(displayed.rate, rate) ||
          !displayed.estimate ||
          estimate.dispatch !== displayed.estimate.dispatch ||
          estimate.from !== displayed.estimate.from ||
          estimate.to !== displayed.estimate.to)
      ) {
        throw Error("De bezorging is gewijzigd. Controleer het bedrag en de datum opnieuw.");
      }
      const { acceptTest: _accepted, ...customer } = normalizeCheckout(input);
      let id = newTestId();
      for (let retry = 0; snapshot.orders.some((order) => order.id === id) && retry < 8; retry++)
        id = newTestId();
      if (!/^TEST-[A-Z0-9]+$/.test(id) || snapshot.orders.some((order) => order.id === id))
        throw new Error("Geen uniek testbestelnummer beschikbaar. Probeer opnieuw.");
      const order: DemoOrder = {
        id,
        status: "aanvraag",
        createdAt,
        deliveryWindow: estimate,
        ...(rate && { deliveryRate: rate }),
        payment: input.paymentMethod,
        preparedSellerIds: [],
        totalCents: totals.totalCents,
        lines,
        checkout: {
          ...customer,
          subtotalCents: totals.subtotalCents,
          shippingCents: totals.shippingCents,
          vatIncludedCents: totals.vatIncludedCents,
        },
        idempotencyKey,
        ...(sellerId !== null ? { sellerScope: sellerId } : {}),
      };
      // Test order only: no payment, carrier booking, WMS reservation or Accounting entry.
      commit({
        ...snapshot,
        cart: remainingCart(snapshot.cart, lines),
        orders: [...snapshot.orders, order],
      });
      return id;
    },
    restore(next) {
      if (snapshot.restored) return;
      let persisted: ReturnType<typeof readPersisted> = null;
      let available = next;
      try {
        lastRead = next?.read() ?? null;
        persisted = readPersisted(lastRead, snapshot.offers);
      } catch {
        available = null;
      }
      if (persisted)
        sequence = Math.max(
          0,
          ...persisted.orders.map((o) =>
            o.id.startsWith("DEMO-") ? Number(o.id.slice(5)) || 0 : 0,
          ),
        );
      storage = available;
      const merged = persisted
        ? {
            cart: persisted.cart,
            orders: persisted.orders,
            offers: persisted.offers,
            history: persisted.history,
            deliveryActions: persisted.deliveryActions,
            deliveryReset: persisted.deliveryReset,
            checkoutPolicy: persisted.checkoutPolicy,
            feedback: persisted.feedback,
            cases: persisted.cases,
          }
        : { cart: snapshot.cart, orders: snapshot.orders };
      snapshot = {
        ...snapshot,
        ...merged,
        restored: true,
        storageStatus: available ? "saved" : "unavailable",
      };
      listeners.forEach((listener) => listener());
    },
    reviewDelivery(step) {
      const deliveryActions = [...(snapshot.deliveryActions ?? []), step];
      const { offers, checkoutPolicy } = localDelivery(snapshot.offers, deliveryActions);
      commit({ ...snapshot, offers, checkoutPolicy, deliveryActions, deliveryReset: false });
    },
    setOfferPrice(id, cents) {
      money(cents);
      updateOffer(id, "edit", cents);
    },
    requestReview(id) {
      updateOffer(id, "submit");
    },
    moderate(id, decision) {
      updateOffer(id, decision === "publish" ? "publish" : "return");
    },
    cancelTestOrder(id) {
      updateService(id, cancelBeforePreparation);
    },
    updateCase(orderId, offerId, role, input) {
      commit({ ...snapshot, cases: postLocalCase(snapshot, orderId, offerId, role, input, now()) });
    },
    writeFeedback(orderId, offerId, input) {
      commit({ ...snapshot, feedback: localFeedback(snapshot, orderId, offerId, input, now()) });
    },
    moderateFeedback(id, status, decision) {
      commit({
        ...snapshot,
        feedback: decideFeedback(snapshot.feedback ?? [], id, status, decision, now()),
      });
    },
    requestTestReturn(id, offerId, units) {
      updateService(id, (order, at) => requestReturn(order, offerId, units, at));
    },
    seeTestReturn(id, sellerId) {
      updateService(id, (order, at) => acknowledgeNotice(order, sellerId, at));
    },
    prepareOrder(id, sellerId) {
      const order = snapshot.orders.find((item) => item.id === id);
      if (!order) throw new Error("Deze demo-aanvraag bestaat niet.");
      if (order.cancelledAt) throw Error("Deze bestelling is geannuleerd.");
      if (!order.lines.some((line) => line.sellerId === sellerId))
        throw new Error("Deze winkel heeft geen regels in deze demo-aanvraag.");
      const preparedSellerIds = [...new Set([...order.preparedSellerIds, sellerId])];
      const complete = order.lines.every((line) => preparedSellerIds.includes(line.sellerId));
      commit({
        ...snapshot,
        orders: snapshot.orders.map((item) =>
          item.id === id
            ? { ...item, preparedSellerIds, status: complete ? "voorbereid" : "aanvraag" }
            : item,
        ),
      });
    },
    reset() {
      sequence = 0;
      commit({ ...initialSnapshot(), restored: snapshot.restored });
    },
  };
}
