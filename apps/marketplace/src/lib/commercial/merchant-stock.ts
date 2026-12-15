import { z } from "zod";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/);
const positive = z.number().int().safe().positive();
const item = z
  .object({
    offer: id,
    sku: id,
    version: positive,
    pack: positive,
    units: z.number().int().safe().nonnegative().nullable(),
    gtin: z
      .string()
      .refine((code) => code === gtinKey(code))
      .nullable(),
  })
  .strict();
const packet = z
  .object({
    seller: id,
    company: id,
    asOf: positive,
    items: z.array(item),
    picks: z.array(
      z
        .object({
          order: id,
          parcel: positive,
          lines: z.array(z.object({ offer: id, packs: positive }).strict()).min(1),
        })
        .strict(),
    ),
  })
  .strict();
export type StockItem = z.infer<typeof item>;
export type StockData = z.infer<typeof packet>;
type Binding = {
  id: string;
  sku: string;
  version: number;
  pack: number;
  seller: string;
  gtin?: string | null;
};
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("INVALID_STOCK_READING");
}
export function readStock(
  value: unknown,
  owner: { seller: string; company: string },
  offers: Binding[],
): StockData {
  const result = packet.parse(value);
  check(result.seller === owner.seller && result.company === owner.company);
  const existing = new Map(offers.map((o) => [o.id, o]));
  check(offers.length === existing.size && existing.size === result.items.length);
  const seen = new Set<string>();
  const valid = new Set<string>();
  for (const row of result.items) {
    const o = existing.get(row.offer);
    check(
      o &&
        o.seller === result.seller &&
        o.version === row.version &&
        o.sku === row.sku &&
        (o.gtin === undefined || o.gtin === row.gtin) &&
        o.pack === row.pack,
    );
    check(!seen.has(row.sku));
    seen.add(row.sku);
    existing.delete(row.offer);
    valid.add(row.offer);
  }
  const orders = new Set<string>();
  for (const p of result.picks) {
    check(!orders.has(p.order));
    orders.add(p.order);
    const lines = new Set<string>();
    for (const l of p.lines) {
      check(valid.has(l.offer) && !lines.has(l.offer));
      lines.add(l.offer);
    }
  }
  groupPicks(result);
  return result;
}
export function groupPicks(input: StockData) {
  const stock = new Map(input.items.map((item) => [item.offer, item]));
  const rows = new Map<
    string,
    {
      item: StockItem;
      packs: number;
      units: number;
      orders: { order: string; parcel: number; packs: number }[];
    }
  >();
  for (const { order, parcel, lines } of input.picks)
    for (const { offer, packs } of lines) {
      const item = stock.get(offer);
      check(item);
      const row = rows.get(offer) ?? { item, packs: 0, units: 0, orders: [] };
      row.packs += packs;
      row.units += packs * item.pack;
      check(Number.isSafeInteger(row.units));
      row.orders.push({ order, parcel, packs });
      rows.set(offer, row);
    }
  return [...rows.values()].sort((a, b) => a.item.sku.localeCompare(b.item.sku));
}
export type PickRows = ReturnType<typeof groupPicks>;
// Buyer details, price and the current stock balance do not affect a pick.
// The exact list of packs, labels and target parcels must still agree.
export function pickScope(input: StockData, rows = groupPicks(input)) {
  return JSON.stringify([
    input.seller,
    input.company,
    rows.map(({ item, orders }) => [
      item.offer,
      item.sku,
      item.gtin,
      item.pack,
      orders.map((p) => [p.order, p.parcel, p.packs]),
    ]),
  ]);
}
export function identifyPick(source: string, rows: PickRows) {
  const key = source.trim();
  if (!key) return null;
  const code = gtinKey(key);
  const hits = rows.filter(({ item }) => item.sku === key || !!(code && item.gtin === code));
  return hits.length === 1 ? hits[0] : null;
}
// Identifiers stay textual in spreadsheets, even with leading zeroes. This
// is an order index, never a shipping label. No addresses, names or prices.
export function pickingCSV(input: StockData) {
  const rows = ["BORVAT_TEST_PICK,company,sku,gtin14,pack_size,order,parcel,packs,units,as_of_utc"];
  for (const row of groupPicks(input))
    for (const p of row.orders) {
      rows.push(
        [
          input.seller,
          input.company,
          "sku:" + row.item.sku,
          row.item.gtin ? "gtin:" + row.item.gtin : "",
          row.item.pack,
          p.order,
          p.parcel,
          p.packs,
          p.packs * row.item.pack,
          new Date(input.asOf).toISOString(),
        ].join(","),
      );
    }
  return rows.join("\r\n") + "\r\n";
}
export const displayCode = (code: string) => (code.startsWith("0") ? code.slice(1) : code);
