/** Read-only exercise for an owner with a complete company register.
 * The caller supplies the approved roster separately from the evidence.
 * This module neither establishes permissions nor chooses an invoice issuer. */
import { deliveryWeek } from "./settlement.mjs";
import {
  invoiceWeeks,
  reviewInvoiceWeeks,
  exportableInvoiceWeek,
} from "./invoice-usage.mjs";
const unavailable = () => ({ state: "unavailable" });
const id = (value) =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_/-]{0,149}$/.test(value);
const ref = (value) => id(value) && /^[A-Za-z]/.test(value);
const shape = (v, keys) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).sort().join(",") === keys;
const time = (value) => Number.isSafeInteger(value) && value > 0;

export function companyInvoices(input) {
  if (!shape(input, "asOf,company,registers,stores")) return unavailable();
  const { company, stores, asOf, registers } = input;
  if (
    !id(company) ||
    !time(asOf) ||
    !Array.isArray(stores) ||
    !stores.length ||
    stores.length > 24 ||
    new Set(stores).size !== stores.length ||
    !stores.every(id) ||
    !Array.isArray(registers) ||
    registers.length !== stores.length
  )
    return unavailable();
  const remaining = new Set(stores),
    refs = new Map(),
    portions = new Set();
  const evidence = [],
    orders = [],
    own = [];
  for (const register of registers) {
    if (
      !shape(register, "asOf,company,originals,store") ||
      !remaining.delete(register.store) ||
      register.company !== company ||
      register.asOf !== asOf ||
      !Array.isArray(register.originals)
    )
      return unavailable();
    const { store } = register;
    for (const entry of register.originals) {
      if (
        !shape(entry, "createdAt,id,issuedAt,mode,order") ||
        !ref(entry.id) ||
        !id(entry.order) ||
        !["delegated", "own"].includes(entry.mode) ||
        !time(entry.issuedAt) ||
        !time(entry.createdAt) ||
        entry.issuedAt < entry.createdAt ||
        entry.issuedAt > asOf
      )
        return unavailable();
      const { id: reference, issuedAt, mode, createdAt } = entry;
      // One checkout can contain a separate portion for each shop. Original
      // references must still be unique across the complete issuer.
      const order = JSON.stringify([store, entry.order]);
      const prior = refs.get(reference);
      if (prior) {
        if (
          prior.order !== order ||
          prior.issuedAt !== issuedAt ||
          prior.mode !== mode ||
          prior.createdAt !== createdAt
        )
          return unavailable();
        continue;
      }
      if (portions.has(order)) return unavailable();
      portions.add(order);
      refs.set(reference, { store, order, issuedAt, mode, createdAt });
      if (mode === "own") {
        own.push({ store, issuedAt });
        continue;
      }
      evidence.push({ order, id: reference, issuedAt });
      orders.push({
        order,
        created: createdAt,
        issuedAt,
        route: "delegated",
        invoice: { id: reference },
      });
    }
  }
  if (remaining.size) return unavailable();
  const usage = invoiceWeeks({
    company,
    seller: company,
    asOf,
    issued: evidence,
  });
  const verified = reviewInvoiceWeeks(usage, orders);
  if (!verified) return unavailable();
  const byWeek = new Map(verified.map((w) => [w.from, w]));
  const scope = (from) => {
    if (!byWeek.has(from)) {
      const range = deliveryWeek(Date.parse(from + "T12:00Z"));
      byWeek.set(from, {
        from,
        through: range.through,
        quantity: 0,
        feeCents: 0,
        originals: [],
      });
    }
    const week = byWeek.get(from);
    if (!week.stores)
      week.stores = [...stores]
        .sort()
        .map((store) => ({ store, quantity: 0, own: 0 }));
    return week;
  };
  try {
    for (const { store, issuedAt } of own) {
      const week = scope(deliveryWeek(issuedAt).from);
      week.stores.find((s) => s.store === store).own++;
    }
    const weeks = [...byWeek.keys()]
      .sort()
      .reverse()
      .map((from) => {
        const week = scope(from);
        const totals = new Map(week.stores.map((s) => [s.store, s]));
        const originals = week.originals.map(({ id, position, rateCents }) => {
          const { store } = refs.get(id);
          totals.get(store).quantity++;
          return { store, id, position, rateCents };
        });
        return { ...week, originals };
      });
    return { state: "ready", weeks };
  } catch (error) {
    if (error instanceof RangeError) return unavailable();
    throw error;
  }
}

// Keep the absolute marginal position. The company exercise shows aggregate
// quantities for the other stores, never their original numbers in this file.
export function shopInvoiceCsv(week, store) {
  if (!id(store) || !exportableInvoiceWeek(week) || !Array.isArray(week.stores))
    return null;
  const counts = new Map();
  for (const entry of week.stores) {
    if (
      !id(entry?.store) ||
      counts.has(entry.store) ||
      !Number.isSafeInteger(entry.quantity) ||
      entry.quantity < 0
    )
      return null;
    counts.set(entry.store, entry.quantity);
  }
  if (!counts.get(store)) return null;
  const rows = [
    "simulation,week_from,week_through,position,invoice_reference,preview_cents,currency",
  ];
  for (const row of week.originals) {
    if (!counts.get(row.store)) return null;
    counts.set(row.store, counts.get(row.store) - 1);
    if (row.store === store)
      rows.push(
        [
          "BORVAT_TEST",
          week.from,
          week.through,
          row.position,
          row.id,
          row.rateCents,
          "EUR",
        ].join(","),
      );
  }
  if ([...counts.values()].some((n) => n !== 0)) return null;
  return rows.join("\r\n") + "\r\n";
}
