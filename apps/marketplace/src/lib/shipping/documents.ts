/** Offline printable samples. These barcodes identify a synthetic tracking
 * ID or an order. They do not carry a carrier service or routing code. */
import type { CarrierLabelRequest, ShippingOrder } from "./domain";

export const BORVAT_WORDMARK_HTML =
  '<span style="font-weight:800;letter-spacing:.08em">BOR<span style="color:#d71920">V</span>AT</span>';

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

// Code 39 subset. Each symbol has five bars and four spaces, three wide
// elements in total. Digits and each group of letters share bar pairs.
const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-.*";
const stems = [0x014, 0x101, 0x041, 0x140, 0x011, 0x110, 0x050, 0x005, 0x104, 0x044];
const patterns = [
  ...stems.map((bars) => bars | 0x020),
  ...stems
    .slice(1)
    .concat(stems[0])
    .map((bars) => bars | 0x008),
  ...stems
    .slice(1)
    .concat(stems[0])
    .map((bars) => bars | 0x002),
  ...[0x101, 0x041, 0x140, 0x011, 0x110, 0x050, 0x005, 0x104, 0x014].map((bars) => bars | 0x080),
];

export function barcodeSvg(value: string): string {
  if (typeof value !== "string" || !/^[A-Z0-9.-]{1,48}$/.test(value))
    throw new Error("invalid_barcode");
  const rects: string[] = [];
  let x = 12;
  for (const char of "*" + value + "*") {
    const pattern = patterns[alphabet.indexOf(char)];
    for (let i = 8; i >= 0; i--) {
      const width = pattern & (1 << i) ? 3 : 1;
      if (i % 2 === 0) rects.push(`<rect x="${x}" y="0" width="${width}" height="54"/>`);
      x += width;
    }
    x++;
  }
  const span = x + 11;
  return `<svg role="img" aria-label="barcode ${value}" viewBox="0 0 ${span} 54" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges"><rect width="${span}" height="54" fill="#fff"/><g fill="#111">${rects.join("")}</g></svg>`;
}

// No remote image fetches during a label preview or print. Retain the
// sample filename for the original example.invalid fixtures as text only.
function image(url: string | null | undefined, alt: string) {
  if (!url) return "";
  if (
    url.length <= 150000 &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(url)
  )
    return `<img width="46" height="46" alt="${escapeHtml(alt)}" src="${url}">`;
  const name = /^https:\/\/example\.invalid\/([a-z0-9-]+\.(?:png|jpg|webp))$/i.exec(url)?.[1];
  return name ? `<span class="sample-image">${escapeHtml(name)}</span>` : "";
}

export function renderLabelDocument(request: CarrierLabelRequest, trackingNumber: string): string {
  if (!Number.isSafeInteger(request.weightGrams) || request.weightGrams < 1)
    throw new Error("invalid_weight");
  return [
    `<section class="shipping-label" data-simulated="true" lang="en" dir="ltr">`,
    BORVAT_WORDMARK_HTML,
    image(request.sender.logoUrl, request.sender.storeName + " logo"),
    `<p>Sender · ${escapeHtml(request.sender.storeName)} — ${escapeHtml(request.sender.senderAddress)}</p>`,
    `<p>Destination · ${escapeHtml(request.destinationCountry)} · ${request.weightGrams} g · ${escapeHtml(request.service)}</p>`,
    `<p>Tracking · ${escapeHtml(trackingNumber)}</p>`,
    barcodeSvg(trackingNumber),
    "<p>SIMULATION · Invalid for shipping</p>",
    "</section>",
  ].join("\n");
}

type PrintableOrder = Pick<ShippingOrder, "orderNumber" | "items" | "seller">;
export function renderPackingList(order: PrintableOrder, trackingNumber: string): string {
  const rows = order.items
    .map((item) => {
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1)
        throw new Error("invalid_quantity");
      return `<li>${image(item.imageUrl, item.title)}${escapeHtml(item.title)} (${escapeHtml(item.sku)}) × ${item.quantity}</li>`;
    })
    .join("");
  return [
    `<section class="packing-list" data-simulated="true" lang="en" dir="ltr">`,
    BORVAT_WORDMARK_HTML,
    image(order.seller.logoUrl, order.seller.storeName + " logo"),
    `<h2>Packing list ${escapeHtml(order.orderNumber)}</h2>`,
    `<p>Sold by ${escapeHtml(order.seller.storeName)} · Tracking ${escapeHtml(trackingNumber)}</p>`,
    `<ul>${rows}</ul>`,
    barcodeSvg(order.orderNumber),
    "<p>SIMULATION · For review only</p>",
    "</section>",
  ].join("\n");
}
