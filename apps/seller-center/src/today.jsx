import { useEffect, useState } from "react";
import { CalendarDays, Clock3 } from "lucide-react";
import { shopDay } from "../../../packages/markets/settlement.mjs";
import { goods } from "./workflows.mjs";
import { timeLeft } from "./day-plan.mjs";
import { FirstJob, PackAlert, WorkLinks } from "./work-links.jsx";
import {
  Badge,
  Button,
  Card,
  Metric,
  ProductTitle,
  TextMoney,
  useDesk,
} from "./ui.jsx";

function Timer() {
  const {
    now,
    t,
    when,
    plan: { cutoff },
  } = useDesk();
  const [stamp, set] = useState(now);
  useEffect(() => {
    const tick = setInterval(() => set(now()), 1000);
    return () => clearInterval(tick);
  }, [now]);
  const remaining = timeLeft(cutoff, stamp);
  if (remaining === null)
    return (
      <div className="timer" data-testid="no-handover">
        <span>{t("handoverDone")}</span>
        <small>{t("clock")} · Amsterdam</small>
      </div>
    );
  const digits = [
    Math.floor(remaining / 3600),
    Math.floor(remaining / 60) % 60,
    remaining % 60,
  ];
  return (
    <div className="timer" data-testid="dispatch-time" data-cutoff={cutoff}>
      <span>
        <Clock3 size={15} aria-hidden />
        {t(remaining ? "beforeCutoff" : "late")} · <bdi>{when(cutoff)}</bdi>
      </span>
      <div role="timer" dir="ltr" aria-label={t("timer")} aria-live="off">
        {digits.map((n, i) => (
          <span key={i}>
            <strong>{String(n).padStart(2, "0")}</strong>
            <small>
              {t(["shortHours", "shortMinutes", "shortSeconds"][i])}
            </small>
          </span>
        ))}
      </div>
      <small>{t("clock")} · Amsterdam</small>
    </div>
  );
}
export function Today() {
  const { s, t, go, open, counts, summary, today, shopInfo, active, date } =
    useDesk();
  const recent = s.orders.filter((o) => shopDay(o.createdAt) === shopDay(s.at));
  const sales = recent.reduce((n, o) => n + goods(o), 0);
  const late = today.filter((o) => o.cutoff <= s.at).length;
  const items = s.products
    .map((p) => {
      const orders = recent.filter((o) => o.sku === p.sku);
      return {
        p,
        qty: orders.reduce((n, o) => n + o.qty, 0),
        total: orders.reduce((n, o) => n + goods(o), 0),
      };
    })
    .filter((row) => row.qty)
    .sort((a, b) => b.qty - a.qty || b.total - a.total);
  return (
    <>
      <PackAlert />
      <section className="hero" aria-labelledby="day-heading">
        <div className="hero-copy">
          <span className="hero-date">
            <CalendarDays size={15} aria-hidden />
            {date(s.at)} · NL · BE · DE · FR
          </span>
          <h2 id="day-heading">
            {t("greeting")}, <bdi>{shopInfo.name}</bdi>
          </h2>
          <div className="hero-count">
            <strong data-testid="today-open">{active.length}</strong>{" "}
            {t("openOrders")}
            <span> · </span>
            <strong data-testid="today-due">{today.length}</strong>{" "}
            {t(late ? "throughToday" : "readyToday")}
            {late > 0 && (
              <>
                {" "}
                <span>·</span>
                <strong data-testid="today-late">{late}</strong> {t("late")}
              </>
            )}
          </div>
          <FirstJob />
          <div className="actions">
            <Button
              data-testid="prepare"
              icon="orders"
              variant="primary"
              onClick={() =>
                go("orders", {
                  tab: "all",
                  key: today.length
                    ? "today"
                    : active.length
                      ? "pending"
                      : "all",
                })
              }
            >
              {t(active.length ? "prepare" : "orders")}
            </Button>
            <Button icon="invoices" onClick={() => go("invoices")}>
              {t("newRequests")} ({counts.invoices})
            </Button>
          </div>
        </div>
        <Timer />
      </section>
      <div className="metrics dashboard-kpi">
        <Metric
          name={t("todayOrders")}
          icon="orders"
          value={recent.length}
          meta={t("acrossMarkets")}
          onClick={() => go("orders", { tab: "all", key: "recent" })}
        />
        <Metric
          name={t("openOrders")}
          icon="products"
          tone="amber"
          value={counts.orders}
          meta={t("prepare")}
          onClick={() => go("orders", { tab: "all", key: "pending" })}
        />
        <Metric
          name={t("salesToday")}
          icon="finance"
          tone="green"
          value={<TextMoney n={sales} />}
          meta={t("gross")}
          onClick={() => go("analytics")}
        />
        <Metric
          name={t("nextPayout")}
          icon="invoice"
          tone="purple"
          value={
            summary.blocked ? (
              t("needsAttention")
            ) : (
              <TextMoney n={summary.upcomingCents} />
            )
          }
          meta={date(summary.next)}
          onClick={() => go("finance")}
        />
        <Metric
          name={t("activeReturns")}
          icon="returns"
          tone="red"
          value={counts.returns}
          meta={t("reviewNow")}
          onClick={() => go("returns")}
        />
      </div>
      <div className="columns">
        <Card
          title={t("priority")}
          icon="check"
          action={<Badge tone="blue">{t("workQueue")}</Badge>}
        >
          <WorkLinks />
        </Card>
        <Card
          title={t("yourSales")}
          icon="analytics"
          action={
            <Button variant="link" tail onClick={() => go("products")}>
              {t("showAll")}
            </Button>
          }
        >
          {!items.length && (
            <div data-testid="empty-sales" className="notice">
              {t("emptySales")}
            </div>
          )}
          <div className="links">
            {items.slice(0, 5).map(({ p, qty, total }) => (
              <button
                type="button"
                key={p.sku}
                onClick={() => open("offer", { id: p.sku })}
              >
                <ProductTitle p={p} />
                <span className="stat">
                  <strong>
                    <TextMoney n={total} />
                  </strong>
                  <small>
                    {qty} · {t("packs")}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
