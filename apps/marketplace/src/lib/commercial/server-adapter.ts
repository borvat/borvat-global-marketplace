import {
  createCommercialDemoAdapter,
  type CommercialDemoAdapter,
  type DemoSnapshot,
} from "./demo-adapter";
import { normalizeCheckout, validateCheckout, type CheckoutInput } from "./checkout-validation";
import type { BuyerCountry } from "./buyer-discovery";
import { cartLines, remainingCart, priceAgreement, matchesQuote, type ServerQuote } from "./basket";
import type { ShopStorage } from "./test-storage";

export type ServerOrder = {
  id: string;
  createdAt: string;
  totalCents: number;
  subtotalCents: number;
  shippingCents: number | null;
  payment: { status: string; mode: string; reference?: string };
  cancellationRequested?: boolean;
  reservationExpiresAt?: string;
  lines: {
    offerId: string;
    skuId: string;
    title: string;
    sellerName: string;
    sellerId: string;
    quantity: number;
    unitPriceCents: number;
  }[];
  portions: {
    sellerId: string;
    company: string;
    state: string;
    references: Record<string, Record<string, string | number>>;
  }[];
};
export class CommerceApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
export async function commerceApi<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/commerce/${path}`, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = await r.json();
  if (!r.ok) {
    const errors: Record<string, string> = {
      AUTH_REQUIRED: "Meld je opnieuw aan of open je oorspronkelijke gastsessie.",
      FORBIDDEN: "Je hebt geen toegang tot deze actie.",
      NOT_FOUND: "Deze bestelling is niet beschikbaar voor je account.",
      INVALID_LOGIN: "Het e-mailadres of wachtwoord klopt niet.",
      LOGIN_RATE_LIMIT: "Te veel aanmeldpogingen. Probeer het later opnieuw.",
      INSUFFICIENT_STOCK: "Er is onvoldoende voorraad. Controleer je mandje.",
      OFFER_UNAVAILABLE: "Een aanbod is niet meer beschikbaar.",
      QUOTE_CHANGED: "De prijs of het aanbod is gewijzigd. Controleer je mandje opnieuw.",
      QUOTE_EXPIRED: "Je prijsopgave is verlopen. Controleer je mandje opnieuw.",
      IDEMPOTENCY_CONFLICT:
        "Deze poging bevat gewijzigde gegevens. Controleer eerst je bestaande bestelling.",
      PAYMENT_NOT_CONFIRMED: "De betaling is nog niet bevestigd.",
      PAYMENT_RECONCILIATION_REQUIRED:
        "Controleer eerst de betaaluitkomst; de reservering is nog niet vrijgegeven.",
      ORDER_CANCELLATION_PENDING:
        "De annulering wordt nog gecontroleerd. Er is geen nieuwe betaling toegestaan.",
      RESERVATION_NOT_CONFIRMED: "De voorraadreservering is nog niet bevestigd.",
      INVALID_TRANSITION:
        "Deze actie is niet toegestaan in de huidige status. Vernieuw de bestelling.",
      SELLER_SUSPENDED: "Dit verkopersaccount is opgeschort.",
      SHIPPING_ACCOUNTING_BINDING_REQUIRED:
        "Boeking geblokkeerd: de koppeling van verzendkosten met Accounting ontbreekt.",
      SYNTHETIC_ADDRESS_REQUIRED:
        "Gebruik een fictief adres met een e-mailadres dat eindigt op .test.",
    };
    throw new CommerceApiError(
      typeof value.error === "string" ? value.error : "UNKNOWN",
      errors[value.error] ??
        "De testdienst is tijdelijk niet beschikbaar. Er is geen nieuwe bevestiging ontvangen. Controleer je bestelling voordat je opnieuw probeert.",
    );
  }
  return value as T;
}
type ServerOffer = {
  id: string;
  product: string;
  sku: string;
  seller: string;
  seller_name: string;
  price: number;
  pack: number;
  available: number;
  info: { title: string; variant: string; countries?: BuyerCountry[]; category?: string };
};

/** Browser retains only cart preferences. Orders, quotes, identity and roles come from the server. */
export function createServerCommerceAdapter(): CommercialDemoAdapter {
  const boot: DemoSnapshot = {
    ...createCommercialDemoAdapter().getServerSnapshot(),
    products: [],
    offers: [],
    cart: [],
    orders: [],
    restored: false,
    mode: "connected-test",
  };
  let snapshot = boot,
    storage: ShopStorage | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());
  const persistCart = () => {
    try {
      storage?.write(JSON.stringify({ version: 2, cart: snapshot.cart }));
    } catch {
      /* Cart preferences cannot invalidate a durably saved server order. */
    }
  };
  const refresh = async () => {
    try {
      await commerceApi("session", {});
      const { offers } = await commerceApi<{ offers: ServerOffer[] }>("catalog");
      snapshot = {
        ...snapshot,
        restored: true,
        connectionError: undefined,
        products: [
          ...new Map(
            offers.map((o) => [
              o.product,
              {
                id: o.product,
                title: o.info.title,
                category: o.info.category ?? "Wonen",
                image: null,
              },
            ]),
          ).values(),
        ],
        offers: offers.map((o) => ({
          id: o.id,
          productId: o.product,
          skuId: o.sku,
          sellerId: o.seller,
          sellerName: o.seller_name,
          priceCents: o.price,
          countries: o.info.countries,
          packQuantity: o.pack,
          availabilityExample: o.available,
          variant: o.info.variant,
          delivery: "Native test · geen vervoerder",
          state: "published",
        })),
      };
    } catch (error) {
      snapshot = {
        ...snapshot,
        restored: true,
        connectionError: error instanceof Error ? error.message : "SERVICE_UNAVAILABLE",
      };
    }
    emit();
  };
  const denied = (): never => {
    throw new Error("Gebruik de beveiligde serverwerkruimte.");
  };
  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => boot,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    restore(next) {
      storage = next;
      try {
        const saved = JSON.parse(next?.read() ?? "null");
        if (saved?.version === 2 && Array.isArray(saved.cart))
          snapshot = {
            ...snapshot,
            cart: saved.cart
              .filter(
                (l: { offerId?: unknown; quantity?: unknown }) =>
                  typeof l?.offerId === "string" &&
                  Number.isInteger(l.quantity) &&
                  Number(l.quantity) >= 1 &&
                  Number(l.quantity) <= 10,
              )
              .slice(0, 30),
          };
      } catch {
        /* Unknown/invalid browser preferences are ignored. No server order is read from them. */
      }
      void refresh();
    },
    refresh,
    setQuantity(offerId, quantity) {
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 10)
        throw new Error("Ongeldig aantal.");
      const offer = snapshot.offers.find((o) => o.id === offerId);
      if (quantity > 0 && (!offer || quantity > offer.availabilityExample))
        throw new Error("Niet beschikbaar. Vernieuw de voorraad.");
      const cart = snapshot.cart.filter((l) => l.offerId !== offerId);
      if (quantity) cart.push({ offerId, quantity });
      snapshot = { ...snapshot, cart };
      persistCart();
      emit();
    },
    async placeServerOrder(raw: CheckoutInput, key: string, sellerId = null) {
      if (Object.keys(validateCheckout(raw)).length)
        throw new Error("Controleer de gemarkeerde velden.");
      const input = normalizeCheckout(raw);
      if (!input.email.endsWith(".test"))
        throw new Error("Gebruik een fictief adres met een e-mailadres dat eindigt op .test.");
      const accepted = priceAgreement(
        cartLines(snapshot, input.country, sellerId),
        input.shippingMethod,
        input.country,
      );
      const lines = accepted.lines.map(({ offerId, quantity }) => ({ offerId, quantity }));
      // Reuse the server quote on a lost POST response, including after a browser document reload.
      const fingerprint = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(JSON.stringify({ accepted, input, sellerId })),
          ),
        ),
      )
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      const attemptKey = "borvat-connected-checkout-v1";
      let attempt: { key: string; fingerprint: string; quoteId: string | null } | undefined;
      try {
        attempt = JSON.parse(sessionStorage.getItem(attemptKey) ?? "null") ?? undefined;
      } catch {
        /* Same running form still carries the key. */
      }
      if (!attempt || attempt.fingerprint !== fingerprint || !attempt.quoteId) {
        let quote: ServerQuote;
        try {
          quote = await commerceApi<ServerQuote>("quote", {
            lines,
            shippingMethod: input.shippingMethod,
            country: input.country,
          });
        } catch (error) {
          if (
            error instanceof CommerceApiError &&
            ["INSUFFICIENT_STOCK", "OFFER_UNAVAILABLE"].includes(error.code)
          )
            await refresh();
          throw error;
        }
        // Refuse to confirm a new price, pack, merchant or fee without a fresh buyer action.
        if (!matchesQuote(quote, accepted)) {
          await refresh();
          throw new CommerceApiError(
            "QUOTE_CHANGED",
            "De prijs of het aanbod is gewijzigd. Controleer je mandje opnieuw.",
          );
        }
        // A document reload or address edit must NOT discard an unresolved order's key.
        attempt = { key: attempt?.key ?? key, fingerprint, quoteId: quote.id };
        try {
          sessionStorage.setItem(attemptKey, JSON.stringify(attempt));
        } catch {
          throw new Error(
            "Browseropslag is niet beschikbaar. Er is geen testbestelling bevestigd.",
          );
        }
      }
      const {
        shippingMethod: _shipping,
        paymentMethod: _payment,
        acceptTest: _accept,
        ...checkout
      } = input;
      let order: ServerOrder;
      try {
        order = await commerceApi<ServerOrder>("orders", {
          quoteId: attempt.quoteId,
          checkout,
          idempotencyKey: attempt.key,
        });
      } catch (cause) {
        if (
          cause instanceof CommerceApiError &&
          ["QUOTE_EXPIRED", "QUOTE_CHANGED"].includes(cause.code)
        ) {
          // Refresh the displayed cart; the buyer must confirm the new quote with another click.
          // Keep the original key even if an earlier request is still resolving.
          attempt.quoteId = null;
          sessionStorage.setItem(attemptKey, JSON.stringify(attempt));
          await refresh();
        }
        throw cause;
      }
      if (
        !order ||
        typeof order.id !== "string" ||
        !/^BVT-TEST-[0-9a-f-]{36}$/i.test(order.id) ||
        !Array.isArray(order.lines) ||
        order.lines.length === 0 ||
        !Array.isArray(order.portions) ||
        order.portions.length === 0 ||
        !Number.isSafeInteger(order.totalCents) ||
        order.totalCents !== accepted.totalCents ||
        order.subtotalCents !== accepted.subtotalCents ||
        order.shippingCents !== accepted.shippingCents ||
        order.lines.length !== accepted.lines.length ||
        !accepted.lines.every((l) =>
          order.lines.some(
            (o) =>
              o.offerId === l.offerId &&
              o.quantity === l.quantity &&
              o.skuId === l.skuId &&
              o.sellerId === l.sellerId &&
              o.unitPriceCents === l.unitPriceCents,
          ),
        )
      ) {
        throw new Error(
          "Het antwoord van de testserver is onvolledig. Controleer je bestaande bestellingen; er is geen nieuwe bevestiging ontvangen.",
        );
      }
      snapshot = { ...snapshot, cart: remainingCart(snapshot.cart, lines) };
      persistCart();
      emit();
      try {
        sessionStorage.removeItem(attemptKey);
      } catch {
        /* An acknowledged server order remains successful. */
      }
      return order.id;
    },
    quote: denied,
    placeTestOrder: denied,
    submitDemoRequest: denied,
    setOfferPrice: denied,
    requestReview: denied,
    moderate: denied,
    prepareOrder: denied,
    reset: denied,
  };
}
