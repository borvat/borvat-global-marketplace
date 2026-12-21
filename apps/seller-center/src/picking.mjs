import { ensure, pending, serial } from "./catalog.mjs";

/** Group physical work, never invoices or customer shipments. The same SKU at
 * the platform warehouse and at the shop is deliberately two separate picks. */
export function pickList(s, ids) {
  ensure(
    Array.isArray(ids) && ids.length && new Set(ids).size === ids.length,
    "selection",
  );
  const groups = new Map();
  for (const id of ids) {
    const order = s.orders.find((o) => o.id === id);
    ensure(order && pending(order), "selection");
    const { sku, qty, pack, cutoff, channel } = order;
    const product = s.products.find((item) => item.sku === sku);
    ensure(product?.pack === pack, "pack");
    const location = channel === "warehouse" ? "warehouse" : "shop";
    const key = [location, sku, pack].join("/");
    const group = groups.get(key) ?? {
      key,
      sku,
      location,
      gtin: product.gtin,
      pack,
      cutoff,
      packs: 0,
      units: 0,
      orders: [],
    };
    group.packs += qty;
    group.units += pack * qty;
    group.cutoff = Math.min(group.cutoff, cutoff);
    group.orders.push({ id, qty, cutoff });
    groups.set(key, group);
  }
  const byTime = (a, b) =>
    a.cutoff - b.cutoff || (a.id ?? a.key).localeCompare(b.id ?? b.key);
  const items = Array.from(groups.values()).sort(byTime);
  for (const row of items) row.orders.sort(byTime);
  return {
    count: ids.length,
    items,
    packs: items.reduce((sum, row) => sum + row.packs, 0),
    units: items.reduce((sum, row) => sum + row.units, 0),
  };
}
export function checkScan(current, scanned) {
  // Never infer that a single unit is a saleable multipack.
  if (typeof scanned !== "string") return false;
  const key = serial(current.gtin);
  return scanned === current.sku || (!!key && serial(scanned) === key);
}
