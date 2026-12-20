import { useEffect, useState } from "react";
import { CalendarDays, Clock3 } from "lucide-react";
import { shopDay } from "../../../packages/markets/settlement.mjs";
import { cutoff, goods, available, returnBacklog } from "./workflows.mjs";
import { flaggedReturns } from "./return-checks.mjs";
import {
  Badge,
  Button,
  Card,
  Icon,
  Metric,
  ProductTitle,
  TextMoney,
  useDesk,
  Blank,
} from "./ui.jsx";

function Timer() {
  const { now, t } = useDesk();
  const [stamp, set] = useState(now);
  useEffect(() => {
    const tick = setInterval(() => set(now()), 1000);
    return () => clearInterval(tick);
  }, [now]);
  const remaining = Math.max(0, Math.floor((cutoff - stamp) / 1000));
  const digits = [
    Math.floor(remaining / 3600),
    Math.floor(remaining / 60) % 60,
    remaining % 60,
  ];
  return (
    <div className="timer">
      <span>
        <Clock3 size={15} aria-hidden />
        {t(remaining ? "beforeCutoff" : "late")} · <bdi>16:00</bdi>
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
  const alertCount = flaggedReturns(s).size;
  const sales = recent.reduce((n, o) => n + goods(o), 0);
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
  const priority = [
    [
      "orders",
      "orders",
      "readyToday",
      today.length,
      () => go("orders", { key: "today", tab: "all" }),
    ],
    [
      "support",
      "support",
      "pendingResponse",
      counts.support,
      () => go("support", { key: "waitingSeller" }),
    ],
    [
      "returns",
      "returns",
      "inspection",
      s.returns.filter((r) => r.status === "received" && !r.inspected).length,
      () => go("returns", { key: "received" }),
    ],
    [
      "packChecks",
      "products",
      "pendingChecks",
      s.returns.filter((r) => returnBacklog(s, r).length).length,
      () => go("returns", { key: "pendingChecks" }),
    ],
    [
      "invoices",
      "invoices",
      "newRequests",
      counts.invoices,
      () => go("invoices", { tab: "newRequests" }),
    ],
    [
      "products",
      "products",
      "lowStock",
      s.preferences.warnings
        ? s.products.filter((p) => p.state === "live" && available(s, p) <= 5)
            .length
        : 0,
      () => go("products", { key: "lowStock" }),
    ],
    [
      "register",
      "register",
      "remainingSteps",
      counts.register,
      () => go("register"),
    ],
  ].filter((row) => row[3] > 0);
  return (
    <>
      {alertCount > 0 && (
        <Button
          variant="danger"
          icon="warning"
          tail
          data-testid="return-alert"
          data-cases={alertCount}
          onClick={() => go("returns", { key: "packAlerts" })}
        >
          {t("packAlerts")} ({alertCount}) · {t("isolatePack")}
        </Button>
      )}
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
            {t("readyToday")}
          </div>
          <p>{today.length ? t("handoverTip") : t("readyAll")}</p>
          <div className="actions">
            <Button
              data-testid="prepare"
              icon="orders"
              variant="primary"
              onClick={() =>
                go("orders", {
                  tab: "all",
                  key: today.length ? "today" : "all",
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
          name={t("returns")}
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
          <div className="links priority">
            {priority.map(([id, icon, label, count, click]) => (
              <button
                key={id}
                data-testid={id === "packChecks" ? "today-checks" : undefined}
                type="button"
                onClick={click}
              >
                <span
                  className={"mark " + (id === "orders" ? "amber" : "blue")}
                >
                  <Icon name={icon} size={19} />
                </span>
                <span className="line">
                  <b>{t(label)}</b>
                  <small>{id === "orders" ? t("pickToday") : t(id)}</small>
                </span>
                <span className="number">{count}</span>
                <Icon name="forward" size={16} />
              </button>
            ))}
          </div>
          {!priority.length && <Blank text={t("tasksDone")} />}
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
