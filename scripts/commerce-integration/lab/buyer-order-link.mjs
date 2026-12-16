/** Local proof only. This synthetic SQLite link adds a minimal read-only view;
 * it does not transfer an order, change a session, or authorize payments. */
import { CommerceStore } from "../../../packages/commerce-server/store.mjs";

export function buyerOrderLinkLab(store, book) {
  if (!(store instanceof CommerceStore)) throw Error("Synthetic CommerceStore required");
  // CommerceStore only opens a private, explicitly marked synthetic directory.
  // This schema is never initialized by the application or preview HTTP handler.
  store.db.exec(`CREATE TABLE IF NOT EXISTS fixture_buyer_read_links (
    order_id TEXT PRIMARY KEY REFERENCES orders(id),
    original_owner TEXT NOT NULL,
    profile TEXT NOT NULL
  ) STRICT`);
  const write = store.db.prepare(`INSERT INTO fixture_buyer_read_links
    (order_id, original_owner, profile)
    SELECT id, owner, ? FROM orders
    WHERE id=? AND owner=?
      AND (SELECT count(*) FROM fixture_buyer_read_links) < 256
    ON CONFLICT(order_id) DO NOTHING`);
  const read = store.db.prepare(`SELECT p.status FROM fixture_buyer_read_links l
    JOIN orders o ON o.id=l.order_id AND o.owner=l.original_owner
    JOIN payments p ON p.order_id=o.id
    WHERE l.order_id=? AND l.profile=?`);
  const isId = (id) => typeof id === "string" && id.length <= 160;
  return {
    link({ account, guest, orderId }) {
      const buyer = book.verifiedProfile(account);
      const principal = store.identity(guest);
      if (!buyer || principal?.role !== "guest" || !isId(orderId)) return false;
      return store.tx(() => {
        const order = store.db.prepare("SELECT owner FROM orders WHERE id=?").get(orderId);
        if (order?.owner !== principal.owner) return false;
        write.run(buyer, orderId, principal.owner);
        return !!read.get(orderId, buyer);
      });
    },
    read(account, orderId) {
      const buyer = book.verifiedProfile(account);
      if (!buyer || !isId(orderId)) return null;
      const row = read.get(orderId, buyer);
      return row ? { id: orderId, paymentStatus: row.status, simulation: true } : null;
    },
  };
}
