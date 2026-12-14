import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import { makePriceLine, type PriceItem, type PriceLine } from "./price-files";
type Item = PriceItem & { gtin?: string | null };
type Failure = { error: "badRow" | "badItem" | "repeat" | "pasteLimit"; row?: number };
export function pastePrices(
  source: string,
  seller: string,
  offers: Item[],
): { lines: PriceLine[] } | Failure {
  if (!source.trim() || source.length > 16384) return { error: "pasteLimit" };
  const rows = source
    .replace(/^\ufeff/, "")
    .replace(/\r?\n$/, "")
    .split(/\r?\n/);
  if (rows.length > 50) return { error: "pasteLimit" };
  const used = new Set<string>();
  const lines: PriceLine[] = [];
  for (const [index, text] of rows.entries()) {
    const row = index + 1;
    const cells = text.split(/[;\t]/).map((s) => s.trim());
    const [key, price] = cells;
    if (cells.length !== 2 || !key || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(key) || !price)
      return { error: "badRow", row };
    const code = gtinKey(key);
    const options = offers.filter(
      (o) => o.seller === seller && (o.sku === key || !!(code && code === gtinKey(o.gtin))),
    );
    if (options.length !== 1) return { error: "badItem", row };
    const item = options[0];
    if (used.has(item.id)) return { error: "repeat", row };
    used.add(item.id);
    try {
      const next = makePriceLine(item, price, row);
      if (next) lines.push(next);
    } catch {
      return { error: "badRow", row };
    }
  }
  return lines.length ? { lines } : { error: "pasteLimit" };
}
