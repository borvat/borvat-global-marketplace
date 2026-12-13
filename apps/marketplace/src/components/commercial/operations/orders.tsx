import { useState } from "react";
import { OrderSupport } from "../shop/support";
import { NoticeStatus } from "../shop/order-service";
import { Check, PackageCheck, ReceiptText } from "lucide-react";
import type { Activity } from "../../../lib/commercial/operations";
import type { CommercialDemoAdapter } from "../../../lib/commercial/demo-adapter";
import { useShopCopy, useShopMoney, useShopDate, useShopText } from "../shop/i18n";
export type Command = (message: string, run: () => void) => void;

export function RequestList({
  orders,
  adapter,
  act,
  sellerId,
  title,
}: {
  orders: Activity["orders"];
  adapter: CommercialDemoAdapter;
  act: Command;
  sellerId?: string;
  title: string;
}) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    date = useShopDate(),
    t = useShopText();
  const [openOnly, setOpenOnly] = useState(false),
    [size, setSize] = useState(4);
  const visible = orders.filter((order) => !openOnly || order.needsAttention);
  return (
    <section className="op-panel" aria-label={title} data-testid="ops-orders">
      <header className="op-section">
        <h2>{title}</h2>
        {orders.length > 0 && (
          <label className="op-checkbox">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
            />
            {copy("Nog te verwerken")}
          </label>
        )}
      </header>
      {!visible.length && (
        <div className="op-empty">
          <ReceiptText aria-hidden size={24} />
          {copy(openOnly ? "Nog geen openstaande aanvragen." : "Nog geen demo-aanvragen.")}
        </div>
      )}
      {visible.slice(0, size).map((order) => (
        <article className="op-order" data-testid="order" key={order.id}>
          <header className="op-row">
            <h3>
              <bdi>{order.id}</bdi>
            </h3>
            <span
              className={
                "op-state " +
                (order.cancelledAt ? "draft" : order.prepared ? "published" : "review")
              }
            >
              {order.prepared && <Check size={14} aria-hidden />}
              {copy(
                order.cancelledAt
                  ? "Testbestelling geannuleerd"
                  : order.prepared
                    ? "Demo voorbereid"
                    : "Demo-aanvraag ontvangen",
              )}
            </span>
          </header>
          <time dateTime={order.createdAt}>{date.format(new Date(order.createdAt))}</time>
          <ul>
            {order.lines.map((line) => (
              <li key={line.offerId}>
                <div>
                  {line.quantity} × {copy(line.title)}
                  <small>
                    {line.variant !== "Voorbeeldvariant" && copy(line.variant) + " · "}
                    {t.perPack(line.packQuantity)} · {copy(line.sellerName)}
                    {!sellerId &&
                      !order.cancelledAt &&
                      " · " + copy(line.prepared ? "Demo voorbereid" : "Nog te verwerken")}
                  </small>
                  <small>
                    <bdi>{line.skuId}</bdi>
                  </small>
                </div>
                <bdi>{money(line.quantity * line.unitPriceCents)}</bdi>
              </li>
            ))}
          </ul>
          {order.notices.map((n) => (
            <NoticeStatus
              key={n.sellerId}
              notice={n}
              lines={order.lines}
              see={
                sellerId
                  ? () =>
                      act("Retourmelding bekeken", () => adapter.seeTestReturn(order.id, sellerId))
                  : undefined
              }
            />
          ))}
          {adapter.updateCase && (
            <OrderSupport
              role={sellerId ? "seller" : "admin"}
              lines={order.lines}
              cases={order.cases}
              submit={(offerId, input) =>
                adapter.updateCase!(order.id, offerId, sellerId ? "seller" : "admin", input)
              }
            />
          )}
          <div className="op-row">
            <b>
              {t.subtotal} ·{" "}
              <bdi>{order.cancelledAt ? <s>{money(order.cents)}</s> : money(order.cents)}</bdi>
            </b>
            {sellerId && !order.cancelledAt && !order.prepared && (
              <button
                type="button"
                className="brv-cta"
                data-testid={"prepare-" + order.id}
                onClick={() =>
                  act("Demo voorbereid", () => adapter.prepareOrder(order.id, sellerId))
                }
              >
                <PackageCheck size={17} aria-hidden />
                {copy("Markeer demo als voorbereid")}
              </button>
            )}
          </div>
        </article>
      ))}
      {visible.length > size && (
        <button type="button" className="bv-link op-more" onClick={() => setSize((v) => v + 4)}>
          {copy("Meer tonen")} ({visible.length - size})
        </button>
      )}
    </section>
  );
}

export function Overview({ activity, admin }: { activity: Activity; admin: boolean }) {
  const money = useShopMoney(),
    copy = useShopCopy(),
    { totals } = activity;
  const items = [
    [admin ? "Ter beoordeling" : "Zichtbare aanbiedingen", admin ? totals.review : totals.listed],
    ["Openstaande aanvragen", totals.open],
    ["Aantal stuks", totals.units],
    ["Artikelwaarde in de demo", money(totals.cents)],
  ] as const;
  return (
    <dl className="op-metrics" data-testid="ops-overview">
      {items.map(([name, value]) => (
        <div key={name}>
          <dt>{copy(name)}</dt>
          <dd>
            <bdi>{value}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
