/** Merchant-lab stock is a read of one company's sellable units after
 * reservations. Dispatch suggestions never allocate, pick or ship goods. */
import { fail } from "../../../packages/commerce-server/commerce-errors.mjs";
import { gtinKey } from "../../../packages/markets/gtin.mjs";
const stop = () => fail("SHOP_STOCK_UNAVAILABLE", 409);
function owner(s, token) {
  const who = s.require(token, "seller");
  const user = s.db
    .prepare("SELECT id,company,state FROM sellers WHERE id=?")
    .get(who.seller);
  if (user?.state !== "approved") fail("FORBIDDEN", 403);
  return { seller: user.id, company: user.company, actor: who.user };
}
export function readyPicks(s, token, { seller, company }, offers) {
  const open = s.db
    .prepare(
      `SELECT o.id,p.company FROM portions p JOIN orders o ON o.id=p.order_id
    WHERE p.seller=? AND p.state IN ('reserved','partially_shipped')
    ORDER BY o.created,o.id LIMIT 2001`,
    )
    .all(seller);
  if (open.length > 2000) stop();
  const picks = [];
  const attempt = s.db.prepare(
    "SELECT 1 FROM channel_commands WHERE company=? AND source='borvat-test' AND operation='pick' AND external_key=?",
  );
  for (const row of open) {
    if (row.company !== company) stop();
    const order = s.order(token, row.id);
    const [part] = order.portions;
    if (
      order.portions.length !== 1 ||
      part.sellerId !== seller ||
      part.company !== company
    )
      stop();
    if (
      order.payment.status !== "succeeded" ||
      order.cancellationRequested ||
      part.returnNotice ||
      part.withdrawals?.entries.length ||
      part.returnReview
    )
      continue;
    const d = part.dispatch;
    if (d && d.step !== "pick") continue;
    // A prior command may already have reached the warehouse while the local
    // acknowledgement is missing. Leave its existing recovery path in charge.
    const n = d?.parcel ?? 1;
    if (
      attempt.get(
        company,
        row.id + ":" + seller + ":pick" + (n > 1 ? ":" + n : ""),
      )
    )
      continue;
    const counts = d
      ? part.parcelPlans?.[d.parcels]?.[n - 1]
      : order.lines.map((l) => l.quantity);
    if (!counts || counts.length !== order.lines.length) stop();
    const group = [];
    let eligible = true;
    for (const [i, l] of order.lines.entries()) {
      const o = offers.get(l.offerId);
      if (
        !o ||
        l.sellerId !== seller ||
        l.company !== company ||
        l.skuId !== o.sku ||
        o.pack !== l.packQuantity
      )
        stop();
      const packs = counts[i];
      if (!Number.isSafeInteger(packs) || packs < 0 || packs > l.quantity)
        stop();
      if (!packs) continue;
      if (o.productIssue || !o.supported) eligible = false;
      group.push({ offer: o.id, packs });
    }
    if (!group.length) stop();
    if (eligible) picks.push({ order: row.id, parcel: n, lines: group });
  }
  return picks;
}
export async function merchantStock(s, token) {
  const { seller, company, actor } = owner(s, token);
  const receiver = s.receivers[company];
  if (!receiver?.availability) stop();
  const stock = await receiver.availability();
  return s.tx(() => {
    const fresh = owner(s, token);
    if (
      fresh.seller !== seller ||
      fresh.company !== company ||
      fresh.actor !== actor ||
      s.receivers[company] !== receiver
    )
      stop();
    const labels = s.db.prepare(
      "SELECT product,pack,gtin FROM test_trade_items WHERE sku=?",
    );
    const offers = new Map(s.operatorOffers(token).map((o) => [o.id, o]));
    const items = [];
    for (const o of offers.values()) {
      if (
        o.seller !== seller ||
        o.company !== company ||
        !Number.isSafeInteger(o.pack) ||
        o.pack < 1
      )
        stop();
      const label = labels.get(o.sku);
      if (
        label &&
        (label.pack !== o.pack ||
          label.product !== o.product ||
          gtinKey(label.gtin) !== label.gtin)
      )
        stop();
      const units = Object.hasOwn(stock, o.sku) ? stock[o.sku] : null;
      if (units !== null && (!Number.isSafeInteger(units) || units < 0)) stop();
      items.push({
        offer: o.id,
        version: o.version,
        sku: o.sku,
        pack: o.pack,
        units,
        gtin: label?.gtin ?? null,
      });
    }
    return {
      seller,
      company,
      asOf: s.now(),
      items,
      picks: readyPicks(s, token, { seller, company }, offers),
    };
  });
}
