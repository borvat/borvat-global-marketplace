/** A service-case event is not a stock movement, carrier claim, credit or refund. */
import { advance } from "../markets/support.mjs";
import { fail } from "./commerce-errors.mjs";
export const supportTables = `
 CREATE TABLE IF NOT EXISTS support_events(
  order_id TEXT NOT NULL,offer_id TEXT NOT NULL,seller TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version>0),topic TEXT NOT NULL,
  state TEXT NOT NULL,due_at TEXT,actor TEXT REFERENCES users(id),
  role TEXT NOT NULL,action TEXT NOT NULL,language TEXT NOT NULL,
  message TEXT NOT NULL,created TEXT NOT NULL,
  PRIMARY KEY(order_id,offer_id,version),
  FOREIGN KEY(order_id,seller) REFERENCES portions(order_id,seller));
 CREATE INDEX IF NOT EXISTS support_by_seller ON support_events(seller,order_id,version);
`;
export function casesForOrder(db, orderId, scope) {
  const rows = db
    .prepare(
      `SELECT order_id,offer_id,seller,version,topic,state,due_at,role,action,language,message,created
 FROM support_events WHERE order_id=? AND (? IS NULL OR seller=?) ORDER BY offer_id,version`,
    )
    .all(orderId, scope, scope);
  const items = new Map();
  for (const row of rows) {
    const item = items.get(row.offer_id) ?? {
      orderId,
      offerId: row.offer_id,
      sellerId: row.seller,
      topic: row.topic,
      events: [],
    };
    item.state = row.state;
    item.dueAt = row.due_at;
    item.events.push({
      action: row.action,
      role: row.role,
      message: row.message,
      language: row.language,
      at: row.created,
    });
    items.set(row.offer_id, item);
  }
  return [...items.values()];
}
export function updateCase(store, token, orderId, input) {
  return store.tx(() => {
    const user = store.require(token);
    const role = user.role === "guest" ? "buyer" : user.role;
    const order = store.order(token, orderId);
    const line = order.lines.find((l) => l.offerId === input?.offerId);
    if (!line) fail("NOT_FOUND", 404);
    if (
      role === "seller" &&
      (user.seller !== line.sellerId ||
        store.db
          .prepare("SELECT state FROM sellers WHERE id=?")
          .get(user.seller)?.state !== "approved")
    )
      fail("FORBIDDEN", 403);
    if (role === "admin" && user.seller === line.sellerId)
      fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    const current = order.cases.find((row) => row.offerId === line.offerId);
    if (role === "admin" && ["confirm", "revise"].includes(input.action)) {
      const reviewer = store.db
        .prepare(
          "SELECT actor FROM support_events WHERE order_id=? AND offer_id=? AND action IN ('accept','decline')",
        )
        .get(orderId, line.offerId);
      if (reviewer?.actor === user.user)
        fail("INDEPENDENT_REVIEW_REQUIRED", 403);
    }
    const result = advance(
      current,
      role,
      input,
      new Date(store.now()).toISOString(),
    );
    if (result.error)
      fail(result.error, result.error === "INVALID_CASE" ? 422 : 409);
    const { thread, replay } = result;
    if (!replay) {
      const e = thread.events.at(-1),
        version = thread.events.length;
      store.db
        .prepare(
          `INSERT INTO support_events(order_id,offer_id,seller,version,topic,state,due_at,actor,role,action,language,message,created)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          orderId,
          line.offerId,
          line.sellerId,
          version,
          thread.topic,
          thread.state,
          thread.dueAt,
          user.user ?? null,
          role,
          e.action,
          e.language,
          e.message,
          e.at,
        );
      store.audit(user.user ?? "buyer", "support-event", orderId, {
        offerId: line.offerId,
        seller: line.sellerId,
        action: e.action,
        state: thread.state,
        version,
      });
    }
    return {
      ...thread,
      orderId,
      offerId: line.offerId,
      sellerId: line.sellerId,
    };
  });
}
