import { recallSummary, suppressRecalled, updateRecalls } from "./recall-inbox";
import { sameRate, type DeliveryRate } from "../../../../../packages/markets/delivery-rates.mjs";
import {
  validWindow,
  type DeliveryWindow,
} from "../../../../../packages/markets/delivery-calendar.mjs";
import type { SupportCase } from "../../../../../packages/markets/support.mjs";
import { workspaceView } from "./workspace-view";
import { readGroupedCatalog, type GroupedCatalog } from "./grouped-catalog";
import type { FeedbackOptions } from "../../../../../packages/markets/reviews.mjs";
import { type CheckoutPolicy } from "../../../../../packages/markets/delivery.mjs";
import {
  createCommercialDemoAdapter,
  type CommercialDemoAdapter,
  type DemoSnapshot,
} from "./demo-adapter";
import { normalizeCheckout, validateCheckout, type CheckoutInput } from "./checkout-validation";
import type { ReturnNotice } from "./after-sales";
import type { BuyerCountry } from "./buyer-discovery";
import { basketCommands } from "./basket-plan";
import { cartLines, remainingCart, priceAgreement, matchesQuote, type ServerQuote } from "./basket";
import type { ShopStorage } from "./test-storage";
import {
  receiptId,
  checkoutResult,
  savedCartLine,
  readAttempt,
  saveAttempt,
  clearAttempt,
} from "./checkout-attempt";
import type { ShippingMethodId } from "./shop-pricing";

export type ParcelStage =
  | "announced"
  | "collected"
  | "transit"
  | "delay"
  | "resumed"
  | "out"
  | "attempted"
  | "redelivery"
  | "pickup"
  | "delivered";
export type CalculationState =
  | "invoice"
  | "cancelled"
  | "review"
  | "receipt"
  | "payment"
  | "return"
  | "credit"
  | "provider"
  | "refund"
  | "matched";
type CommissionDetails = {
  currency: "EUR";
  itemsCents: number;
  shippingCents: number;
  invoice: string;
  invoiceCents: number;
  credit: string | null;
  creditReferences?: string[];
  creditCents: number;
  creditShippingCents: number;
  grossFeeCents: number;
  reversedFeeCents: number;
  netFeeCents: number;
  residualCents: number;
  shares: {
    offerId: string;
    skuId: string;
    amountCents: number;
    feeCents: number;
    reversedCents?: number;
  }[];
};
type TestCalculation = { version: string; itemsBps: number } & (
  | { state: "invoice" | "cancelled" | "review" }
  | ({ state: Exclude<CalculationState, "invoice" | "cancelled" | "review"> } & CommissionDetails)
);
export type SettledReturn = {
  source: "simulator" | "accounting";
  round: number;
  skuId: string;
  units: number;
  itemsCents: number;
  shippingCents: number;
  amountCents: number;
};
type Reference = Record<string, string | number>;
export type HandInEvidence = {
  round: number;
  at: number;
  reportedAt?: number;
  source?: "carrier";
  review?: true;
};
export type EarlierReturn = {
  return: Reference;
  credit: Reference;
  refund: Reference;
  providerRefund?: Reference;
  inspect?: Reference;
  notice?: ReturnNotice;
};
export type TrackedParcel = {
  id: string;
  version: number;
  stage: ParcelStage;
  units: number;
  events: {
    stage: ParcelStage;
    at: string;
    reportedAt?: string;
    method?: "home" | "ready" | "collection";
    correctedFrom?: string;
  }[];
  receiptReview?: true;
  awaitingEvidence?: true;
  next: ParcelStage[];
};
export type ParcelStep = "pick" | "pack" | "ship";
export type WithdrawalItem = { offerId: string; units: number };
export type WithdrawalEntry = {
  id: string;
  revision: number;
  language: string;
  items: WithdrawalItem[];
  receivedAt: string;
  sha256?: string;
  seenAt?: string;
  seenBy?: "seller" | "admin";
};
export type TestDocument = { id: string; totalCents: number };
export type DocumentView = {
  shop: string;
  route: "delegated" | "seller";
  invoice?: TestDocument;
  credits?: TestDocument[];
};
export type ServerOrder = {
  id: string;
  createdAt: string;
  totalCents: number;
  subtotalCents: number;
  shippingCents: number | null;
  country: BuyerCountry;
  checkoutPolicy: CheckoutPolicy | null;
  shippingPolicy: string | null;
  deliveryRate?: DeliveryRate;
  deliveryWindow?: DeliveryWindow;
  shippingMethod: ShippingMethodId;
  tax: string;
  currency: string;
  payment: {
    status: string;
    mode: string;
    reference?: string;
    expiredCharge?: { state: "review" | "confirmed"; amountCents: number };
  };
  cases?: SupportCase[];
  feedback?: FeedbackOptions;
  productNotices: {
    productId: string;
    reason: "manufacturer" | "safety" | "labelling";
    createdAt: string;
    seenAt?: string;
  }[];
  cancellationRequested?: boolean;
  reservationExpiresAt?: string;
  lines: {
    offerId: string;
    skuId: string;
    productId: string;
    variant?: string;
    packQuantity: number;
    title: string;
    sellerName: string;
    sellerId: string;
    quantity: number;
    unitPriceCents: number;
  }[];
  portions: {
    testDocuments?: DocumentView;
    testReturnScan?: Omit<HandInEvidence, "at"> & {
      at: number | null;
      blocked?: "review" | "possession" | "carrier";
    };
    priorHandIns?: HandInEvidence[];
    sellerId: string;
    company: string;
    state: string;
    withdrawals?: { entries: WithdrawalEntry[]; revision: number; remaining?: WithdrawalItem[] };
    canRequestReturn?: boolean;
    sequentialReturns?: boolean;
    returnRound?: number;
    nextReturnRound?: number;
    remaining?: { offerId: string; units: number }[];
    priorReturns?: EarlierReturn[];
    settledReturns?: SettledReturn[];
    canInspectEarlier?: boolean;
    returnReview?: boolean;
    invoiceBlocked?: boolean;
    illustration?: TestCalculation;
    shipment?: TrackedParcel;
    shipments?: (TrackedParcel & { parcel: number; parcels: number; packs: number[] })[];
    dispatch?: { parcels: number; parcel: number; step: ParcelStep | null; shipped: number };
    parcelLimit?: number;
    parcelPlans?: Record<number, number[][]>;
    parcelDocuments?: Partial<Record<ParcelStep, string>>[];
    refund?: {
      state: "ready" | "checking" | "confirmed";
      amountCents: number;
      itemsCents: number;
      shippingCents: number;
    };
    inspection?: "held" | "quarantine" | "released";
    returnNotice?: ReturnNotice;
    references: Record<string, Reference>;
  }[];
};
export class CommerceApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
export async function commerceApi<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const view = workspaceView?.request();
  const retired = () => new CommerceApiError("STALE_TEST_WORKSPACE", "Open de werkplek opnieuw.");
  if (view?.closed) throw retired();
  const unavailable = () =>
    new CommerceApiError(
      "NO_RESPONSE",
      "De testdienst is tijdelijk niet beschikbaar. Er is geen nieuwe bevestiging ontvangen. Controleer je bestelling voordat je opnieuw probeert.",
    );
  const r = await fetch(`/api/commerce/${path}`, {
    signal,
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      ...view?.headers,
      ...(["session", "login"].includes(path) && { "x-borvat-test-bind": "workspace" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw unavailable();
  });
  const value = await r.json().catch(() => {
    throw unavailable();
  });
  if (view && !view.accept(path, r, value?.error)) throw retired();
  if (!r.ok) {
    const errors: Record<string, string> = {
      EXPIRED_PAYMENT_CHANGED: "De betaalmelding is gewijzigd. Controleer de laatste gegevens.",
      TEST_BALANCE_UNAVAILABLE: "Controleer het saldo en de betaalbewijzen.",
      TEST_BALANCE_CHANGED: "Het saldo is gewijzigd. Controleer de laatste versie.",
      TEST_OBSERVER_REQUIRED: "Dezelfde beheerder moet de aanvulling inlezen.",
      INVALID_DAY_REVIEW: "Controleer het dagoverzicht en probeer opnieuw.",
      DAY_CHANGED: "Het overzicht is gewijzigd. Bekijk de nieuwste gegevens voordat je verdergaat.",
      INVALID_TEST_STATEMENT:
        "De dag blijft open. Controleer de ontbrekende of afwijkende bewijsstukken.",
      INVALID_ORDER_FILTER: "Controleer het bestelnummer.",
      INVALID_CASE: "Schrijf 10 tot 750 tekens zonder contactgegevens of links.",
      WRITE_NEW_MESSAGE: "Schrijf een nieuw bericht voor deze ontvanger.",
      CASE_ACTION_UNAVAILABLE: "Controleer het laatste bericht en probeer opnieuw.",
      INVALID_APPLICATION: "Controleer de gegevens van de testwinkel.",
      STALE_APPLICATION: "Er is een nieuwere aanvraag. Vernieuw het overzicht.",
      APPLICATION_REQUIRED: "Beoordeel eerst de aanvraag van deze winkel.",
      STALE_CASE: "Controleer het laatste bericht en probeer opnieuw.",
      INVALID_FEEDBACK:
        "Geef een score en schrijf 10 tot 500 tekens zonder contactgegevens of links.",
      FEEDBACK_NOT_AVAILABLE: "Dit artikel kan nu niet worden beoordeeld.",
      FEEDBACK_ALREADY_SUBMITTED: "Dit artikel kan nu niet worden beoordeeld.",
      STALE_FEEDBACK: "Controleer de actuele status van deze review.",
      INVALID_COMMAND_REVIEW: "De controle is ongeldig. Vernieuw het overzicht.",
      COMMAND_REVIEW_CHANGED: "Deze handeling is gewijzigd. Controleer het bijgewerkte overzicht.",
      DELIVERY_REVIEW_CHANGED: "Er is een nieuwere aanvraag. Vernieuw het overzicht.",
      INVALID_DELIVERY_REVIEW: "Controleer de gegevens van de testwinkel.",
      DELIVERY_REVIEW_UNAVAILABLE:
        "De prijs of het aanbod is gewijzigd. Controleer je mandje opnieuw.",
      DELIVERY_METHOD_UNAVAILABLE:
        "De prijs of het aanbod is gewijzigd. Controleer je mandje opnieuw.",
      SEPARATE_CHECKOUT_REQUIRED: "Reken in deze testwinkel per verkoper af.",
      INDEPENDENT_REVIEW_REQUIRED: "Een andere beheerder moet dit beoordelen.",
      PRODUCT_RECALLED: "Verkoop gestopt voor dit product.",
      PRODUCT_INFO_REQUIRED: "Onvolledige productgegevens",
      RESERVATION_EXPIRED: "Voorraadreservering verlopen",
      PAYMENT_PROVIDER_UNAVAILABLE:
        "De betaalprovider is niet bereikbaar. Controleer later opnieuw.",
      PAYMENT_PROVIDER_NOT_CONFIGURED:
        "De betaalprovider is niet bereikbaar. Controleer later opnieuw.",
      PAYMENT_REVIEW_UNRESOLVED: "De betaling kon niet worden bevestigd. De controle blijft open.",
      PAYMENT_REVIEW_ALREADY_ASSIGNED:
        "Deze controle is al toegewezen of afgerond. Vernieuw de pagina.",
      PAYMENT_REVIEW_OWNER_REQUIRED:
        "Deze controle is al toegewezen of afgerond. Vernieuw de pagina.",
      PAYMENT_REVIEW_CLOSED: "Deze controle is al toegewezen of afgerond. Vernieuw de pagina.",
      RETURN_ROUND_CHANGED:
        "Deze retour is gewijzigd. Vernieuw de bestelling en controleer de resterende stuks.",
      RETURN_HISTORY_INVALID:
        "We controleren je retouren. Het bijgewerkte bedrag is nog niet beschikbaar.",
      RETURN_NOTICE_MISMATCH: "Controleer het artikel en aantal op de retourmelding.",
      RETURN_NOTICE_CONFLICT: "Voor deze verkoper is al een retour aangemeld.",
      INVALID_RETURN_QUANTITY: "Kies een geleverd artikel en een geldig aantal.",
      INVALID_TEST_GTIN: "Controleer de lengte en het controlecijfer van de GTIN.",
      INVALID_ITEM_CLAIM: "Controleer het model, de uitvoering, het aantal en de prijs.",
      STALE_ITEM_CLAIM: "De aanvraag is gewijzigd. Controleer de laatste versie.",
      ITEM_CLAIM_CONFLICT: "De gegevens wijken af. Stuur de aanvraag terug naar de verkoper.",
      ITEM_CLAIM_UNAVAILABLE:
        "De koppeling is niet meer mogelijk. Controleer de winkel en het artikel.",
      INVALID_PRICE_SHEET: "Controleer de prijzen en kies maximaal 50 verschillende aanbiedingen.",
      STALE_PRICE_SHEET:
        "De prijzen of de beoordeling zijn gewijzigd. Controleer het bijgewerkte aanbod.",
      PRICE_SHEET_PENDING:
        "Dit artikel staat al in een prijsvoorstel. Trek het eerst in om het aanbod offline te zetten.",
      STALE_OFFER: "De prijs of het aanbod is gewijzigd. Controleer je mandje opnieuw.",
      OFFER_BINDING_REQUIRED:
        "De voorraadkoppeling ondersteunt dit artikel, deze prijs of deze verpakking nog niet.",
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
      REFUND_CHECK_REQUIRED:
        "De testaanbieder heeft de terugbetaling nog niet bevestigd. Controleer de bestaande aanvraag opnieuw.",
      CREDIT_NOT_CONFIRMED: "Controleer de creditnota en het geretourneerde artikel.",
      DISPATCH_CHANGED: "Controleer de actuele pakketindeling en de volgende stap.",
      INVALID_DISPATCH: "Controleer de actuele pakketindeling en de volgende stap.",
      DISPATCH_EVIDENCE_INVALID:
        "Het magazijn kon dit pakket niet bevestigen. Controleer de documenten.",
      INVALID_WITHDRAWAL: "Kies artikelen en het aantal stuks.",
      WITHDRAWAL_CHANGED:
        "De herroeping is gewijzigd. Vernieuw de bestelling en controleer de resterende stuks.",
      WITHDRAWAL_NOT_OPEN:
        "De herroeping is gewijzigd. Vernieuw de bestelling en controleer de resterende stuks.",
      WITHDRAWAL_RECEIPT_UNAVAILABLE:
        "We kunnen de bevestiging nu niet ophalen. Controleer de bestelling voordat je opnieuw probeert.",
      STALE_PARCEL: "Controleer de laatste pakketstatus.",
      INVALID_PARCEL: "Controleer de laatste pakketstatus.",
      INSPECTION_MISMATCH: "De retourcontrole kon niet worden bevestigd. Controleer het magazijn.",
      SHIPPING_CONFIRMATION_MISMATCH:
        "Controleer het factuurbedrag en de verzendkosten in de testadministratie.",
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
  let lastReceipt: string | undefined,
    checkoutBusy = false,
    restoring = false;
  let lastRead: string | null = null;
  function persistCart(cart: DemoSnapshot["cart"]) {
    if (!storage) return;
    if (storage.read() !== lastRead)
      throw new Error("Deze winkel is in een ander tabblad gewijzigd. Vernieuw de pagina.");
    const raw = JSON.stringify({ version: 2, cart, lastReceipt });
    try {
      storage.write(raw);
    } catch {
      throw new Error("Browseropslag is niet beschikbaar. Er is geen testbestelling bevestigd.");
    }
    lastRead = raw;
  }
  function changeCart(cart: DemoSnapshot["cart"]) {
    if (checkoutBusy)
      throw new Error("Controleer eerst je bestellingen voordat je opnieuw probeert.");
    persistCart(cart);
    snapshot = { ...snapshot, cart };
    emit();
  }
  function acknowledge(key: string, id: string, lines: DemoSnapshot["cart"], recovered = false) {
    if (lastReceipt !== id) {
      lastReceipt = id;
      snapshot = {
        ...snapshot,
        cart: remainingCart(snapshot.cart, lines),
        recoveredOrder: recovered ? id : undefined,
      };
      try {
        persistCart(snapshot.cart);
      } catch {
        // The server receipt remains authoritative. Never overwrite another tab.
      }
    }
    clearAttempt(key);
    emit();
    return id;
  }
  async function recoverInterrupted() {
    const attempt = readAttempt();
    if (!attempt) return null;
    const result = checkoutResult.safeParse(
      await commerceApi("checkout-result", { idempotencyKey: attempt.key }),
    );
    if (!result.success)
      throw new Error("Controleer eerst je bestellingen voordat je opnieuw probeert.");
    const { order } = result.data;
    if (!order) return null;
    return acknowledge(attempt.key, order.id, order.lines, true);
  }
  let recallRequest = 0;
  const refreshRecalls = async (withdrawn: readonly string[] = []) => {
    if (snapshot.operator || !snapshot.restored) return;
    const current = ++recallRequest;
    // The order itself is authoritative, even while the separate summary is unavailable.
    const known = suppressRecalled(snapshot, withdrawn);
    if (known !== snapshot) {
      snapshot = known;
      emit();
    }
    try {
      const value = recallSummary.parse(await commerceApi<unknown>("buyer-recalls"));
      if (current !== recallRequest || snapshot.operator) return;
      const result = updateRecalls(snapshot, value);
      if (result !== snapshot) {
        snapshot = result;
        emit();
      }
    } catch (error) {
      if (current !== recallRequest || snapshot.operator) return;
      const clear =
        error instanceof CommerceApiError && ["AUTH_REQUIRED", "FORBIDDEN"].includes(error.code);
      if (!snapshot.recallUnavailable || (clear && snapshot.recallSummary)) {
        snapshot = {
          ...snapshot,
          recallUnavailable: true,
          ...(clear && { recallSummary: undefined }),
        };
        emit();
      }
    }
  };
  let refreshRevision = 0;
  const refresh = async () => {
    const revision = ++refreshRevision;
    try {
      const session = await commerceApi<{ role: "guest" | "seller" | "admin" }>("session", {});
      if (revision !== refreshRevision) return;
      const operator = session.role === "guest" ? undefined : session.role;
      if (!snapshot.serverSessionReady || snapshot.operator !== operator) {
        snapshot = { ...snapshot, serverSessionReady: true, operator };
        emit();
      }
      if (!checkoutBusy && !operator) await recoverInterrupted();
      const catalog = await commerceApi<GroupedCatalog>("catalog?view=grouped");
      if (revision !== refreshRevision) return;
      const updated = {
        ...snapshot,
        ...readGroupedCatalog(catalog),
        restored: true,
        connectionError: undefined,
        operator,
      };
      if (operator) ++recallRequest;
      snapshot = operator
        ? { ...updated, recallSummary: undefined, recallUnavailable: undefined }
        : suppressRecalled(updated, snapshot.recallSummary?.products ?? []);
    } catch (error) {
      if (revision !== refreshRevision) return;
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
      if (restoring) return;
      restoring = true;
      storage = next;
      try {
        lastRead = next?.read() ?? null;
        const saved = JSON.parse(lastRead ?? "null");
        if (saved?.version === 2 && Array.isArray(saved.cart)) {
          const distinct = new Map<string, DemoSnapshot["cart"][number]>();
          for (const row of saved.cart.slice(0, 30)) {
            const parsed = savedCartLine.safeParse(row);
            if (parsed.success && !distinct.has(parsed.data.offerId))
              distinct.set(parsed.data.offerId, parsed.data);
          }
          lastReceipt = receiptId.safeParse(saved.lastReceipt).data;
          snapshot = { ...snapshot, cart: [...distinct.values()] };
        }
      } catch {
        /* A corrupt preference cannot create an order. */
      }
      void refresh();
    },
    refresh,
    refreshRecalls,
    ...basketCommands(
      () => snapshot,
      (cart) => {
        const byId = new Map(snapshot.offers.map((o) => [o.id, o]));
        changeCart(
          cart.map((l) => ({
            ...l,
            previousCents: l.previousCents ?? byId.get(l.offerId)?.priceCents,
          })),
        );
      },
    ),
    setQuantity(offerId, quantity) {
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 10)
        throw new Error("Ongeldig aantal.");
      const offer = snapshot.offers.find((o) => o.id === offerId);
      if (quantity > 0 && (!offer || quantity > offer.availabilityExample))
        throw new Error("Niet beschikbaar. Vernieuw de voorraad.");
      const cart = snapshot.cart.filter((l) => l.offerId !== offerId);
      if (quantity && cart.length >= 30)
        throw new Error("Maximaal 30 verschillende aanbiedingen per bestelling.");
      if (quantity) cart.push({ offerId, quantity, previousCents: offer?.priceCents });
      changeCart(cart);
    },
    async previewQuote(agreement) {
      const quote = await commerceApi<ServerQuote>("quote", {
        lines: agreement.lines.map(({ offerId, quantity }) => ({ offerId, quantity })),
        shippingMethod: agreement.shippingMethod,
        country: agreement.country,
      });
      if (!quote?.deliveryWindow || !matchesQuote(quote, agreement))
        throw new CommerceApiError(
          "QUOTE_CHANGED",
          "De prijs of het aanbod is gewijzigd. Controleer je mandje opnieuw.",
        );
      if (quote.expiresAt <= Date.now())
        throw new CommerceApiError(
          "QUOTE_EXPIRED",
          "Je prijsopgave is verlopen. Controleer je mandje opnieuw.",
        );
      return quote;
    },
    async placeServerOrder(raw: CheckoutInput, key: string, sellerId = null, acceptedQuote) {
      if (checkoutBusy || !snapshot.restored || snapshot.connectionError)
        throw new Error("Controleer eerst je bestellingen voordat je opnieuw probeert.");
      checkoutBusy = true;
      try {
        const selection = snapshot;
        const prior = await recoverInterrupted();
        if (prior) return prior;
        if (Object.keys(validateCheckout(raw)).length)
          throw new Error("Controleer de gemarkeerde velden.");
        const input = normalizeCheckout(raw);
        if (!input.email.endsWith(".test"))
          throw new Error("Gebruik een fictief adres met een e-mailadres dat eindigt op .test.");
        const accepted = priceAgreement(
          cartLines(selection, input.country, sellerId),
          input.shippingMethod,
          input.country,
          selection.checkoutPolicy,
        );
        if (!acceptedQuote?.deliveryWindow || !matchesQuote(acceptedQuote, accepted))
          throw new CommerceApiError(
            "QUOTE_CHANGED",
            "De prijs of het aanbod is gewijzigd. Controleer je mandje opnieuw.",
          );
        if (acceptedQuote.expiresAt <= Date.now())
          throw new CommerceApiError(
            "QUOTE_EXPIRED",
            "Je prijsopgave is verlopen. Controleer je mandje opnieuw.",
          );
        // Reuse the server quote on a lost POST response, including after a browser document reload.
        const fingerprint = Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              new TextEncoder().encode(
                JSON.stringify({
                  accepted,
                  input,
                  sellerId,
                  delivery: [
                    acceptedQuote.deliveryWindow.dispatch,
                    acceptedQuote.deliveryWindow.from,
                    acceptedQuote.deliveryWindow.to,
                  ],
                }),
              ),
            ),
          ),
        )
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        let attempt = readAttempt();
        if (!attempt || attempt.fingerprint !== fingerprint || !attempt.quoteId) {
          // Preserve an unresolved order's key even if the form or quote changed.
          attempt = { key: attempt?.key ?? key, fingerprint, quoteId: acceptedQuote.id };
          saveAttempt(attempt);
        }
        const {
          shippingMethod: _shipping,
          paymentMethod: _payment,
          acceptTest: _accept,
          ...checkout
        } = input;
        // Buyer intent can change while the quote is on its way.
        if (
          snapshot !== selection &&
          JSON.stringify(
            priceAgreement(
              cartLines(snapshot, input.country, sellerId),
              input.shippingMethod,
              input.country,
              snapshot.checkoutPolicy,
            ),
          ) !== JSON.stringify(accepted)
        )
          throw new CommerceApiError(
            "QUOTE_CHANGED",
            "De prijs of het aanbod is gewijzigd. Controleer je mandje opnieuw.",
          );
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
            saveAttempt(attempt);
            await refresh();
          }
          throw cause;
        }
        if (
          !order ||
          !receiptId.safeParse(order.id).success ||
          order.country !== accepted.country ||
          order.shippingMethod !== accepted.shippingMethod ||
          order.shippingPolicy !== accepted.shippingPolicy ||
          !sameRate(order.deliveryRate, accepted.deliveryRate) ||
          !validWindow(
            order.deliveryWindow,
            order.country,
            order.shippingMethod,
            order.deliveryRate,
          ) ||
          order.deliveryWindow.dispatch !== acceptedQuote.deliveryWindow.dispatch ||
          order.deliveryWindow.from !== acceptedQuote.deliveryWindow.from ||
          order.deliveryWindow.to !== acceptedQuote.deliveryWindow.to ||
          order.checkoutPolicy !== accepted.checkoutPolicy ||
          order.currency !== "EUR" ||
          order.tax !== "synthetic-native-zero-v1" ||
          !Array.isArray(order.lines) ||
          order.lines.length === 0 ||
          !Array.isArray(order.portions) ||
          order.portions.length !== new Set(accepted.lines.map((l) => l.sellerId)).size ||
          !accepted.lines.every((l) => order.portions.some((p) => p?.sellerId === l.sellerId)) ||
          !Number.isSafeInteger(order.totalCents) ||
          order.totalCents !== accepted.totalCents ||
          order.subtotalCents !== accepted.subtotalCents ||
          order.shippingCents !== accepted.shippingCents ||
          order.lines.length !== accepted.lines.length ||
          !accepted.lines.every((l) =>
            order.lines.some(
              (o) =>
                o?.offerId === l.offerId &&
                o.productId === l.productId &&
                o.packQuantity === l.packQuantity &&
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
        return acknowledge(attempt.key, order.id, accepted.lines);
      } finally {
        checkoutBusy = false;
      }
    },
    quote: denied,
    placeTestOrder: denied,
    submitDemoRequest: denied,
    setOfferPrice: denied,
    requestReview: denied,
    moderate: denied,
    prepareOrder: denied,
    cancelTestOrder: denied,
    requestTestReturn: denied,
    seeTestReturn: denied,
    reset: denied,
  };
}
