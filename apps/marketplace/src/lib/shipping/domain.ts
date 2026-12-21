/**
 * BORVAT shipping section — isolated simulation.
 *
 * Implements Sam's approved shipping study as pure domain logic with a fake
 * carrier adapter. No real carrier account, API key, label purchase, payment,
 * publish or production effect exists in this module. The Sendcloud-shaped
 * adapter is an interface plus deterministic fake so the real integration can
 * be wired later behind the same boundary after separate approval.
 */
import { SETTLEMENT_ZONE, shopDay } from "../../../../../packages/markets/settlement.mjs";
import { renderLabelDocument, renderPackingList } from "./documents";
export {
  barcodeSvg,
  BORVAT_WORDMARK_HTML,
  renderLabelDocument,
  renderPackingList,
} from "./documents";

export const SHIPPING_SIMULATION_ONLY = true;
export const REAL_CARRIER_ENABLED = false;
export const SHIPPING_RULE_VERSION = "borvat-shipping-2026-12-18-v1";

export type ShippingOption =
  | "borvat_warehouse_pack_ship"
  | "borvat_arranged_from_seller"
  | "seller_self_ship";

export type DocumentChoice = "label_only" | "label_and_packing_list";
export type CountryCode = "NL" | "BE" | "DE" | "FR" | string;

export interface StoreRegistration {
  storeId: string;
  storeName: string;
  senderAddress: string;
  logoUrl?: string | null;
}

export interface ShippingItem {
  sku: string;
  title: string;
  quantity: number;
  imageUrl?: string | null;
  weightGrams: number;
}

export interface ShippingOrder {
  orderId: string;
  orderNumber: string;
  seller: StoreRegistration;
  buyerCountry: CountryCode;
  items: ShippingItem[];
  /** Where the stock physically is. Warehouse option requires borvat_warehouse. */
  stockLocation: "borvat_warehouse" | "seller";
  option: ShippingOption;
  /** Seller-declared delivery days per country, required for self-ship. */
  selfShipDaysByCountry?: Record<string, number>;
  /** Contract price in cents ex VAT, entered by BORVAT admin. Internal only. */
  contractPriceCentsExVat: number;
  purchaseValueCents: number;
}

export interface TierQuote {
  tier: 1 | 2 | 3;
  previousQuarterParcels: number;
  marginCentsExVat: number;
  /** What the seller sees. Contract price and margin stay internal. */
  sellerPriceCentsExVat: number;
  exVat: true;
  parcelsToNextTier: number | null;
}

export function tierForPreviousQuarterParcels(parcels: number): 1 | 2 | 3 {
  if (!Number.isSafeInteger(parcels) || parcels < 0) throw new Error("invalid_parcel_count");
  if (parcels <= 3000) return 1;
  if (parcels <= 5999) return 2;
  return 3;
}

export function quoteTierPrice(
  contractPriceCentsExVat: number,
  previousQuarterParcels: number,
): TierQuote {
  if (
    !Number.isSafeInteger(contractPriceCentsExVat) ||
    contractPriceCentsExVat > Number.MAX_SAFE_INTEGER - 150 ||
    contractPriceCentsExVat < 0
  )
    throw new Error("invalid_contract_price");
  const tier = tierForPreviousQuarterParcels(previousQuarterParcels);
  const marginCentsExVat = tier === 1 ? 150 : tier === 2 ? 90 : 30;
  return {
    tier,
    previousQuarterParcels,
    marginCentsExVat,
    sellerPriceCentsExVat: contractPriceCentsExVat + marginCentsExVat,
    exVat: true,
    parcelsToNextTier:
      tier === 1
        ? 3001 - previousQuarterParcels
        : tier === 2
          ? 6000 - previousQuarterParcels
          : null,
  };
}

/** Prices use the previous completed calendar quarter in the settlement
 * zone. Both boundaries are local midnight, with an exclusive upper end. */
const hourAt = new Intl.DateTimeFormat("en-GB", {
  timeZone: SETTLEMENT_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});
function quarterStart(year: number, month: number) {
  // At UTC midnight on these four dates Amsterdam is UTC+1 or UTC+2.
  const utc = Date.UTC(year, month, 1);
  return new Date(utc - Number(hourAt.format(utc)) * 3600000).toISOString();
}
export function previousCalendarQuarter(date: Date): { start: string; end: string; label: string } {
  const [year, month] = shopDay(date.getTime()).split("-").map(Number);
  const quarter = Math.floor((month - 1) / 3);
  const prevYear = quarter === 0 ? year - 1 : year;
  const prevQuarter = quarter === 0 ? 3 : quarter - 1;
  return {
    start: quarterStart(prevYear, prevQuarter * 3),
    end: quarterStart(year, quarter * 3),
    label: `${prevYear}-Q${prevQuarter + 1}`,
  };
}

export interface ParcelRecord {
  parcelId: string;
  option: ShippingOption;
  handedOver: boolean;
  evidence: "carrier_acceptance_scan" | "dropoff_receipt" | null;
  cancelled: boolean;
  unusedLabel: boolean;
  isReturn: boolean;
}

const viaBorvat = (option: ShippingOption) =>
  option === "borvat_warehouse_pack_ship" || option === "borvat_arranged_from_seller";
const isProof = (proof: unknown) =>
  proof === "carrier_acceptance_scan" || proof === "dropoff_receipt";
const hasText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 256;

export function countTierParcels(parcels: ParcelRecord[]): number {
  const seen = new Set<string>(),
    excluded = new Set<string>();
  for (const p of parcels) {
    if (!hasText(p.parcelId)) continue;
    const id = p.parcelId.trim();
    if (
      !viaBorvat(p.option) ||
      p.cancelled !== false ||
      p.isReturn !== false ||
      p.unusedLabel !== false
    )
      excluded.add(id);
    else if (p.handedOver === true && isProof(p.evidence)) seen.add(id);
  }
  for (const id of excluded) seen.delete(id);
  return seen.size;
}

/** One store, one legal company. The first accepted physical handover
 * controls the quarter, even if a later scan crosses the boundary. */
export type ParcelEvidence = ParcelRecord & {
  storeId: string;
  companyId: string;
  handedOverAt: string | null;
};
export function priorQuarterVolume(
  records: ParcelEvidence[],
  scope: { storeId: string; companyId: string },
  now: Date,
) {
  if (!hasText(scope.storeId) || !hasText(scope.companyId)) throw new Error("invalid_scope");
  const period = previousCalendarQuarter(now);
  const first = new Map<string, number>(),
    blocked = new Set<string>();
  for (const p of records) {
    if (p.storeId !== scope.storeId || p.companyId !== scope.companyId || !hasText(p.parcelId))
      continue;
    const id = p.parcelId.trim();
    if (
      !viaBorvat(p.option) ||
      p.cancelled !== false ||
      p.isReturn !== false ||
      p.unusedLabel !== false
    ) {
      blocked.add(id);
      continue;
    }
    if (p.handedOver !== true || !isProof(p.evidence) || !p.handedOverAt) continue;
    first.set(id, Math.min(first.get(id) ?? Infinity, instant(p.handedOverAt)));
  }
  const eligible = [...first].filter(
    ([id, time]) =>
      !blocked.has(id) && time >= Date.parse(period.start) && time < Date.parse(period.end),
  );
  return { period, parcels: eligible.length, tier: tierForPreviousQuarterParcels(eligible.length) };
}

export function validateShippingOption(order: ShippingOrder): string[] {
  const errors: string[] = [];
  if (!viaBorvat(order.option) && order.option !== "seller_self_ship")
    errors.push("unsupported_shipping_option");
  if (!["NL", "BE", "DE", "FR"].includes(order.buyerCountry))
    errors.push("unsupported_destination");
  if (
    ![
      order.orderId,
      order.orderNumber,
      order.seller?.storeId,
      order.seller?.storeName,
      order.seller?.senderAddress,
    ].every(hasText)
  )
    errors.push("order_identity_required");
  if (order.option === "borvat_warehouse_pack_ship" && order.stockLocation !== "borvat_warehouse")
    errors.push("warehouse_option_requires_stock_in_borvat_warehouse");
  if (order.option === "borvat_arranged_from_seller" && order.stockLocation !== "seller")
    errors.push("arranged_option_requires_stock_at_seller");
  if (order.option === "seller_self_ship") {
    if (order.stockLocation !== "seller") errors.push("self_ship_requires_stock_at_seller");
    const days = order.selfShipDaysByCountry?.[order.buyerCountry];
    if (!Number.isSafeInteger(days) || (days ?? 0) < 1)
      errors.push("self_ship_delivery_days_required_for_buyer_country");
  }
  if (!Array.isArray(order.items) || !order.items.length) errors.push("order_items_required");
  else if (
    order.items.some(
      (i) =>
        !hasText(i?.sku) ||
        !hasText(i?.title) ||
        !Number.isSafeInteger(i.quantity) ||
        i.quantity < 1 ||
        !Number.isSafeInteger(i.weightGrams) ||
        i.weightGrams < 1,
    ) ||
    !Number.isSafeInteger(totalWeight(order))
  )
    errors.push("invalid_item_quantity_or_weight");
  if (!Number.isSafeInteger(order.purchaseValueCents) || order.purchaseValueCents < 0)
    errors.push("invalid_purchase_value");
  return errors;
}

function totalWeight(order: ShippingOrder) {
  return order.items.reduce((sum, i) => sum + i.quantity * i.weightGrams, 0);
}
function assertOrder(order: ShippingOrder) {
  const errors = validateShippingOption(order);
  if (errors.length) throw new Error(errors.join(","));
}

export function deliveryPromise(order: ShippingOrder): {
  responsible: "borvat" | "seller";
  days: number | null;
  label: string;
} {
  if (order.option === "seller_self_ship") {
    const days = order.selfShipDaysByCountry?.[order.buyerCountry] ?? null;
    return { responsible: "seller", days, label: `Verzonden door ${order.seller.storeName}` };
  }
  return {
    responsible: "borvat",
    days: order.buyerCountry === "NL" ? 1 : 2,
    label:
      order.option === "borvat_warehouse_pack_ship"
        ? "Verpakt en verzonden door BORVAT"
        : "Verzending via BORVAT",
  };
}

/* ---------------- Carrier adapter boundary (Sendcloud-shaped, fake) ---------------- */

export interface CarrierLabelRequest {
  orderId: string;
  sender: StoreRegistration;
  destinationCountry: CountryCode;
  weightGrams: number;
  service: string;
}

export interface CarrierLabel {
  trackingNumber: string;
  carrier: string;
  labelDocument: string;
  simulated: true;
}

export interface CarrierAdapter {
  readonly name: string;
  readonly realCarrier: boolean;
  createLabel(request: CarrierLabelRequest): CarrierLabel;
  cancelLabel(trackingNumber: string): { cancelled: boolean; simulated: true };
  track(trackingNumber: string): { status: string; simulated: true };
}

const hash = (value: string): string => {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0").toUpperCase();
};

/** Deterministic fake. No network, no account, no keys, no real label. */
export class FakeSendcloudAdapter implements CarrierAdapter {
  readonly name = "sendcloud-fake";
  readonly realCarrier = false;
  createLabel(request: CarrierLabelRequest): CarrierLabel {
    const trackingNumber = `SIM-${hash(JSON.stringify([request.sender.storeId, request.orderId, request.service]))}`;
    return {
      trackingNumber,
      carrier: "SIM-NL-ONE-CARRIER",
      simulated: true,
      labelDocument: renderLabelDocument(request, trackingNumber),
    };
  }
  cancelLabel(): { cancelled: boolean; simulated: true } {
    return { cancelled: true, simulated: true };
  }
  track(): { status: string; simulated: true } {
    return { status: "label_created", simulated: true };
  }
}

/* ---------------- Confirmation, idempotent labels, charges ---------------- */

export interface ConfirmInput {
  order: ShippingOrder;
  documentChoice?: DocumentChoice;
  selfShipCarrier?: string;
  selfShipTrackingNumber?: string;
  previousQuarterParcels: number;
}

export interface ShipmentConfirmation {
  orderId: string;
  option: ShippingOption;
  trackingNumber: string;
  carrier: string;
  labelDocument: string | null;
  packingList: string | null;
  chargeCentsExVat: number;
  tier: 1 | 2 | 3 | null;
  simulated: true;
  realCarrier: false;
}

export type LabelCharge = Readonly<{
  orderId: string;
  centsExVat: number;
  kind: "label" | "return_label";
  returnId?: string;
}>;
type ReturnPreview = Readonly<{
  orderId: string;
  responsible: "seller" | "borvat";
  trackingNumber?: string;
  labelDocument: string | null;
  chargeCentsExVat: number;
  simulated: true;
}>;
type Frozen<T> = { payload: string; result: Readonly<T> };
function identity(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(identity).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ":" + identity(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}

export class ShippingDesk {
  private readonly confirmations = new Map<string, Frozen<ShipmentConfirmation>>();
  private readonly returns = new Map<string, Frozen<ReturnPreview>>();
  private readonly charges: LabelCharge[] = [];
  private readonly tracking = new Set<string>();
  private storeId?: string;

  constructor(private readonly adapter: CarrierAdapter = new FakeSendcloudAdapter()) {
    if (adapter.realCarrier !== false) throw new Error("simulation_only");
  }

  private check(order: ShippingOrder) {
    if (this.storeId !== undefined && order.seller?.storeId !== this.storeId)
      throw new Error("store_scope_conflict");
    assertOrder(order);
  }

  private label(order: ShippingOrder, returnId?: string) {
    if (this.adapter.realCarrier !== false) throw new Error("simulation_only");
    const request: CarrierLabelRequest = {
      orderId: returnId ? JSON.stringify([order.orderId, returnId]) : order.orderId,
      sender: { ...order.seller },
      destinationCountry: order.buyerCountry,
      weightGrams: totalWeight(order),
      service: returnId ? "RETURN" : order.buyerCountry === "NL" ? "NL-ONE-CARRIER" : "EU",
    };
    const label = this.adapter.createLabel(structuredClone(request));
    if (
      label.simulated !== true ||
      !/^SIM-[A-Z0-9.-]{1,42}$/.test(label.trackingNumber) ||
      !hasText(label.carrier)
    )
      throw new Error("invalid_simulated_label");
    if (this.tracking.has(label.trackingNumber)) throw new Error("tracking_conflict");
    // Only the locally produced document reaches the UI.
    return {
      trackingNumber: label.trackingNumber,
      carrier: label.carrier,
      labelDocument: renderLabelDocument(request, label.trackingNumber),
    };
  }

  confirm(input: ConfirmInput): ShipmentConfirmation {
    const { order } = input;
    this.check(order);
    const payload = identity(input);
    const existing = this.confirmations.get(order.orderId);
    if (existing) {
      if (existing.payload !== payload) throw new Error("confirmation_conflict");
      return existing.result;
    }
    const common = {
      orderId: order.orderId,
      option: order.option,
      simulated: true as const,
      realCarrier: false as const,
    };
    let confirmation: ShipmentConfirmation;
    if (order.option === "seller_self_ship") {
      const carrier = input.selfShipCarrier?.trim(),
        code = input.selfShipTrackingNumber?.trim();
      if (
        !carrier ||
        !code ||
        !/^[a-zA-Z0-9 -]{1,60}$/.test(carrier) ||
        !/^[a-zA-Z0-9.-]{3,48}$/.test(code)
      )
        throw new Error("self_ship_carrier_and_tracking_required");
      if (this.tracking.has(code)) throw new Error("tracking_conflict");
      confirmation = {
        ...common,
        trackingNumber: code,
        carrier,
        labelDocument: null,
        packingList: null,
        chargeCentsExVat: 0,
        tier: null,
      };
    } else {
      if (
        input.documentChoice !== "label_only" &&
        input.documentChoice !== "label_and_packing_list"
      )
        throw new Error("document_choice_required");
      const quote = quoteTierPrice(order.contractPriceCentsExVat, input.previousQuarterParcels);
      const label = this.label(order);
      confirmation = {
        ...common,
        ...label,
        packingList:
          input.documentChoice === "label_and_packing_list"
            ? renderPackingList(order, label.trackingNumber)
            : null,
        chargeCentsExVat: quote.sellerPriceCentsExVat,
        tier: quote.tier,
      };
      this.charges.push(
        Object.freeze({
          orderId: order.orderId,
          centsExVat: confirmation.chargeCentsExVat,
          kind: "label",
        }),
      );
    }
    this.storeId = order.seller.storeId;
    this.tracking.add(confirmation.trackingNumber);
    this.confirmations.set(order.orderId, { payload, result: Object.freeze(confirmation) });
    return confirmation;
  }

  /** Process independently so a blocked row remains visible and retryable. */
  confirmBulk(
    inputs: ConfirmInput[],
  ): Array<
    { ok: true; confirmation: ShipmentConfirmation } | { ok: false; orderId: string; error: string }
  > {
    return inputs.map((input) => {
      try {
        return { ok: true as const, confirmation: this.confirm(input) };
      } catch (error) {
        return {
          ok: false as const,
          orderId: input.order.orderId,
          error: error instanceof Error ? error.message : "unknown_error",
        };
      }
    });
  }

  reprint(orderId: string): ShipmentConfirmation {
    const existing = this.confirmations.get(orderId);
    if (!existing) throw new Error("shipment_not_confirmed");
    return existing.result;
  }
  /** Review estimates only. They are never posted to the balance, nor
   * counted as evidence that the carrier accepted a parcel. */
  chargeLines(): ReadonlyArray<LabelCharge> {
    return Object.freeze([...this.charges]);
  }

  createReturn(
    order: ShippingOrder,
    previousQuarterParcels: number,
    returnId = "original",
  ): ReturnPreview {
    this.check(order);
    if (!hasText(returnId) || returnId !== returnId.trim()) throw new Error("invalid_return_id");
    const key = JSON.stringify([order.orderId, returnId]);
    const payload = identity({ order, previousQuarterParcels, returnId });
    if (order.option === "seller_self_ship") {
      // A self-ship request produces no label or debit, even on a retry.
      return Object.freeze({
        orderId: order.orderId,
        responsible: "seller",
        labelDocument: null,
        chargeCentsExVat: 0,
        simulated: true,
      });
    }
    const existing = this.returns.get(key);
    if (existing) {
      if (existing.payload !== payload) throw new Error("return_confirmation_conflict");
      return existing.result;
    }
    const quote = quoteTierPrice(order.contractPriceCentsExVat, previousQuarterParcels);
    const label = this.label(order, returnId);
    const result: ReturnPreview = Object.freeze({
      orderId: order.orderId,
      responsible: "borvat",
      trackingNumber: label.trackingNumber,
      labelDocument: label.labelDocument,
      chargeCentsExVat: quote.sellerPriceCentsExVat,
      simulated: true,
    });
    this.storeId = order.seller.storeId;
    this.tracking.add(label.trackingNumber);
    this.charges.push(
      Object.freeze({
        orderId: order.orderId,
        returnId,
        centsExVat: quote.sellerPriceCentsExVat,
        kind: "return_label",
      }),
    );
    this.returns.set(key, { payload, result });
    return result;
  }
}

/** Non-posting weekly estimate. Tax is rounded once, in integer cents. */
export function weeklyInvoice(
  lines: ReadonlyArray<{ orderId: string; centsExVat: number; kind: string; returnId?: string }>,
  vatRatePercent: number,
) {
  const bps = Math.round(vatRatePercent * 100);
  if (
    !Number.isFinite(vatRatePercent) ||
    vatRatePercent < 0 ||
    vatRatePercent > 100 ||
    Math.abs(bps - vatRatePercent * 100) > 1e-8
  )
    throw new Error("invalid_vat");
  const keys = new Set<string>();
  let subtotalCentsExVat = 0;
  const details = lines.map(({ orderId, centsExVat, kind, returnId }) => {
    if (
      !hasText(orderId) ||
      !["label", "return_label"].includes(kind) ||
      !Number.isSafeInteger(centsExVat) ||
      centsExVat < 0 ||
      (returnId !== undefined && (kind !== "return_label" || !hasText(returnId)))
    )
      throw new Error("invalid_invoice_line");
    const key = JSON.stringify([orderId, kind, returnId ?? "original"]);
    if (keys.has(key)) throw new Error("duplicate_invoice_line");
    keys.add(key);
    subtotalCentsExVat += centsExVat;
    if (!Number.isSafeInteger(subtotalCentsExVat)) throw new Error("invalid_total");
    return { orderId, centsExVat, kind, ...(returnId ? { returnId } : {}), exVat: true as const };
  });
  const vatCents = Number((BigInt(subtotalCentsExVat) * BigInt(bps) + 5000n) / 10000n);
  const totalCentsIncVat = subtotalCentsExVat + vatCents;
  if (!Number.isSafeInteger(totalCentsIncVat)) throw new Error("invalid_total");
  return {
    lines: details,
    subtotalCentsExVat,
    vatRatePercent,
    vatCents,
    totalCentsIncVat,
    cadence: "weekly_with_payout" as const,
  };
}

/* ---------------- Tracking responsibility ---------------- */

export interface HandoverEvidence {
  handedOverAt: string;
  deadlineAt: string;
  firstCarrierAcceptanceScanAt?: string | null;
  dropoffReceiptAt?: string | null;
  deliveredAt?: string | null;
  promisedDeliveryAt: string;
}

function instant(value: string): number {
  const match =
    typeof value === "string" &&
    /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(
      value,
    );
  if (
    !match ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(match[1] + "T00:00:00Z").toISOString().slice(0, 10) !== match[1]
  )
    throw new Error("invalid_shipping_instant");
  return Date.parse(value);
}

export function attributeDelay(option: ShippingOption, evidence: HandoverEvidence) {
  const deadline = instant(evidence.deadlineAt),
    promised = instant(evidence.promisedDeliveryAt);
  const handed = instant(evidence.handedOverAt);
  const delivered = evidence.deliveredAt != null ? instant(evidence.deliveredAt) : null;
  const scan =
    evidence.firstCarrierAcceptanceScanAt != null
      ? instant(evidence.firstCarrierAcceptanceScanAt)
      : null;
  const receipt = evidence.dropoffReceiptAt != null ? instant(evidence.dropoffReceiptAt) : null;
  const deliveredLate = delivered !== null && delivered > promised;
  const proof = receipt !== null && (scan === null || receipt < scan) ? receipt : scan;
  if (!viaBorvat(option) && option !== "seller_self_ship")
    throw new Error("unsupported_shipping_option");
  if (
    (delivered !== null && (delivered < handed || (proof !== null && proof > delivered))) ||
    (proof !== null && proof < handed) ||
    promised < deadline
  )
    return { responsible: "review" as const, deductFromSeller: false, deliveredLate };
  if (option === "borvat_warehouse_pack_ship")
    return { responsible: "borvat_warehouse" as const, deductFromSeller: false, deliveredLate };
  if (option === "seller_self_ship")
    return { responsible: "seller" as const, deductFromSeller: deliveredLate, deliveredLate };
  if (proof === null)
    return { responsible: "review" as const, deductFromSeller: false, deliveredLate };
  return {
    responsible: proof <= deadline ? ("carrier" as const) : ("seller" as const),
    deductFromSeller: proof > deadline && deliveredLate,
    deliveredLate,
    evidence: proof === scan ? ("acceptance_scan" as const) : ("dropoff_receipt" as const),
  };
}

/** Loss/damage: label issuer owns the claim; compensation at purchase value. */
export function lossDamageClaim(order: ShippingOrder) {
  assertOrder(order);
  return {
    responsible: order.option === "seller_self_ship" ? ("seller" as const) : ("borvat" as const),
    compensationBasis: "purchase_value" as const,
    compensationCents: order.purchaseValueCents,
    evidenceRequired: [
      "purchase_invoice",
      "damage_photos_if_damaged",
      "carrier_deadline_from_seller_guide",
    ],
  };
}
