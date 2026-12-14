import { parseDemoPrice } from "./demo-adapter";

export type PriceItem = {
  id: string;
  sku: string;
  seller: string;
  price: number;
  version: number;
  pack: number;
};
export type PriceLine = { offerId: string; version: number; before: number; after: number };
export type DeclineReason = "checkPrice" | "checkPack" | "checkStock";
export type PriceSheet = {
  seller: string;
  version: number;
  action: "propose" | "withdraw" | "approve" | "decline";
  at: number;
  lines: PriceLine[];
  canReview?: boolean;
  ready?: boolean;
  reason?: DeclineReason | "suspension";
};
type Target = { seller: string; version: number };
export type PriceCommand = Target &
  (
    | { action: "propose"; lines: PriceLine[] }
    | { action: "withdraw" | "approve" }
    | { action: "decline"; reason: DeclineReason }
  );
export const maxPriceFileBytes = 2 * 1024 * 1024;
const fields = "seller;sheet_version;offer_id;sku;pack;offer_version;current_eur;new_eur";
const identifier = (value: string) => /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
export const fromCents = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
export const priceErrors = {
  file: "Gebruik het ongewijzigde CSV-sjabloon. Vul alleen new_eur in.",
  outdated: "Dit bestand komt niet overeen met je huidige aanbod. Download een nieuw sjabloon.",
  number: "Voer een prijs van € 0,01 tot € 1.000.000,00 met maximaal twee decimalen in.",
  none: "Vul minstens één nieuwe prijs in.",
  limit: "Stel per keer maximaal 50 nieuwe prijzen voor.",
  size: "Kies een CSV-bestand van maximaal 2 MB.",
};

export class PriceFileError extends Error {
  constructor(
    public kind: keyof typeof priceErrors,
    public row?: number,
  ) {
    super(priceErrors[kind]);
  }
}

function ids(target: Target, item: PriceItem) {
  if (
    target.seller !== item.seller ||
    ![item.seller, item.id, item.sku].every(identifier) ||
    ![target.version, item.version, item.pack, item.price].every(Number.isSafeInteger) ||
    target.version < 0 ||
    item.version <= 0 ||
    item.pack <= 0 ||
    item.price <= 0 ||
    item.price > 100000000
  )
    throw new PriceFileError("outdated");
  // The fixed prefixes keep leading zeroes intact when opened in a spreadsheet.
  return [
    "shop:" + item.seller,
    String(target.version),
    "offer:" + item.id,
    "sku:" + item.sku,
    String(item.pack),
    String(item.version),
  ];
}
export function priceTemplate(target: Target, offers: PriceItem[]) {
  if (!offers.length || offers.length > 5000) throw new PriceFileError("size");
  const file =
    "\uFEFF" +
    [fields, ...offers.map((o) => [...ids(target, o), fromCents(o.price), ""].join(";"))].join(
      "\r\n",
    ) +
    "\r\n";
  if (file.length + 2 > maxPriceFileBytes) throw new PriceFileError("size");
  return file;
}

export function makePriceLine(item: PriceItem, value: string, row?: number): PriceLine | null {
  if (!value.trim()) return null;
  let after: number;
  try {
    after = parseDemoPrice(value.trim());
  } catch {
    throw new PriceFileError("number", row);
  }
  if (after === item.price) return null;
  return { offerId: item.id, version: item.version, before: item.price, after };
}

// This is a fixed interchange template. No free text cells, currency symbols,
// spreadsheet expressions or locale-dependent thousands separators.
export function parsePriceFile(source: string, target: Target, offers: PriceItem[]): PriceLine[] {
  if (source.length > maxPriceFileBytes) throw new PriceFileError("size");
  const rows = source
    .replace(/^\uFEFF/, "")
    .replace(/\r?\n$/, "")
    .split(/\r?\n/);
  if (rows.length > 5001 || rows.length < 2) throw new PriceFileError("file");
  const data = new Map(offers.map((o) => ["offer:" + o.id, o]));
  const lines: PriceLine[] = [];
  const seen = new Set<string>();
  for (const [i, row] of rows.entries()) {
    const cells = row.split(";").map((v) => (/^"[^"\r\n]*"$/.test(v) ? v.slice(1, -1) : v));
    if (cells.length !== 8 || cells.some((v) => /["\r\n]/.test(v)))
      throw new PriceFileError("file", i + 1);
    if (i === 0) {
      if (cells.join(";") !== fields) throw new PriceFileError("file", 1);
      continue;
    }
    const o = data.get(cells[2]);
    if (!o || seen.has(o.id) || ids(target, o).some((value, k) => value !== cells[k]))
      throw new PriceFileError("outdated", i + 1);
    seen.add(o.id);
    let before: number;
    try {
      before = parseDemoPrice(cells[6]);
    } catch {
      throw new PriceFileError("file", i + 1);
    }
    if (before !== o.price) throw new PriceFileError("outdated", i + 1);
    const line = makePriceLine(o, cells[7], i + 1);
    if (line) lines.push(line);
    if (lines.length > 50) throw new PriceFileError("limit", i + 1);
  }
  if (!lines.length) throw new PriceFileError("none");
  return lines;
}
