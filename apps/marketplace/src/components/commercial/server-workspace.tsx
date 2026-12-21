import { PayoutPractice } from "./operations/merchant/example/practice";
import { LegalGuaranteeNotice } from "../legal-guarantee-notice";
import { OperatorReview, ReturnHandIn, type ShopReview } from "./operations/merchant/operator";
import { ReceiptReviews } from "./operations/merchant/receipt-review";
import { ProductWorkspace, Picking } from "./operations/merchant/stock";
import { readStock, type StockData } from "../../lib/commercial/merchant-stock";
import { ConnectedInvoices, DocumentReceipt } from "./operations/merchant/invoices";
import { RefreshCw, LogOut, Store } from "lucide-react";
import { workspaceView } from "../../lib/commercial/workspace-view";
import { ReceiptTrace } from "./operations/merchant/receipt-trace";
import { MerchantNav, MerchantFinance, MerchantToday } from "./operations/merchant/desk";
import { MerchantSupport } from "./operations/merchant/support";
import { QuestionInbox } from "./shop/questions";
import { useMerchant } from "./operations/merchant/format";
import { useDeskRefresh } from "./operations/merchant/use-desk-refresh";
import { fetchStatement } from "./operations/merchant/statement-reader";
import { isPagedStatement } from "../../lib/commercial/statement-pages";
import { readDesk, type DeskData, type ShopSection } from "../../lib/commercial/merchant-desk";
import { BalancePanel, type BalanceView } from "./operations/balance-panel";
import { CommandPanel, type CommandQueue } from "./operations/command-panel";
import { EarlierReturns } from "./operations/earlier-returns";
import { verifiedReturns } from "../../lib/commercial/order-summary";
import { DayPanel, type DayView } from "./operations/day-panel";
import { DeliveryReview } from "./operations/delivery-review";
import type { OperatorDelivery } from "../../lib/commercial/local-delivery";
import { stages, shipmentStatus } from "./shop/parcel-labels";
import { BuyAgain, OrderTools } from "./shop/order-tools";
import { PackageTimeline } from "./operations/package-timeline";
import { ReviewPanel } from "./operations/review-panel";
import { OrderSupport } from "./shop/support";
import { BuyerReviews } from "./shop/product-reviews";
import type { ModerationQueue } from "../../../../../packages/markets/reviews.mjs";
import { OrderFilters } from "./shop/order-filters";
import {
  initialOrders,
  orderParams,
  type OrderPage,
  type OrderResponse,
  type OrderQuery,
} from "../../lib/commercial/order-feed";
import {
  useCallback,
  useEffect,
  useState,
  useRef,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { commerceApi, type ServerOrder } from "../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate, useShopMoney, useShopText } from "./shop/i18n";
import { OrderRoute, OrderEvidence, Inspection, ProviderRefund } from "./operations/order-evidence";
import { demoMedia } from "./shop/demo-media";
import { primaryButton, ProductImage } from "./shop/shop-parts";

import { RecallPanel, ProductNotices, type ProductControl } from "./operations/recalls";
import type { MatchCard } from "./operations/catalog-matching";
import { PricePanel } from "./operations/price-panel";
import type { PriceSheet } from "../../lib/commercial/price-files";
import { ServerOffers, type OperatorOffer } from "./operations/server-offers";
import { WithdrawalPanel } from "./shop/withdrawal";
import { ReturnAction, NoticeStatus } from "./shop/order-service";
import { PaymentReviewPanel, type ReviewQueue } from "./operations/payment-review";
import { ApplicationPanel, type Application } from "./operations/application-panel";
import { YearPanel, type YearCard } from "./operations/year-panel";
import { SellerReport } from "./operations/seller-report";
import { SellerWeeklyPreview } from "./operations/seller-weekly-preview";
import { SellerCalculation } from "./operations/seller-calculation";
import { ServerStep } from "./operations/server-step";
import { OperationsHeader } from "./workspace";
import { useShop } from "./shop/shop-context";
type Session = { role: "guest" | "seller" | "admin"; seller: string | null };
function refundHeld(data: BalanceView | undefined, orderId: string) {
  if (!data) return false;
  if (data.stage === "unavailable") return true;
  return data.orderId === orderId && data.stage !== "retry";
}

function OrderCard({
  balance,
  focusReplies = false,
  order,
  caseClock,
  operator,
  reload,
  run,
}: {
  balance?: BalanceView;
  focusReplies?: boolean;
  order: ServerOrder;
  operator?: Session;
  caseClock?: string;
  reload: () => Promise<void>;
  run: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const copy = useShopCopy(),
    formatEur = useShopMoney(),
    date = useShopDate();
  const t = useShopText();
  const awaitingFunds = operator?.role === "admin" && refundHeld(balance, order.id);
  const cancelled = order.portions.every((p) =>
    ["cancelled", "reservation_rejected"].includes(p.state),
  );
  const rejected = order.portions.some((p) => p.state === "reservation_rejected");
  const waiting = order.portions.some((p) => p.state === "pending_reservation");
  const records = verifiedReturns(order);
  const review = records === null;
  const recorded =
    records !== null &&
    (records.some((r) => r.source === "accounting") ||
      order.portions.some((p) => p.state === "refund_recorded" && !p.refund));
  const returnedAmount = records?.reduce((sum, r) => sum + r.amountCents, 0) ?? 0;
  const refunded = recorded || returnedAmount > 0;
  const partial =
    returnedAmount > 0 && returnedAmount < order.totalCents && operator?.role !== "seller";
  const support = (
    <OrderSupport
      asOf={caseClock}
      focusReplies={focusReplies}
      role={operator?.role === "admin" ? "admin" : operator?.role === "seller" ? "seller" : "buyer"}
      lines={order.lines}
      cases={order.cases ?? []}
      submit={async (offerId, input) => {
        await commerceApi("orders/" + order.id + "/support", { offerId, ...input });
        await reload();
      }}
    />
  );
  return (
    <article
      className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6 [overflow-wrap:anywhere]"
      data-testid="server-order"
    >
      <div className="flex flex-wrap justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <h2 className="break-all font-mono text-sm font-semibold" data-testid="server-order-id">
            {order.id}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {date.format(new Date(order.createdAt))}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">
            {operator?.role === "seller"
              ? copy("Totale artikelwaarde")
              : refunded
                ? copy("Oorspronkelijk totaal")
                : t.total}
          </p>
          <strong data-testid="server-total">
            <bdi>{formatEur(order.totalCents)}</bdi>
          </strong>
        </div>
      </div>
      {focusReplies && support}
      <ProductNotices order={order} run={run} reload={reload} buyer={!operator} />
      <p className="my-3 rounded-md bg-muted px-3 py-2 text-sm">
        {copy("Betaling:")}{" "}
        <strong data-testid="server-payment" data-status={order.payment.status}>
          {copy(
            order.payment.expiredCharge
              ? order.payment.expiredCharge.state === "confirmed"
                ? "Late betaling terugbetaald"
                : "Late betaling in onderzoek"
              : review
                ? "Controle nodig"
                : recorded
                  ? "Testterugbetaling geboekt"
                  : partial
                    ? "Gedeeltelijk terugbetaald"
                    : order.payment.status,
          )}
        </strong>{" "}
        ·{" "}
        {order.payment.mode === "simulator-no-provider"
          ? copy("Simulator, geen betaalprovider")
          : copy("Testbetaling")}
      </p>
      {order.payment.expiredCharge && (
        <p
          role="status"
          data-testid="late-order-charge"
          data-state={order.payment.expiredCharge.state}
          className="rounded-lg bg-blue-50 p-3 text-sm text-blue-950"
        >
          <strong>{formatEur(order.payment.expiredCharge.amountCents)}</strong>
          {" · "}
          {copy(
            order.payment.expiredCharge.state === "confirmed"
              ? "De testbetaling na annulering is helemaal terugbetaald. De bestelling blijft geannuleerd."
              : "Na annulering kwam een betaalmelding binnen. We controleren de terugbetaling. Je bestelling blijft geannuleerd.",
          )}
        </p>
      )}
      {cancelled ? (
        <p role="status" className="my-3 rounded-lg bg-surface p-3 text-sm">
          {copy(
            rejected
              ? "Een reservering is geweigerd. De overige reserveringen zijn vrijgegeven."
              : "De bestelling is geannuleerd. De voorraad is vrijgegeven.",
          )}
        </p>
      ) : (
        order.cancellationRequested && (
          <p role="status" className="mb-3 rounded-md border border-amber-300 p-3 text-sm">
            {copy(
              "Annulering aangevraagd. Alleen bevestigde annuleringen zijn door het WMS vrijgegeven; een onbekende uitkomst blijft in behandeling.",
            )}
          </p>
        )
      )}
      {waiting && !order.cancellationRequested && (
        <p role="status" className="bv-notice mb-4">
          {copy("De voorraadreservering is nog niet bevestigd.")}
        </p>
      )}
      {returnedAmount > 0 && operator?.role !== "seller" && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-3 py-3 text-sm text-primary">
          {copy("Bedrag na terugbetaling")}{" "}
          <strong data-testid="remaining-paid">
            {formatEur(order.totalCents - returnedAmount)}
          </strong>
        </div>
      )}
      {recorded && !review && (
        <p role="status" className="bv-notice mb-4">
          {copy(
            "De testterugbetaling is in de boekhouding geregistreerd. Er is geen geld overgemaakt.",
          )}
        </p>
      )}
      <ul className="divide-y divide-border">
        {order.lines.map((l) => (
          <li key={l.offerId} className="flex justify-between gap-3 py-3 text-sm">
            {demoMedia(l.productId, l.skuId) && (
              <span className="block size-12 shrink-0 rounded-lg bg-surface p-1 sm:size-16">
                <ProductImage seed={l.productId} sku={l.skuId} title="" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              {l.quantity} × {copy(l.title)}
              <span className="block text-xs text-muted-foreground">
                {copy(l.sellerName)} · {l.skuId} · {t.perPack(l.packQuantity)}
              </span>
              {!operator &&
                (order.productNotices?.some((n) => n.productId === l.productId) ? (
                  <span
                    data-testid={"recalled-line-" + l.offerId}
                    className="mt-1 block text-xs font-semibold text-amber-900"
                  >
                    {copy("Teruggeroepen artikel")}
                  </span>
                ) : (
                  <BuyAgain line={l} />
                ))}
            </span>
            <span className="shrink-0">{formatEur(l.quantity * l.unitPriceCents)}</span>
          </li>
        ))}
      </ul>
      {order.shippingCents !== null && (
        <p className="text-sm text-muted-foreground" data-testid="server-breakdown">
          {t.subtotal} {formatEur(order.subtotalCents)} ·{" "}
          {order.shippingMethod === "express" ? t.express : t.standard} ({order.country}){" "}
          {formatEur(order.shippingCents)} · {copy("Testcatalogus zonder btw")}
        </p>
      )}
      <div className={"mt-4 grid gap-4 " + (order.portions.length > 1 ? "xl:grid-cols-2" : "")}>
        {order.portions.map((p) => (
          <section
            key={p.sellerId}
            data-testid={"portion-" + p.sellerId}
            data-state={p.state}
            className="min-w-0 space-y-3 rounded-lg border border-border p-4"
          >
            <h3 className="font-semibold">
              {copy(order.lines.find((l) => l.sellerId === p.sellerId)?.sellerName ?? p.sellerId)}{" "}
              {operator && (
                <span className="text-sm font-normal text-muted-foreground">
                  · {p.company} · {p.sellerId}
                </span>
              )}
            </h3>
            <p className="text-sm" data-testid="server-portion-state">
              {copy("Status:")}{" "}
              <strong>
                {copy(
                  !operator && p.shipment && ["shipped", "invoiced", "receipted"].includes(p.state)
                    ? stages[p.shipment.stage]
                    : shipmentStatus(p, !!operator),
                )}
              </strong>
            </p>
            {!operator && !order.cancellationRequested && <OrderRoute portion={p} />}
            {(p.shipment || p.dispatch) && (
              <PackageTimeline
                order={order}
                portion={p}
                buyer={!operator}
                run={run}
                reload={reload}
              />
            )}
            <WithdrawalPanel
              order={order}
              portion={p}
              run={run}
              reload={reload}
              operator={!!operator}
            />
            <EarlierReturns
              order={order}
              portion={p}
              operator={!!operator}
              run={run}
              reload={reload}
            />
            {p.returnNotice && (
              <NoticeStatus
                notice={p.returnNotice}
                lines={order.lines}
                see={
                  operator?.role === "seller"
                    ? () =>
                        void run(async () => {
                          await commerceApi(`orders/${order.id}/return-seen`, {
                            sellerId: p.sellerId,
                            round: p.returnRound,
                          });
                          await reload();
                        })
                    : undefined
                }
              />
            )}
            {p.testReturnScan && (
              <ReturnHandIn
                part={p}
                order={order.id}
                admin={operator?.role === "admin"}
                run={run}
                reload={reload}
              />
            )}
            {!operator && !p.returnReview && p.canRequestReturn && (
              <ReturnAction
                key={p.nextReturnRound ?? 1}
                sequential={p.sequentialReturns}
                limits={p.remaining}
                lines={order.lines.filter(
                  (l) =>
                    l.sellerId === p.sellerId &&
                    (!p.remaining ||
                      p.remaining.some((x) => x.offerId === l.offerId && x.units > 0)),
                )}
                submit={(offerId, units) =>
                  run(async () => {
                    await commerceApi(`orders/${order.id}/return-notice`, {
                      offerId,
                      units,
                      round: p.nextReturnRound,
                    });
                    await reload();
                  })
                }
              />
            )}
            {!p.returnReview && p.refund && (
              <ProviderRefund
                key={(p.returnRound ?? 1) + "-" + p.refund.state}
                order={order}
                portion={p}
                admin={operator?.role === "admin" && !awaitingFunds}
                run={run}
                reload={reload}
              />
            )}
            {awaitingFunds && p.refund && p.refund.state !== "confirmed" && (
              <button
                type="button"
                data-testid="balance-back"
                className="brv-cta-quiet"
                onClick={() => document.getElementById("balance-title")?.focus()}
              >
                {copy("Terug naar saldocontrole")}
              </button>
            )}
            {operator && operator.role !== "guest" && p.illustration && (
              <SellerCalculation order={order} portion={p} />
            )}
            {p.testDocuments && !p.returnReview && (
              <DocumentReceipt view={p.testDocuments} order={order} seller={p.sellerId} />
            )}
            {operator && Object.keys(p.references).length > 0 && <OrderEvidence portion={p} />}
            {operator && operator.role !== "guest" && !p.returnReview && p.inspection && (
              <Inspection
                key={p.returnRound ?? 1}
                order={order}
                portion={p}
                run={run}
                reload={reload}
              />
            )}
            {operator && operator.role !== "guest" && (
              <ServerStep
                key={JSON.stringify([
                  order.id,
                  p.sellerId,
                  p.returnRound ?? 1,
                  p.returnNotice?.offerId,
                  p.returnNotice?.requestedAt,
                  p.returnNotice?.units,
                  p.testReturnScan?.at,
                ])}
                order={order}
                portion={p}
                run={run}
                reload={reload}
              />
            )}
          </section>
        ))}
      </div>
      {!focusReplies && support}
      {!operator && order.feedback && (
        <BuyerReviews
          lines={order.lines}
          options={order.feedback}
          submit={(offerId, input) =>
            run(async () => {
              await commerceApi("orders/" + order.id + "/feedback", { offerId, ...input });
              await reload();
            })
          }
        />
      )}
      {operator?.role === "admin" &&
        !order.cancellationRequested &&
        !order.productNotices?.length &&
        (order.payment.status === "not_started" ||
          (order.payment.status === "pending" && order.payment.mode === "provider:simulated")) &&
        order.portions.every((p) => p.state === "reserved") && (
          <button
            className={primaryButton + " mt-4"}
            data-testid="simulate-payment"
            onClick={() =>
              void run(async () => {
                await commerceApi(`orders/${order.id}/payment-simulator`, {
                  eventId: order.id + "-test-payment",
                  reference: "SIMULATED-" + order.id,
                  status: "succeeded",
                });
                await reload();
              })
            }
          >
            {copy("Simuleer een testbetaling")}
          </button>
        )}
      {(!operator || operator.role === "admin") &&
        ["not_started", "failed", "cancelled"].includes(order.payment.status) &&
        order.portions.some((p) => ["reserved", "pending_reservation"].includes(p.state)) && (
          <button
            className="mt-4 rounded-md border px-4 py-2 text-sm"
            data-testid="server-cancel"
            onClick={() =>
              void run(async () => {
                await commerceApi(`orders/${order.id}/cancel`, { reason: "buyer-request" });
                await reload();
              })
            }
          >
            {copy(
              order.cancellationRequested
                ? "Annulering opnieuw controleren"
                : "Onbetaalde testorder annuleren",
            )}
          </button>
        )}
    </article>
  );
}

export function ServerOrders({ orderId }: { orderId?: string | null }) {
  const {
    adapter,
    route,
    answers: { counts, refresh },
  } = useShop();
  const copy = useShopCopy();
  const [orders, setOrders] = useState<ServerOrder[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [readUnavailable, setReadUnavailable] = useState(false),
    [busy, setBusy] = useState(false);
  const [windowPage, setWindowPage] = useState<OrderPage | null>(null);
  const inbox = useRef<HTMLFieldSetElement>(null);
  const retryQuery = useRef<OrderQuery | null>(null);
  const focusReply = useRef(false);
  const showAll = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (busy || !focusReply.current) return;
    focusReply.current = false;
    if (error || windowPage?.queue !== "reply") return;
    // The filter and test disclaimer can occupy a whole phone screen.
    // Move only for an explicit jump to replies, never while composing.
    const target =
      inbox.current?.querySelector<HTMLElement>("[data-buyer-reply]") ?? showAll.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }, [windowPage, busy, error]);
  const read = useCallback(
    async (query: OrderQuery) => {
      if (orderId)
        return { orders: [await commerceApi<ServerOrder>("orders/" + orderId)], orderPage: null };
      return commerceApi<OrderResponse>("orders?" + orderParams(query));
    },
    [orderId],
  );
  const reload = useCallback(
    async (requested?: OrderQuery) => {
      // A refused read must not silently revert the buyer's search to the
      // previous successful page; an explicit new filter still takes priority.
      const query = requested ?? retryQuery.current ?? windowPage ?? initialOrders;
      const result = await read(query).catch((cause) => {
        retryQuery.current = query;
        setReadUnavailable(true);
        throw cause;
      });
      retryQuery.current = null;
      setReadUnavailable(false);
      setOrders(result.orders);
      setWindowPage(result.orderPage);
      void refresh();
      await adapter.refreshRecalls?.(
        result.orders.flatMap((order) => order.productNotices?.map((n) => n.productId) ?? []),
      );
    },
    [read, windowPage, adapter, refresh],
  );
  useEffect(() => {
    let active = true;
    retryQuery.current = null;
    setOrders([]);
    setWindowPage(null);
    setLoading(true);
    setReadUnavailable(false);
    setError("");
    void read(initialOrders)
      .then((result) => {
        if (active) {
          setOrders(result.orders);
          setWindowPage(result.orderPage);
          const withdrawn = result.orders.flatMap(
            (order) => order.productNotices?.map((n) => n.productId) ?? [],
          );
          if (withdrawn.length) void adapter.refreshRecalls?.(withdrawn);
        }
      })
      .catch(() => {
        if (active) setReadUnavailable(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [read, adapter]);
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Laden mislukt");
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset
      ref={inbox}
      className="min-w-0 space-y-5"
      disabled={busy || loading}
      aria-busy={busy || loading}
    >
      <h1 tabIndex={-1} className="text-2xl font-bold">
        {copy(orderId ? "Opgeslagen testorder" : "Mijn bestellingen")}
      </h1>
      {!orderId && <QuestionInbox role="buyer" />}
      {!orderId && windowPage?.queue !== "reply" && !!counts?.orders && (
        <aside className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-50 p-4 text-sm text-blue-950">
          <strong role="status">
            {copy("BORVAT heeft geantwoord")} · {counts.orders}
          </strong>
          <button
            type="button"
            className="brv-cta-quiet"
            data-testid="buyer-open-answers"
            onClick={() => {
              focusReply.current = true;
              void run(() => reload({ ...initialOrders, queue: "reply" }));
            }}
          >
            {copy("Open bestellingen met een antwoord")}
          </button>
        </aside>
      )}
      {!orderId && windowPage?.queue === "reply" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-950">
          <strong role="status">
            {windowPage.total
              ? copy("BORVAT heeft geantwoord") + " · " + windowPage.total
              : copy("Je hebt alle vragen in deze selectie afgehandeld.")}
          </strong>
          <button
            type="button"
            className="brv-cta-quiet"
            data-testid="buyer-all-orders"
            ref={showAll}
            onClick={() => void run(() => reload(initialOrders))}
          >
            {copy("Terug naar alle bestellingen")}
          </button>
        </div>
      )}
      <p className="max-w-2xl text-sm text-muted-foreground">
        {copy("Een opgeslagen testbestelling bevestigt nog geen voorraad, betaling of verzending.")}
      </p>
      <button
        data-testid="buyer-refresh"
        className="brv-cta-quiet"
        onClick={() => void run(reload)}
      >
        {copy("Status vernieuwen")}
      </button>
      {loading && <p role="status">{copy("Laden…")}</p>}
      {readUnavailable ? (
        <p
          role="alert"
          data-testid="buyer-order-read-unavailable"
          className="rounded-lg border border-destructive p-3"
        >
          {copy(
            orderId
              ? "De bestelling kon niet worden geladen. Vernieuw de status."
              : "De bestellingen konden niet worden geladen. Vernieuw de status.",
          )}
        </p>
      ) : (
        error && (
          <p role="alert" className="rounded-lg border border-destructive p-3">
            {copy(error)}
          </p>
        )
      )}
      {windowPage && (!!windowPage.total || !!windowPage.number || windowPage.queue !== "all") && (
        <OrderFilters
          key={windowPage.queue + "/" + windowPage.number}
          parcels
          value={windowPage}
          onChange={(query) => void run(() => reload(query))}
        />
      )}
      {!loading &&
        !busy &&
        !error &&
        !readUnavailable &&
        orders.length === 0 &&
        (!windowPage || (!windowPage.number && windowPage.queue === "all")) && (
          <div className="space-y-2 rounded-xl border border-dashed p-8">
            <p>{copy("Nog geen bestellingen voor deze sessie.")}</p>
            <p className="text-sm text-muted-foreground" data-testid="guest-session-limit">
              {copy(
                "Open de testbestelling in de browser waarin je ze hebt geplaatst. Herstel op een ander apparaat is niet beschikbaar in deze test.",
              )}
            </p>
          </div>
        )}
      {!readUnavailable &&
        orders.map((order) => (
          <OrderCard
            key={order.id}
            order={order}
            run={run}
            reload={reload}
            focusReplies={windowPage?.queue === "reply"}
          />
        ))}
      {!readUnavailable && orderId && orders.length === 1 && orders[0].id === orderId && (
        <>
          <OrderTools order={orders[0]} />
          <LegalGuaranteeNotice country={orders[0].country} language={route.language} />
        </>
      )}
    </fieldset>
  );
}

const listenToView = (f: () => void) => workspaceView?.subscribe(f) ?? (() => {});
const viewClosed = () => workspaceView?.isClosed() ?? false;
export function ServerWorkspace() {
  const closed = useSyncExternalStore(listenToView, viewClosed, () => false);
  const { t } = useMerchant();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (closed) {
      title.current?.focus();
      return;
    }
    return workspaceView?.observe(() => commerceApi("session"));
  }, [closed]);
  // Unmount the whole former session, including order drafts, counts, modal
  // portals and refresh hooks. Continue only from a new document.
  if (!closed) return <ActiveWorkspace />;
  return (
    <div className="ops">
      <OperationsHeader />
      <main className="bv-shell" data-testid="shop-changed">
        <section className="md-paper md-reopen">
          <Store aria-hidden size={32} />
          <h1 className="md-heading" ref={title} tabIndex={-1}>
            {t("changedTitle")}
          </h1>
          <p>{t("changedReason")}</p>
          <p>{t("changedDrafts")}</p>
          <button
            type="button"
            className="md-primary"
            data-testid="shop-reopen"
            onClick={() => window.location.reload()}
          >
            <RefreshCw aria-hidden size={18} />
            {t("reopenShop")}
          </button>
        </section>
      </main>
    </div>
  );
}

function ActiveWorkspace() {
  const { t: word } = useMerchant();
  const [desk, setDesk] = useState<DeskData | null>(null);
  const [stock, setStock] = useState<StockData | null>(null);
  const [section, setSection] = useState<ShopSection>("overview");
  const [deskMissing, setDeskMissing] = useState(false);
  const [weeklyPreview, setWeeklyPreview] = useState(false);
  const visible = (item: ShopSection) => !desk || section === item;
  const copy = useShopCopy(),
    date = useShopDate();
  const { adapter } = useShop();
  const [queue, setQueue] = useState<
    | (ReviewQueue & {
        commands?: CommandQueue;
        dayCheck?: DayView;
        testBalance?: BalanceView;
        testMerchantReview?: ShopReview;
        testReceiptReviews?: unknown;
      })
    | null
  >(null);
  const [moderation, setModeration] = useState<ModerationQueue | null>(null);
  const [products, setProducts] = useState<ProductControl[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [rates, setRates] = useState<OperatorDelivery[]>([]);
  const [annual, setAnnual] = useState<YearCard[]>([]);
  const [matches, setMatches] = useState<MatchCard[]>([]);
  const [sheets, setSheets] = useState<PriceSheet[]>([]);
  const [offers, setOffers] = useState<OperatorOffer[]>([]);
  const [session, setSession] = useState<Session | null>(null),
    [orders, setOrders] = useState<ServerOrder[]>([]);
  const [sellers, setSellers] = useState<{ id: string; name: string; state: string }[]>([]),
    [audit, setAudit] = useState<
      {
        seq: number;
        actor: string;
        action: string;
        resource: string;
        at: number;
        change?: { order?: string };
      }[]
    >([]);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [readingStatement, setReadingStatement] = useState(false);
  const refreshing = useDeskRefresh(desk, section, busy, setDesk, setDeskMissing, offers, setStock);
  const checking = refreshing || readingStatement;
  const complete = !deskMissing && !checking;
  const commandPage = useRef(1);
  const currentOrders = useRef<OrderQuery>(initialOrders);
  const heading = useRef<HTMLHeadingElement>(null);
  const [windowPage, setWindowPage] = useState<OrderPage | null>(null);
  const reload = useCallback(
    async (
      reviewPage = 1,
      feedbackPage = 1,
      query: OrderQuery = currentOrders.current,
      workPage = commandPage.current,
    ) => {
      const s = await commerceApi<Session>("session");
      if (s.role === "guest") {
        setWeeklyPreview(false);
        setDesk(null);
        setStock(null);
        setDeskMissing(false);
        setSection("overview");
        setSession(s);
        setOrders([]);
        setWindowPage(null);
        currentOrders.current = initialOrders;
        commandPage.current = 1;
        setSellers([]);
        setAudit([]);
        setOffers([]);
        setSheets([]);
        setMatches([]);
        setAnnual([]);
        setRates([]);
        setApplications([]);
        setProducts([]);
        setModeration(null);
        setQueue(null);
        return;
      }
      const [list, inventory, deliveryRates, admin] = await Promise.all([
        s.role === "admin" ? null : commerceApi<OrderResponse>("orders?" + orderParams(query)),
        commerceApi<{
          offers: OperatorOffer[];
          priceSheets?: PriceSheet[];
          merchantDesk?: boolean;
          statementPages?: boolean;
          weeklyPreview?: boolean;
          matches?: MatchCard[];
          annual?: YearCard[];
          applications?: Application[];
        }>("offers"),
        commerceApi<OperatorDelivery[]>("delivery-rates"),
        s.role === "admin"
          ? commerceApi<
              ReviewQueue & {
                commands?: CommandQueue;
                dayCheck?: DayView;
                testBalance?: BalanceView;
                testMerchantReview?: ShopReview;
                testReceiptReviews?: unknown;
                moderation: ModerationQueue;
                products: ProductControl[];
                sellers: typeof sellers;
                audit: typeof audit;
              } & OrderResponse
            >(
              "admin?reviewPage=" +
                reviewPage +
                "&feedbackPage=" +
                feedbackPage +
                "&commandPage=" +
                workPage +
                "&" +
                orderParams(query),
            )
          : null,
      ]);
      let data: DeskData | null = null;
      const active = !!(s.role === "seller" && s.seller && inventory.merchantDesk);
      if (active && s.seller) {
        try {
          if (inventory.statementPages === true) {
            setReadingStatement(true);
            data = await fetchStatement(s.seller);
          } else {
            data = readDesk(await commerceApi<unknown>("merchant-desk"), s.seller);
          }
        } catch {
          // Keep order, support and catalogue work available without showing stale money.
          data = null;
        }
      }
      let supply: StockData | null = null;
      if (data) {
        try {
          supply = readStock(
            await commerceApi<unknown>("merchant-stock"),
            data.summary,
            inventory.offers,
          );
        } catch {
          // A stale or inconsistent warehouse view must not hide order and finance tools.
          supply = null;
        }
      }
      setStock(supply);
      setReadingStatement(false);
      // Preserve navigation for the same shop on a failed manual reload.
      // A stale amount stays hidden until a complete revision is verified.
      setDesk(
        (old) =>
          data ??
          (active &&
          inventory.statementPages === true &&
          old?.summary.seller === s.seller &&
          isPagedStatement(old)
            ? old
            : null),
      );
      setWeeklyPreview(s.role === "seller" && inventory.weeklyPreview === true);
      setDeskMissing(active && !data);
      setSession(s);
      const page = admin?.orderPage ?? list?.orderPage ?? null;
      setWindowPage(page);
      currentOrders.current = page ?? initialOrders;
      setOrders(admin?.orders ?? list?.orders ?? []);
      setQueue(admin);
      commandPage.current = admin?.commands?.page ?? 1;
      const labels = new Map(supply?.items.map((r) => [r.offer, r.gtin]));
      setOffers(
        supply ? inventory.offers.map((o) => ({ ...o, gtin: labels.get(o.id) })) : inventory.offers,
      );
      setSheets(inventory.priceSheets ?? []);
      setMatches(inventory.matches ?? []);
      setAnnual(inventory.annual ?? []);
      setRates(deliveryRates);
      setApplications(inventory.applications ?? []);
      setProducts(admin?.products ?? []);
      setModeration(admin?.moderation ?? null);
      setSellers(admin?.sellers ?? []);
      setAudit(admin?.audit ?? []);
    },
    [],
  );
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      // Merchant controls depend on their own response, not the buyer catalogue.
      void adapter.refresh?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Actie mislukt");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void reload().catch((e) => setError(e.message));
  }, [reload]);
  const showOrder = (number: string) =>
    void run(async () => {
      await reload(queue?.reviewPage, moderation?.page, { ...initialOrders, number });
      setSection("orders");
      requestAnimationFrame(() => {
        heading.current?.focus();
        heading.current?.scrollIntoView({ block: "start" });
      });
    });
  const login = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void run(async () => {
      setSection("overview");
      await commerceApi("login", { email: data.get("email"), password: data.get("password") });
      await reload();
    });
  };
  return (
    <div className="ops">
      <OperationsHeader />
      <main className="bv-shell space-y-6 py-6" aria-busy={busy}>
        <fieldset className="min-w-0 space-y-5" disabled={busy}>
          <header
            className={
              desk
                ? "md-bar"
                : "flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5"
            }
          >
            <div>
              <h1 tabIndex={-1} className="mt-1 text-2xl font-bold sm:text-3xl text-primary">
                {desk ? <bdi>{desk.name}</bdi> : copy("Verkoper & beheer")}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                {desk
                  ? word("test")
                  : copy(
                      "Testserver voor voorraad en boekhouding. Betaling gesimuleerd, zonder vervoerder.",
                    )}
              </p>
            </div>
            {session && session.role !== "guest" && (
              <div className="flex items-center gap-2">
                {desk && (
                  <button
                    title={copy("Vernieuwen")}
                    aria-label={copy("Vernieuwen")}
                    data-testid="operator-refresh"
                    type="button"
                    onClick={() => void run(reload)}
                  >
                    <RefreshCw size={17} aria-hidden />
                    <span>{copy("Vernieuwen")}</span>
                  </button>
                )}
                <button
                  aria-label={copy("Uitloggen")}
                  title={copy("Uitloggen")}
                  className="rounded-md border px-4 py-2 text-sm"
                  onClick={() =>
                    void run(async () => {
                      await commerceApi("logout", {});
                      setDesk(null);
                      setStock(null);
                      setDeskMissing(false);
                      setWeeklyPreview(false);
                      setSection("overview");
                      currentOrders.current = initialOrders;
                      setWindowPage(null);
                      setOffers([]);
                      setSheets([]);
                      setMatches([]);
                      setAnnual([]);
                      setQueue(null);
                      setSession(null);
                      setOrders([]);
                      setSellers([]);
                      setAudit([]);
                    })
                  }
                >
                  {desk && <LogOut size={17} aria-hidden />}
                  <span>{copy("Uitloggen")}</span>
                </button>
              </div>
            )}
          </header>
          {checking && (
            <p
              role="status"
              className="md-paper flex items-center gap-2"
              data-testid="statement-checking"
            >
              <RefreshCw aria-hidden size={18} />
              {word("checkingStatement")}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-lg border border-destructive p-4 text-sm">
              {copy(error)}
            </p>
          )}
          {!session || session.role === "guest" ? (
            <form
              data-testid="server-login"
              onSubmit={login}
              className="mx-auto max-w-md space-y-4 rounded-xl border border-border bg-card p-6"
            >
              <h2 className="text-lg font-bold">{copy("Inloggen")}</h2>
              <label className="block text-sm">
                {copy("E-mailadres")}
                <input
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  className="mt-1 h-11 w-full rounded-md border bg-background px-3"
                />
              </label>
              <label className="block text-sm">
                {copy("Wachtwoord")}
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="mt-1 h-11 w-full rounded-md border bg-background px-3"
                />
              </label>
              <button disabled={busy} className={primaryButton + " w-full"}>
                {copy("Inloggen")}
              </button>
              <p className="text-xs text-muted-foreground">
                {copy(
                  "Alleen afzonderlijk aangemaakte testaccounts. De browser kan geen rol of bedrijf kiezen.",
                )}
              </p>
            </form>
          ) : (
            <>
              {!desk && (
                <div className="flex flex-wrap justify-between gap-3">
                  <p className="text-sm">
                    {copy("Aangemeld als")} <strong>{copy(session.role)}</strong>
                    {session.seller ? ` · ${session.seller}` : ""}
                  </p>
                  <button
                    className="rounded-md border px-4 py-2 text-sm"
                    data-testid="operator-refresh"
                    onClick={() => void run(reload)}
                  >
                    {copy("Vernieuwen")}
                  </button>
                </div>
              )}
              <MerchantSupport
                key={"private-support/" + session.role + "/" + (session.seller ?? "")}
                role={session.role}
              />
              <QuestionInbox
                key={"questions/" + session.role + "/" + (session.seller ?? "")}
                role={session.role}
              />
              {deskMissing && !checking && (
                <div
                  role="alert"
                  data-testid="statement-unavailable"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive p-4"
                >
                  <p>{word("unavailable")}</p>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground"
                    data-testid="statement-retry"
                    onClick={() => void run(reload)}
                  >
                    <RefreshCw size={17} aria-hidden />
                    {copy("Vernieuwen")}
                  </button>
                </div>
              )}
              {desk && (
                <MerchantNav
                  current={section}
                  select={(next) => {
                    if (next === "orders" && currentOrders.current.number)
                      void run(async () => {
                        await reload(1, 1, initialOrders);
                        setSection(next);
                      });
                    else setSection(next);
                  }}
                  sections={[
                    "overview",
                    "orders",
                    "picking",
                    "products",
                    "delivery",
                    "payments",
                    "invoices",
                    "simulator",
                  ]}
                />
              )}
              {desk && complete && section === "overview" && (
                <MerchantToday
                  key={"today/" + desk.summary.seller}
                  data={desk}
                  showOrder={showOrder}
                  details={() => setSection("payments")}
                />
              )}
              {desk && section === "simulator" && (
                <PayoutPractice key={"simulator/" + desk.summary.seller} />
              )}
              {desk && section === "picking" && (
                <Picking stock={stock} offers={offers} showOrder={showOrder} />
              )}
              {desk && section === "invoices" && (
                <ConnectedInvoices
                  key={"invoices/" + desk.summary.seller + "/" + desk.summary.asOf}
                  seller={desk.summary.seller}
                  company={desk.summary.company}
                  showOrder={showOrder}
                />
              )}
              {desk && complete && section === "payments" && (
                <MerchantFinance
                  key={"payments/" + desk.summary.seller}
                  s={desk.summary}
                  showOrder={showOrder}
                />
              )}
              {session.role === "admin" &&
                queue?.testMerchantReview &&
                queue.testReceiptReviews !== undefined && (
                  <ReceiptReviews
                    data={queue.testReceiptReviews}
                    shops={queue.testMerchantReview}
                    show={showOrder}
                    run={run}
                    reload={() => reload(queue.reviewPage, moderation?.page)}
                  />
                )}
              {session.role === "admin" && queue?.testMerchantReview && (
                <OperatorReview data={queue.testMerchantReview} show={showOrder} />
              )}
              {session.role === "admin" && queue?.testBalance && (
                <BalancePanel
                  data={queue.testBalance}
                  run={run}
                  reload={() => reload(queue.reviewPage, moderation?.page)}
                  showOrder={showOrder}
                />
              )}
              {session.role === "admin" && queue?.dayCheck && (
                <DayPanel
                  data={queue.dayCheck}
                  run={run}
                  reload={() => reload(queue.reviewPage, moderation?.page)}
                  showOrder={showOrder}
                />
              )}
              {session.role === "admin" && queue?.commands && (
                <CommandPanel
                  queue={queue.commands}
                  run={run}
                  reload={(n) =>
                    reload(queue.reviewPage, moderation?.page, currentOrders.current, n)
                  }
                  showOrder={showOrder}
                />
              )}
              {applications.map((row) => (
                <ApplicationPanel
                  key={row.seller + "-" + row.version}
                  row={row}
                  admin={session.role === "admin"}
                  run={run}
                  reload={reload}
                />
              ))}
              {session.role === "admin" && (
                <section className="space-y-3 rounded-xl border bg-card p-5">
                  <h2 className="text-lg font-bold">{copy("Verkopers beoordelen")}</h2>
                  <button
                    disabled={busy}
                    className="rounded-md border px-3 py-2 text-sm"
                    onClick={() =>
                      void run(async () => {
                        await commerceApi("admin/expire-reservations", {});
                        await reload();
                      })
                    }
                  >
                    {copy("Verlopen onbetaalde testreserveringen vrijgeven")}
                  </button>
                  {sellers
                    .filter(
                      (s) =>
                        !applications.some(
                          (row) => row.seller === s.id && row.state !== "accepted",
                        ),
                    )
                    .map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-3 border-t py-3"
                      >
                        <span className="text-sm">
                          {copy(s.name)} · {copy(s.state)}
                        </span>
                        <button
                          disabled={busy}
                          data-testid={"seller-review-" + s.id}
                          className="rounded-md border px-3 py-2 text-sm"
                          onClick={() =>
                            void run(async () => {
                              await commerceApi("admin/sellers", {
                                seller: s.id,
                                state: s.state === "approved" ? "suspended" : "approved",
                              });
                              await reload();
                            })
                          }
                        >
                          {copy(s.state === "approved" ? "Opschorten" : "Goedkeuren")}
                        </button>
                      </div>
                    ))}
                </section>
              )}
              {session.role === "admin" && queue && (
                <PaymentReviewPanel queue={queue} run={run} reload={reload} />
              )}
              {session.role === "admin" && moderation && (
                <ReviewPanel
                  queue={moderation}
                  busy={busy}
                  page={(n) => void run(() => reload(queue?.reviewPage, n))}
                  decide={(review, decision) =>
                    run(async () => {
                      await commerceApi("admin/feedback", {
                        id: review.id,
                        status: review.status,
                        decision,
                      });
                      await reload(queue?.reviewPage, moderation.page);
                    })
                  }
                />
              )}
              {session.role === "admin" && products.length > 0 && (
                <RecallPanel products={products} run={run} reload={reload} busy={busy} />
              )}
              {annual.length > 0 && (
                <YearPanel
                  busy={busy}
                  key={"annual/" + session.role + "/" + (session.seller ?? "")}
                  rows={annual}
                />
              )}
              {weeklyPreview &&
                session.role === "seller" &&
                session.seller &&
                visible("payments") && (
                  <SellerWeeklyPreview
                    key={"weekly-preview/" + session.seller}
                    seller={session.seller}
                    version={orders}
                  />
                )}
              {visible("payments") && (
                <SellerReport
                  key={"report/" + session.role + "/" + (session.seller ?? "")}
                  admin={session.role === "admin"}
                  shops={
                    session.role === "admin"
                      ? sellers
                      : session.seller
                        ? [{ id: session.seller, name: session.seller }]
                        : []
                  }
                  version={orders}
                  busy={busy}
                  showOrder={showOrder}
                />
              )}
              {visible("delivery") && (
                <DeliveryReview
                  rows={rates}
                  admin={session.role === "admin"}
                  busy={busy}
                  submit={(command) =>
                    void run(async () => {
                      try {
                        await commerceApi("delivery-rates", command);
                      } finally {
                        await reload();
                      }
                    })
                  }
                />
              )}
              {visible("products") && (
                <ProductWorkspace
                  key={"products/" + session.seller}
                  active={!!desk}
                  offers={offers}
                  stock={stock}
                  prices={
                    <PricePanel
                      sheets={sheets}
                      offers={offers}
                      admin={session.role === "admin"}
                      submit={(input) =>
                        void run(async () => {
                          try {
                            await commerceApi("offers/prices", input);
                          } finally {
                            await reload();
                          }
                        })
                      }
                    />
                  }
                  catalog={
                    <ServerOffers
                      matches={matches}
                      pending={sheets
                        .filter((s) => s.action === "propose")
                        .flatMap((s) => s.lines.map((l) => l.offerId))}
                      offers={offers}
                      admin={session.role === "admin"}
                      busy={busy}
                      run={run}
                      reload={reload}
                    />
                  }
                />
              )}
              {visible("orders") && (
                <section className="space-y-4">
                  <h2
                    className="text-xl font-bold"
                    ref={heading}
                    tabIndex={-1}
                    data-testid="staff-orders-heading"
                  >
                    {copy("Mijn bestellingen")} · {windowPage?.total ?? orders.length}
                  </h2>
                  {windowPage &&
                    (!!windowPage.total || !!windowPage.number || windowPage.queue !== "all") && (
                      <OrderFilters
                        parcels
                        key={windowPage.queue + "/" + windowPage.number}
                        value={windowPage}
                        onChange={(query) =>
                          void run(() => reload(queue?.reviewPage, moderation?.page, query))
                        }
                      />
                    )}
                  {!orders.length && !windowPage?.number && windowPage?.queue === "all" && (
                    <p className="rounded-xl border border-dashed p-8 text-sm text-muted-foreground">
                      {copy("Nog geen orders binnen je bevoegdheid.")}
                    </p>
                  )}
                  {desk && complete && windowPage?.number && orders.length === 1 && (
                    <ReceiptTrace s={desk.summary} order={orders[0].id} />
                  )}
                  {orders.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      operator={session}
                      balance={queue?.testBalance}
                      caseClock={windowPage?.replies?.asOf}
                      reload={reload}
                      run={run}
                    />
                  ))}
                </section>
              )}
              {session.role === "admin" && (
                <section className="rounded-xl border bg-card p-5">
                  <h2 className="mb-3 text-lg font-bold">{copy("Audit · laatste 100 acties")}</h2>
                  <ul className="divide-y">
                    {audit.map((event) => (
                      <li key={event.seq} className="break-words py-2 text-xs">
                        <time dateTime={new Date(event.at).toISOString()}>
                          {date.format(new Date(event.at))}
                        </time>{" "}
                        · <strong>{copy(event.action)}</strong> · {event.actor}
                        <span className="block break-all text-muted-foreground">
                          {["command-check", "command-result"].includes(event.action)
                            ? event.change?.order
                            : event.resource}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </fieldset>
      </main>
    </div>
  );
}
