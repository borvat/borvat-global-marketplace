/**
 * BORVAT shipping section — isolated simulation.
 *
 * Implements Sam's approved shipping study as pure domain logic with a fake
 * carrier adapter. No real carrier account, API key, label purchase, payment,
 * publish or production effect exists in this module. The Sendcloud-shaped
 * adapter is an interface plus deterministic fake so the real integration can
 * be wired later behind the same boundary after separate approval.
 */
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
  if (!Number.isInteger(parcels) || parcels < 0) throw new Error("invalid_parcel_count");
  if (parcels <= 3000) return 1;
  if (parcels <= 5999) return 2;
  return 3;
}

export function quoteTierPrice(
  contractPriceCentsExVat: number,
  previousQuarterParcels: number,
): TierQuote {
  if (!Number.isInteger(contractPriceCentsExVat) || contractPriceCentsExVat < 0)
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

/** Previous calendar quarter window for a date, price fixed for current quarter. */
export function previousCalendarQuarter(date: Date): { start: string; end: string; label: string } {
  const year = date.getUTCFullYear();
  const quarter = Math.floor(date.getUTCMonth() / 3);
  const prevYear = quarter === 0 ? year - 1 : year;
  const prevQuarter = quarter === 0 ? 3 : quarter - 1;
  const start = new Date(Date.UTC(prevYear, prevQuarter * 3, 1));
  const end = new Date(Date.UTC(prevYear, prevQuarter * 3 + 3, 1));
  return {
    start: start.toISOString(),
    end: end.toISOString(),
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

/** Tier counting: actual BORVAT-handed parcels once; never printed labels. */
export function countTierParcels(parcels: ParcelRecord[]): number {
  const seen = new Set<string>();
  for (const parcel of parcels) {
    if (parcel.option === "seller_self_ship") continue;
    if (parcel.cancelled || parcel.unusedLabel || parcel.isReturn) continue;
    if (!parcel.handedOver || !parcel.evidence) continue;
    seen.add(parcel.parcelId);
  }
  return seen.size;
}

export function validateShippingOption(order: ShippingOrder): string[] {
  const errors: string[] = [];
  if (order.option === "borvat_warehouse_pack_ship" && order.stockLocation !== "borvat_warehouse")
    errors.push("warehouse_option_requires_stock_in_borvat_warehouse");
  if (order.option === "borvat_arranged_from_seller" && order.stockLocation !== "seller")
    errors.push("arranged_option_requires_stock_at_seller");
  if (order.option === "seller_self_ship") {
    const days = order.selfShipDaysByCountry?.[order.buyerCountry];
    if (!Number.isInteger(days) || (days ?? 0) < 1)
      errors.push("self_ship_delivery_days_required_for_buyer_country");
  }
  if (!order.items.length) errors.push("order_items_required");
  if (order.items.some((item) => item.quantity < 1 || item.weightGrams <= 0))
    errors.push("invalid_item_quantity_or_weight");
  return errors;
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
    const trackingNumber = `SIM-${hash(request.orderId)}`;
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

export function barcodeSvg(value: string): string {
  const bars = [...hash(value).repeat(4)]
    .map((char, index) => {
      const width = (parseInt(char, 16) % 3) + 1;
      return `<rect x="${index * 4}" y="0" width="${width}" height="48" fill="#111"/>`;
    })
    .join("");
  return `<svg role="img" aria-label="barcode ${value}" viewBox="0 0 128 48" xmlns="http://www.w3.org/2000/svg">${bars}</svg>`;
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

export const BORVAT_WORDMARK_HTML =
  '<span style="font-weight:800;letter-spacing:.08em">BOR<span style="color:#d71920">V</span>AT</span>';

export function renderLabelDocument(request: CarrierLabelRequest, trackingNumber: string): string {
  return [
    `<section class="shipping-label" data-simulated="true">`,
    BORVAT_WORDMARK_HTML,
    request.sender.logoUrl
      ? `<img alt="${escapeHtml(request.sender.storeName)} logo" src="${escapeHtml(request.sender.logoUrl)}">`
      : "",
    `<p>Sender: ${escapeHtml(request.sender.storeName)} — ${escapeHtml(request.sender.senderAddress)}</p>`,
    `<p>Destination: ${escapeHtml(request.destinationCountry)} · ${request.weightGrams}g · ${escapeHtml(request.service)}</p>`,
    `<p>Tracking: ${trackingNumber}</p>`,
    barcodeSvg(trackingNumber),
    `<p>SIMULATED LABEL — not a real carrier label</p>`,
    `</section>`,
  ].join("\n");
}

export function renderPackingList(order: ShippingOrder, trackingNumber: string): string {
  const rows = order.items
    .map(
      (item) =>
        `<li>${item.imageUrl ? `<img alt="${escapeHtml(item.title)}" src="${escapeHtml(item.imageUrl)}">` : ""}` +
        `${escapeHtml(item.title)} (${escapeHtml(item.sku)}) × ${item.quantity}</li>`,
    )
    .join("");
  return [
    `<section class="packing-list" data-simulated="true">`,
    BORVAT_WORDMARK_HTML,
    order.seller.logoUrl
      ? `<img alt="${escapeHtml(order.seller.storeName)} logo" src="${escapeHtml(order.seller.logoUrl)}">`
      : "",
    `<h1>Packing list ${escapeHtml(order.orderNumber)}</h1>`,
    `<p>Sold by ${escapeHtml(order.seller.storeName)} · Tracking ${trackingNumber}</p>`,
    `<ul>${rows}</ul>`,
    barcodeSvg(order.orderNumber),
    `</section>`,
  ].join("\n");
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

export class ShippingDesk {
  private confirmations = new Map<string, ShipmentConfirmation>();
  private charges: Array<{ orderId: string; centsExVat: number; kind: "label" | "return_label" }> =
    [];

  constructor(private adapter: CarrierAdapter = new FakeSendcloudAdapter()) {}

  confirm(input: ConfirmInput): ShipmentConfirmation {
    const existing = this.confirmations.get(input.order.orderId);
    if (existing) return existing; // double click / retry: same label, one charge
    const errors = validateShippingOption(input.order);
    if (errors.length) throw new Error(errors.join(","));
    const order = input.order;

    if (order.option === "seller_self_ship") {
      if (!input.selfShipCarrier || !input.selfShipTrackingNumber)
        throw new Error("self_ship_carrier_and_tracking_required");
      const confirmation: ShipmentConfirmation = {
        orderId: order.orderId,
        option: order.option,
        trackingNumber: input.selfShipTrackingNumber,
        carrier: input.selfShipCarrier,
        labelDocument: null,
        packingList: null,
        chargeCentsExVat: 0,
        tier: null,
        simulated: true,
        realCarrier: false,
      };
      this.confirmations.set(order.orderId, confirmation);
      return confirmation;
    }

    if (!input.documentChoice) throw new Error("document_choice_required");
    const quote = quoteTierPrice(order.contractPriceCentsExVat, input.previousQuarterParcels);
    const label = this.adapter.createLabel({
      orderId: order.orderId,
      sender: order.seller,
      destinationCountry: order.buyerCountry,
      weightGrams: order.items.reduce((sum, item) => sum + item.weightGrams * item.quantity, 0),
      service: order.buyerCountry === "NL" ? "NL-ONE-CARRIER" : "EU",
    });
    const confirmation: ShipmentConfirmation = {
      orderId: order.orderId,
      option: order.option,
      trackingNumber: label.trackingNumber,
      carrier: label.carrier,
      labelDocument: label.labelDocument,
      packingList:
        input.documentChoice === "label_and_packing_list"
          ? renderPackingList(order, label.trackingNumber)
          : null,
      chargeCentsExVat: quote.sellerPriceCentsExVat,
      tier: quote.tier,
      simulated: true,
      realCarrier: false,
    };
    this.confirmations.set(order.orderId, confirmation);
    this.charges.push({
      orderId: order.orderId,
      centsExVat: confirmation.chargeCentsExVat,
      kind: "label",
    });
    return confirmation;
  }

  /** Bulk confirmation: same per-order rules, partial failures reported. */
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

  /** Reprint is idempotent: same label, same tracking, no new charge. */
  reprint(orderId: string): ShipmentConfirmation {
    const existing = this.confirmations.get(orderId);
    if (!existing) throw new Error("shipment_not_confirmed");
    return existing;
  }

  chargeLines(): ReadonlyArray<{ orderId: string; centsExVat: number; kind: string }> {
    return this.charges;
  }

  createReturn(order: ShippingOrder, previousQuarterParcels: number) {
    if (order.option === "seller_self_ship") {
      return {
        orderId: order.orderId,
        responsible: "seller" as const,
        labelDocument: null,
        chargeCentsExVat: 0,
        simulated: true as const,
      };
    }
    const quote = quoteTierPrice(order.contractPriceCentsExVat, previousQuarterParcels);
    const label = this.adapter.createLabel({
      orderId: `${order.orderId}-return`,
      sender: order.seller,
      destinationCountry: order.buyerCountry,
      weightGrams: order.items.reduce((sum, item) => sum + item.weightGrams * item.quantity, 0),
      service: "RETURN",
    });
    this.charges.push({
      orderId: order.orderId,
      centsExVat: quote.sellerPriceCentsExVat,
      kind: "return_label",
    });
    return {
      orderId: order.orderId,
      responsible: "borvat" as const,
      trackingNumber: label.trackingNumber,
      labelDocument: label.labelDocument,
      chargeCentsExVat: quote.sellerPriceCentsExVat,
      simulated: true as const,
    };
  }
}

/* ---------------- Weekly invoice ex VAT ---------------- */

export function weeklyInvoice(
  lines: Array<{ orderId: string; centsExVat: number; kind: string }>,
  vatRatePercent: number,
) {
  const subtotalCentsExVat = lines.reduce((sum, line) => sum + line.centsExVat, 0);
  const vatCents = Math.round((subtotalCentsExVat * vatRatePercent) / 100);
  return {
    lines: lines.map((line) => ({ ...line, exVat: true as const })),
    subtotalCentsExVat,
    vatRatePercent,
    vatCents,
    totalCentsIncVat: subtotalCentsExVat + vatCents,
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

export function attributeDelay(option: ShippingOption, evidence: HandoverEvidence) {
  const proofs = [evidence.firstCarrierAcceptanceScanAt, evidence.dropoffReceiptAt].filter(
    (value): value is string => Boolean(value),
  );
  const handoverProof = proofs.length ? proofs.sort()[0] : null;
  const sellerHandedOnTime = handoverProof !== null && handoverProof <= evidence.deadlineAt;
  const deliveredLate = evidence.deliveredAt
    ? evidence.deliveredAt > evidence.promisedDeliveryAt
    : false;
  if (option === "borvat_warehouse_pack_ship")
    return { responsible: "borvat_warehouse" as const, deductFromSeller: false, deliveredLate };
  if (option === "seller_self_ship")
    return { responsible: "seller" as const, deductFromSeller: deliveredLate, deliveredLate };
  if (!sellerHandedOnTime)
    return { responsible: "seller" as const, deductFromSeller: true, deliveredLate };
  return {
    responsible: "carrier" as const,
    deductFromSeller: false,
    deliveredLate,
    evidence: evidence.firstCarrierAcceptanceScanAt ? "acceptance_scan" : "dropoff_receipt",
  };
}

/** Loss/damage: label issuer owns the claim; compensation at purchase value. */
export function lossDamageClaim(order: ShippingOrder) {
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
