/** Always restrict the search before counting, filtering or loading individual records. */
import { replyPage, wasReferred } from "./support.mjs";
import { fail } from "./commerce-errors.mjs";
export const orderIndexes = `
 CREATE INDEX IF NOT EXISTS order_feed ON orders(created DESC,id DESC);
 CREATE INDEX IF NOT EXISTS own_order_feed ON orders(owner,created DESC,id DESC);
 CREATE INDEX IF NOT EXISTS seller_order_feed ON portions(seller,order_id);
`;
const awaitingBuyer = `e.state='waitingBuyer' AND e.role='admin' AND e.action='reply'
  AND e.version=(SELECT max(last.version) FROM support_events last
    WHERE last.order_id=e.order_id AND last.offer_id=e.offer_id)`;

/** Counts of actionable replies, never a read receipt. Keep the buyer's
 * navigation free of text, contact fields, order IDs and consultation events.
 * The two counters share one database snapshot, including on an old order. */
export function buyerAnswers(store, token) {
  const { owner } = store.require(token, "guest");
  return store.db
    .prepare(
      `SELECT
    (SELECT count(*) FROM orders o WHERE o.owner=? AND EXISTS(
      SELECT 1 FROM support_events e WHERE e.order_id=o.id AND ${awaitingBuyer})) AS orders,
    (SELECT count(*) FROM buyer_questions t WHERE t.owner=? AND EXISTS(
      SELECT 1 FROM question_events e WHERE e.thread=t.id
        AND e.state='waitingBuyer' AND e.role='admin' AND e.action='reply'
        AND e.version=(SELECT max(last.version) FROM question_events last WHERE last.thread=t.id))) AS questions`,
    )
    .get(owner, owner);
}
export function orderQuery(url) {
  const q = new URL(url).searchParams;
  if (!["orderPage", "orderQueue", "orderNumber"].some((key) => q.has(key)))
    return undefined;
  return {
    page: Number(q.get("orderPage") ?? 1),
    queue: q.get("orderQueue") ?? "all",
    number: (q.get("orderNumber") ?? "").trim(),
  };
}
export function orderWindow(store, token, query) {
  const principal = store.require(token);
  const { page = 1, queue = "all", number = "" } = query ?? {};
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !["all", "support", "reply", "returns", "delivery", "withdrawals"].includes(
      queue,
    ) ||
    (queue === "withdrawals" && !store.testMailbox) ||
    typeof number !== "string" ||
    !/^[a-zA-Z0-9._:-]{0,128}$/.test(number)
  )
    fail("INVALID_ORDER_FILTER", 422);
  // Older internal readers use the original 100-item window. The browser requests pages of ten.
  const size = query ? 10 : 100;
  const inbox =
    query && (queue === "all" || queue === "reply")
      ? replyPage(store, principal, number, page, size, queue === "reply")
      : null;
  if (inbox && queue === "reply")
    return {
      orderPage: {
        page: inbox.active,
        total: inbox.summary.orders,
        pages: inbox.pages,
        queue,
        number,
        replies: inbox.summary,
        ...(store.testMailbox && { withdrawals: "inbox" }),
      },
      orders: inbox.rows.map((row) => store.order(token, row.id)),
    };
  const where = [],
    args = [];
  const merchant = principal.role === "seller";
  if (merchant) {
    where.push(
      "EXISTS(SELECT 1 FROM portions p WHERE p.order_id=o.id AND p.seller=?)",
    );
    args.push(principal.seller);
  } else if (principal.role !== "admin") {
    where.push("o.owner=?");
    args.push(principal.owner);
  }
  if (number) {
    where.push("instr(upper(o.id), upper(?))>0");
    args.push(number);
  }
  if (queue === "withdrawals") {
    where.push(`EXISTS(SELECT 1 FROM withdrawals w
        WHERE w.order_id=o.id ${merchant ? " AND w.seller=?" : ""}
        ${principal.role === "guest" ? "" : " AND NOT EXISTS(SELECT 1 FROM withdrawal_acknowledgements ack WHERE ack.notice=w.id)"})`);
    if (merchant) args.push(principal.seller);
  }
  if (queue === "delivery") {
    // The newest event per parcel decides if attention is still needed.
    // A second package leaving on time must never hide the first delay.
    where.push(`EXISTS(SELECT 1 FROM parcel_events e JOIN portions p ON e.order_id=p.order_id AND e.seller=p.seller
     WHERE e.order_id=o.id ${merchant ? " AND e.seller=?" : ""}
      AND p.state NOT IN ('return_requested','returned','credited','refund_recorded')
      AND e.stage IN ('delay','attempted')
      AND e.version=(SELECT MAX(r.version) FROM parcel_events r WHERE r.parcel=e.parcel AND r.order_id=e.order_id AND r.seller=e.seller))`);
    if (merchant) args.push(principal.seller);
  }
  if (queue === "returns") {
    where.push(
      "EXISTS(SELECT 1 FROM return_notices r WHERE r.order_id=o.id" +
        (merchant ? " AND r.seller=?" : "") +
        ")",
    );
    if (merchant) args.push(principal.seller);
  }
  if (queue === "reply" || queue === "support") {
    const conditions = ["e.order_id=o.id"];
    if (merchant) {
      conditions.push("e.seller=?", wasReferred);
      args.push(principal.seller);
    } else if (principal.role === "admin" && principal.seller) {
      conditions.push("e.seller<>?");
      args.push(principal.seller);
    }
    // Staff use the scoped, deadline-ordered query above.
    if (queue === "reply") conditions.push(awaitingBuyer);
    where.push(
      "EXISTS(SELECT 1 FROM support_events e WHERE " +
        conditions.join(" AND ") +
        ")",
    );
  }
  const from =
    " FROM orders o" + (where.length ? " WHERE " + where.join(" AND ") : "");
  const total = store.db
    .prepare("SELECT count(*) AS total" + from)
    .get(...args).total;
  const pages = Math.max(1, Math.ceil(total / size));
  const active = Math.min(pages, page);
  const rows = store.db
    .prepare(
      "SELECT o.id" +
        from +
        " ORDER BY o.created DESC, o.id DESC LIMIT ? OFFSET ?",
    )
    .all(...args, size, (active - 1) * size);
  return {
    orderPage: {
      page: active,
      total,
      pages,
      ...(inbox?.summary.conversations ? { replies: inbox.summary } : {}),
      queue,
      number,
      ...(store.testMailbox && {
        withdrawals: principal.role === "guest" ? "history" : "inbox",
      }),
    },
    orders: rows.map((row) => store.order(token, row.id)),
  };
}
