// Read-only projection in the isolated lab. Page boundaries never reset a
// weekly allowance. Every response is still authorized inside a transaction.
import { createHash } from "node:crypto";
import { fail } from "./commerce-errors.mjs";
import { deliveryWeek } from "../markets/settlement.mjs";
import {
  invoicePageScope as scope,
  invoicePageSize,
  invoiceExportSize,
  reviewInvoiceWeeks,
  exportableInvoiceWeek,
  unresolvedUsage,
} from "../markets/invoice-usage.mjs";

const invalid = () => fail("INVALID_INVOICE_PAGE", 422);
const changed = () => fail("INVOICE_REGISTER_CHANGED", 409);

function windowInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) invalid();
  const { action, revision, offset, week, query, paidOnly } = body;
  const keys =
    action === "documents"
      ? ["action", "offset", "query", "revision"]
      : action === "originals"
        ? ["action", "offset", "paidOnly", "query", "revision", "week"]
        : action === "csv"
          ? ["action", "offset", "revision", "week"]
          : null;
  if (
    !keys ||
    keys.length !== Object.keys(body).length ||
    keys.some((k) => !Object.hasOwn(body, k)) ||
    typeof revision !== "string" ||
    !/^[a-f0-9]{64}$/.test(revision) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    (action !== "documents" &&
      (typeof week !== "string" || !/^\d{4}-\d\d-\d\d$/.test(week))) ||
    (action === "originals" && typeof paidOnly !== "boolean") ||
    (action !== "csv" && (typeof query !== "string" || query.length > 150))
  )
    invalid();
  const limit = action === "csv" ? invoiceExportSize : invoicePageSize;
  if (offset % limit) invalid();
  return {
    action,
    revision,
    offset,
    week,
    query: query?.trim().toLowerCase(),
    paidOnly,
    limit,
  };
}

function prepare(register) {
  const { orders, ...info } = register;
  const weeks = reviewInvoiceWeeks(info.usage, orders);
  if (!weeks) {
    info.usage = unresolvedUsage();
    for (const order of orders) delete order.issuedAt;
  }
  // Digest only this seller's projection. Unrelated shop activity neither
  // discloses a global change counter nor breaks another shop's download.
  const hash = createHash("sha256").update(JSON.stringify(info));
  for (const order of orders) hash.update("\n").update(JSON.stringify(order));
  const revision = hash.digest("hex");
  const page = {
    scope,
    revision,
    total: orders.length,
    exportWeeks: (weeks ?? []).filter(exportableInvoiceWeek).map((w) => w.from),
  };
  return { orders, info, weeks, page };
}

function select(model, input) {
  const { action, revision, offset, query, paidOnly, week, limit } = input;
  if (revision !== model.page.revision) changed();
  const matches = (text) => text?.toLowerCase().includes(query);
  let rows;
  if (action === "documents") {
    rows = query
      ? model.orders.filter(
          (o) =>
            matches(o.order) ||
            matches(o.invoice?.id) ||
            o.credits?.some((c) => matches(c.id)),
        )
      : model.orders;
  } else {
    const target = model.weeks?.find((w) => w.from === week);
    if (!target || !target.quantity) invalid();
    if (action === "csv" && !model.page.exportWeeks.includes(week)) invalid();
    rows = target.originals;
    if (paidOnly || query)
      rows = rows.filter(
        (o) =>
          (!paidOnly || o.rateCents > 0) &&
          (!query || matches(o.order) || matches(o.id)),
      );
  }
  const total = rows.length;
  if (offset && offset >= total) invalid();
  const slice = rows.slice(offset, offset + limit);
  return {
    scope,
    revision,
    action,
    offset,
    ...(week ? { week } : {}),
    total,
    rows:
      action === "csv"
        ? slice.map(({ id, position, rateCents }) => ({
            id,
            position,
            rateCents,
          }))
        : slice,
  };
}

export function registerPages(store, shop, load) {
  // At most one private projection per lab. total_changes catches our
  // connection, data_version catches other SQLite connections. The calendar
  // changes even when nobody writes. No auth decisions are cached.
  const local = store.db.prepare("SELECT total_changes() AS n");
  const external = store.db.prepare("PRAGMA data_version");
  let last;
  function projection(row) {
    const at = store.now(),
      week = deliveryWeek(at).from;
    const writes = local.get().n,
      version = external.get().data_version;
    if (
      last &&
      last.seller === row.id &&
      last.company === row.company &&
      last.week === week &&
      at >= last.at &&
      last.writes === writes &&
      last.version === version
    )
      return last.model;
    last = undefined;
    const model = prepare(load(row, at));
    if (model.weeks)
      last = {
        seller: row.id,
        company: row.company,
        week,
        at,
        writes,
        version,
        model,
      };
    return model;
  }
  function read(token, fn) {
    return store.tx(() => structuredClone(fn(shop(token))));
  }
  return {
    overview(token) {
      return read(token, (row) => {
        const { orders, info, page } = projection(row);
        return {
          ...info,
          orders: orders.slice(0, invoicePageSize),
          ...(page.total > invoicePageSize ? { page } : {}),
        };
      });
    },
    page(token, body) {
      return read(token, (row) => {
        const input = windowInput(body);
        return select(projection(row), input);
      });
    },
  };
}
