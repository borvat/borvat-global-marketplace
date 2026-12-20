import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Printer, ScanLine } from "lucide-react";
import {
  renderLabelDocument,
  renderPackingList,
} from "../../marketplace/src/lib/shipping/documents";
import { shopDay } from "../../../packages/markets/settlement.mjs";
import {
  orderFor,
  invoiceFor,
  goods,
  flow,
  pending,
  readCount,
  ensure,
  holdDeadline,
  packConditions,
  returnBacklog,
} from "./workflows.mjs";
import { ReviewedPacks, PackReview } from "./pack-review.jsx";
import { flaggedReturns } from "./return-checks.mjs";
import { pickList, checkScan } from "./picking.mjs";
import {
  useDesk,
  NavChoices,
  Button,
  Card,
  Query,
  Field,
  ProductTitle,
  State,
  Metric,
  Blank,
  Row,
  productOf,
  Modal,
  useErrors,
  Notice,
  Badge,
  TextMoney,
  atRisk,
} from "./ui.jsx";
const nextAction = {
  new: "pick",
  picked: "pack",
  packed: "label",
  labelled: "handOver",
};
const nextWord = (action) => (action === "pack" ? "packAction" : action);
const matches = (q, ...values) =>
  values.some((v) =>
    String(v || "")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
function showDocs(orders) {
  return orders.length > 0 && orders.every((o) => o.tracking);
}

export function Orders() {
  const { s, t, when, go, open, route, today, counts, active, act } = useDesk();
  const [tab, setTab] = useState(route.tab || "all"),
    [key, setKey] = useState(route.key);
  const [q, setQ] = useState(route.q);
  const [selected, select] = useState([]);
  const { error, attempt } = useErrors();
  const channels = [
    "borvat",
    "self",
    "warehouse",
    "dispatched",
    "newRequests",
    "returns",
  ];
  const grouping = (o, id) =>
    id === "all" ||
    (id === "dispatched"
      ? !pending(o)
      : id === "newRequests"
        ? o.request && !invoiceFor(s, o.id)
        : id === "returns"
          ? s.returns.some((r) => r.order === o.id)
          : pending(o) && o.channel === id);
  const condition = (o, k) =>
    k === "all" ||
    (k === "pending"
      ? pending(o)
      : k === "today"
        ? pending(o) && atRisk(s, o)
        : k === "recent"
          ? shopDay(o.createdAt) === shopDay(s.at)
          : o.stage === k);
  const scope = s.orders.filter(
    (o) => grouping(o, tab) && matches(q, o.id, o.sku, o.country, o.tracking),
  );
  const rows = scope
    .filter((o) => condition(o, key))
    .sort(
      (a, b) =>
        Number(pending(b)) - Number(pending(a)) ||
        (pending(a)
          ? a.cutoff - b.cutoff || a.createdAt - b.createdAt
          : b.createdAt - a.createdAt),
    );
  const chosen = rows.filter((o) => selected.includes(o.id));
  const action =
    chosen.length && chosen.every((o) => o.stage === chosen[0].stage)
      ? nextAction[chosen[0].stage]
      : null;
  const clear = () => {
    setQ("");
    setKey("all");
    setTab("all");
    select([]);
  };
  const move = () => {
    if (action === "pick")
      return open("pickList", { ids: selected, commit: true });
    act(action, { ids: selected });
    if (action === "label" && s.preferences.autoprint)
      open("label", { ids: selected });
    select([]);
  };
  // Never paint a batch action for the previous stage while a new selection
  // is already possible after a scan dialog closes.
  useLayoutEffect(() => {
    select([]);
  }, [s.eventLog.length]);
  return (
    <>
      <div className="metrics four">
        {[
          ["openOrders", active.length, "orders", "blue", "pending"],
          [
            today.some((o) => o.cutoff <= s.at) ? "throughToday" : "readyToday",
            today.length,
            "waiting",
            "amber",
            "today",
          ],
          [
            "dispatched",
            s.orders.length - active.length,
            "shipping",
            "green",
            "dispatched",
          ],
          ["newRequests", counts.invoices, "invoices", "purple", "newRequests"],
        ].map(([label, n, icon, tone, id]) => (
          <Metric
            name={t(label)}
            value={n}
            key={id}
            icon={icon}
            tone={tone}
            onClick={() => {
              clear();
              if (id === "newRequests") go("invoices");
              else if (id === "dispatched") setTab(id);
              else setKey(id);
            }}
          />
        ))}
      </div>
      <Card
        title={t("workQueue")}
        icon="orders"
        action={<Button onClick={clear}>{t("all")}</Button>}
      >
        <NavChoices
          name={t("channel")}
          mode="tabs"
          selected={tab}
          change={(k) => {
            clear();
            if (k === "returns") go("returns");
            else if (k === "newRequests") go("invoices");
            else setTab(k);
          }}
          items={channels.map((k) => [
            k,
            t(k),
            k === "returns"
              ? counts.returns
              : s.orders.filter((o) => grouping(o, k)).length,
          ])}
        />
        <Query
          test="order-search"
          placeholder={t("order") + " · SKU · " + t("tracking")}
          value={q}
          set={(value) => {
            select([]);
            setQ(value);
          }}
        />
        <NavChoices
          name={t("filter")}
          selected={key}
          change={(k) => {
            setKey(k);
            select([]);
          }}
          items={[
            "all",
            "today",
            "new",
            "picked",
            "packed",
            "labelled",
            "handed",
            "ready",
            "delivered",
          ]
            .map((k) => [
              k,
              t(
                k === "today" && today.some((o) => o.cutoff <= s.at)
                  ? "throughToday"
                  : k,
              ),
              scope.filter((o) => condition(o, k)).length,
            ])
            .filter(([k, , count]) => count || k === key || k === "all")}
        />
        {["recent", "pending"].includes(key) && (
          <div className="actions">
            <Badge tone="blue">
              {t(key === "recent" ? "todayOrders" : "openOrders")}
            </Badge>
            <Button variant="link" onClick={clear}>
              {t("resetFilters")}
            </Button>
          </div>
        )}
        {error}
        {rows.length > 0 ? (
          <>
            <div className="batch-bar">
              <label className="tick">
                <input
                  type="checkbox"
                  data-testid="select-all"
                  aria-label={t("selectionAll")}
                  checked={rows.length === selected.length}
                  onChange={(e) =>
                    select(e.target.checked ? rows.map((o) => o.id) : [])
                  }
                />
                {t("selection")} · {chosen.length}
              </label>
              {chosen.length > 0 && chosen.every(pending) && (
                <Button
                  variant="small"
                  onClick={() => open("pickList", { ids: selected })}
                >
                  {t("pickList")}
                </Button>
              )}
              {showDocs(chosen) && (
                <Button
                  variant="small"
                  onClick={() => open("label", { ids: selected })}
                >
                  <Printer size={16} aria-hidden />
                  {t("printGroup")}
                </Button>
              )}
              {action && (
                <Button
                  variant="primary"
                  data-testid="batch-action"
                  onClick={() => attempt(move)}
                >
                  {t(nextWord(action))} · {chosen.length}
                </Button>
              )}
              {!action && chosen.some(pending) && <small>{t("mix")}</small>}
            </div>
            <table className="responsive" data-testid="order-list">
              <thead>
                <tr>
                  {[
                    "order",
                    "product",
                    "qty",
                    "value",
                    "cutoff",
                    "status",
                    "actions",
                  ].map((k) => (
                    <th key={k}>{t(k)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr
                    key={o.id}
                    data-order={o.id}
                    className={selected.includes(o.id) ? "selected" : ""}
                  >
                    <th scope="row">
                      <label className="tick">
                        <input
                          type="checkbox"
                          aria-label={o.id}
                          checked={selected.includes(o.id)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...selected, o.id]
                                : selected.filter((id) => id !== o.id),
                            )
                          }
                        />
                        <span>
                          <bdi>{o.id}</bdi>
                          <small>
                            {o.country} · {t(o.channel)}
                          </small>
                        </span>
                      </label>
                    </th>
                    <td className="item-cell">
                      <ProductTitle p={productOf(s, o.sku)} />
                    </td>
                    <td data-label={t("qty")}>
                      {o.qty} × {o.pack}
                    </td>
                    <td data-label={t("value")}>
                      <TextMoney n={goods(o)} />
                    </td>
                    <td data-label={t("cutoff")}>
                      {pending(o) ? (
                        <Badge tone={atRisk(s, o) ? "amber" : "neutral"}>
                          {when(o.cutoff)}
                        </Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label={t("status")}>
                      <State name={o.stage} />
                    </td>
                    <td className="cell-action">
                      <Button
                        variant="small"
                        data-testid={"order-" + o.id}
                        onClick={() => open("order", { id: o.id })}
                      >
                        {t("open")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <Blank reset={clear} />
        )}
      </Card>
      <Notice>{t("dispatchHint")}</Notice>
    </>
  );
}

function OrderDetail() {
  const { s, t, when, market, overlay, close, open, act, date } = useDesk();
  const id = overlay.id,
    o = orderFor(s, id),
    p = productOf(s, o.sku),
    detail = flow(s, id);
  const next = nextAction[o.stage];
  const { error, attempt } = useErrors();
  const invoice = invoiceFor(s, id),
    ticket = s.returns.find((r) => r.order === id);
  const move = () => {
    if (next === "pick")
      return open("pickList", { ids: [id], commit: true, back: id });
    act(next, { ids: [id] });
    if (next === "label" && s.preferences.autoprint)
      open("label", { ids: [id], back: id });
  };
  return (
    <Modal
      title={t("order") + " · " + id}
      close={close}
      test="order-dialog"
      footer={
        <>
          <Button onClick={close}>{t("close")}</Button>
          {next && (
            <Button
              variant="primary"
              data-testid={"step-" + next}
              onClick={() => attempt(move)}
            >
              {t(nextWord(next))}
            </Button>
          )}
        </>
      }
    >
      <div className="spread">
        <ProductTitle p={p} />
        <State name={o.stage} />
      </div>
      <div className="facts">
        <Row label={t("product")}>
          <bdi>{p.gtin}</bdi> · {o.qty} × {o.pack} {t("units")}
        </Row>
        <Row label={t("gross")} bold>
          <TextMoney n={goods(o)} />
        </Row>
        <Row label={t("testBuyer")}>
          {market(o.country)} · {t("masked")}
        </Row>
        <Row label={t("channel")}>{t(o.channel)}</Row>
        <Row label={t("order")}>{when(o.createdAt)}</Row>
        {pending(o) && <Row label={t("cutoff")}>{when(o.cutoff)}</Row>}
        {o.tracking && (
          <Row label={t("tracking")}>
            <bdi>{o.tracking}</bdi>
          </Row>
        )}
        {o.handedAt && <Row label={t("handed")}>{when(o.handedAt)}</Row>}
        {o.readyAt && <Row label={t("ready")}>{when(o.readyAt)}</Row>}
        <Row label={t("receipts")}>
          {o.receivedAt ? when(o.receivedAt) : t("waitingProof")}
        </Row>
        <Row label={t("payout")} bold>
          <span data-testid="order-week">
            {detail.week ? date(detail.week.due) : "—"}
          </span>
        </Row>
        <Row label={t("shipping")}>
          <TextMoney n={detail.shippingCents} />
        </Row>
      </div>
      {error}
      {o.tracking && (
        <Button
          data-testid="order-label"
          onClick={() => open("label", { ids: [id], back: id })}
        >
          <Printer size={18} aria-hidden />
          {t("labels")} · {t("packingList")}
        </Button>
      )}
      {!o.handedAt && <Notice>{t("dispatchHint")}</Notice>}
      <div className="actions">
        {invoice ? (
          <Button
            icon="invoice"
            onClick={() => open("document", { id: invoice.id })}
          >
            {invoice.id}
          </Button>
        ) : o.request ? (
          <Button
            data-testid="order-invoice"
            icon="invoices"
            onClick={() => open("issue", { id })}
          >
            {t("issue")}
          </Button>
        ) : (
          <Button onClick={() => attempt(() => act("request", { id }))}>
            {t("simulation")} · {t("request")}
          </Button>
        )}
        {ticket ? (
          <Button
            icon="returns"
            onClick={() => open("ticket", { id: ticket.id })}
          >
            {ticket.id}
          </Button>
        ) : (
          o.receivedAt && (
            <Button
              data-testid="new-return"
              icon="returns"
              onClick={() => open("openReturn", { id })}
            >
              {t("openReturn")}
            </Button>
          )
        )}
      </div>
      {["handed", "ready"].includes(o.stage) && (
        <div className="test-zone stack">
          <h3>{t("simulateProof")}</h3>
          <p>{t("proofNote")}</p>
          <div className="actions">
            {(o.stage === "handed" ? ["ready", "home"] : ["collection"]).map(
              (event) => (
                <Button
                  key={event}
                  data-testid={"proof-" + event}
                  onClick={() =>
                    attempt(() => act("simulateProof", { id, event }))
                  }
                >
                  {t(event === "home" ? "homeDelivery" : event)}
                </Button>
              ),
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
function Pick() {
  const { s, t, overlay, close, act, open } = useDesk();
  const { ids, commit, back } = overlay;
  const list = useMemo(() => pickList(s, ids), [s, ids]);
  const [counts, mark] = useState({}),
    [code, scan] = useState("");
  const input = useRef();
  const { error, attempt } = useErrors();
  const complete = (item) => counts[item.key] === item.packs;
  const done = list.items.every(complete);
  const checked = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const exit = () => (back ? open("order", { id: back }) : close());
  const submit = () => {
    ensure(done, "incomplete");
    act("pick", { ids });
    exit();
  };
  const submitScan = () => {
    const matches = list.items.filter((item) =>
      checkScan(item, code.trim().toUpperCase()),
    );
    // A scan of a pack reserves no other pack and cannot choose a warehouse.
    // Use the explicit per-location manual check for ambiguous barcodes.
    ensure(matches.length === 1 && !complete(matches[0]), "wrongScan");
    const row = matches[0];
    mark({ ...counts, [row.key]: (counts[row.key] ?? 0) + 1 });
    scan("");
    input.current?.focus();
  };
  return (
    <Modal
      title={t("pickList")}
      close={exit}
      test="pick-dialog"
      footer={
        <>
          <Button onClick={() => window.print()}>
            <Printer size={16} aria-hidden />
            {t("print")}
          </Button>
          {commit ? (
            <Button
              variant="primary"
              data-testid="accept-pick"
              disabled={!done}
              onClick={() => attempt(submit)}
            >
              {t("pick")} · {list.count}
            </Button>
          ) : (
            <Button onClick={exit}>{t("close")}</Button>
          )}
        </>
      }
    >
      <p>{t("group")}</p>
      <div className="tags">
        <Badge>
          {list.count} · {t("orders")}
        </Badge>
        <Badge>
          {list.packs} · {t("packs")}
        </Badge>
        <Badge>
          {list.units} · {t("units")}
        </Badge>
      </div>
      <div className="scan no-print">
        <label className="query">
          <ScanLine aria-hidden size={18} />
          <input
            ref={input}
            value={code}
            data-testid="pick-scan"
            autoComplete="off"
            maxLength={24}
            dir="ltr"
            placeholder="GTIN / SKU"
            aria-label={t("scan")}
            onChange={(e) => scan(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.repeat &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                attempt(submitScan);
              }
            }}
          />
        </label>
        <Button onClick={() => attempt(submitScan)}>{t("check")}</Button>
      </div>
      <div role="status" data-testid="pick-progress">
        {t("checked")} · {checked} / {list.packs} {t("packs")}
      </div>
      {error}
      {list.items.map((item) => (
        <div className="facts" key={item.key}>
          <ProductTitle p={productOf(s, item.sku)} />
          <Row label={t("location")}>
            {t(item.location)} · <bdi>{item.gtin}</bdi>
          </Row>
          <Row label={t("qty")} bold>
            {item.packs} × {item.pack} · {item.units} {t("units")}
          </Row>
          {item.orders.map((o) => (
            <Row key={o.id} label={o.id}>
              {o.qty} · {t("packs")}
            </Row>
          ))}
          <label className="tick">
            <input
              type="checkbox"
              checked={complete(item)}
              onChange={(e) =>
                mark({
                  ...counts,
                  [item.key]: e.target.checked ? item.packs : 0,
                })
              }
            />
            {t("mark")} · {item.sku} ·{" "}
            <bdi>
              {counts[item.key] ?? 0} / {item.packs}
            </bdi>
          </label>
        </div>
      ))}
    </Modal>
  );
}

function ShippingDocuments() {
  const { s, t, title, overlay, close, shopInfo, open } = useDesk();
  const { ids, back } = overlay;
  const exit = () => (back ? open("order", { id: back }) : close());
  const seller = {
    storeName: shopInfo.name,
    senderAddress: "TEST DEPOT " + shopInfo.tag,
  };
  return (
    <Modal
      title={t("labels")}
      close={exit}
      test="print-labels"
      footer={
        <>
          <Button onClick={exit}>{t("back")}</Button>
          <Button
            variant="primary"
            data-testid="print"
            onClick={() => window.print()}
          >
            <Printer size={16} aria-hidden />
            {t("print")}
          </Button>
        </>
      }
    >
      <Notice>{t("invalidShip")}</Notice>
      {ids.map((id) => {
        const o = orderFor(s, id),
          p = productOf(s, o.sku);
        const request = {
          sender: seller,
          destinationCountry: o.country,
          weightGrams: o.qty * o.pack * 500,
          service: "Test / " + o.channel,
        };
        const packageInfo = {
          seller,
          orderNumber: o.id,
          items: [
            { sku: o.sku, title: title(p) + " × " + o.pack, quantity: o.qty },
          ],
        };
        // Both renderers escape every input and validate Code 39. The app supplies
        // the wordmark colours via its sheet so the CSP needs no inline style.
        const content = (
          renderLabelDocument(request, o.tracking) +
          renderPackingList(packageInfo, o.tracking)
        ).replace(/ style="[^"]*"/g, "");
        return (
          <div
            key={id}
            className="shipping-documents"
            dangerouslySetInnerHTML={{ __html: content }}
          />
        );
      })}
    </Modal>
  );
}

function caseInfo(summary, id) {
  return summary.claims.find((c) => c.id === id);
}
export function Returns() {
  const { s, t, when, summary, counts, route, open } = useDesk();
  const [key, setKey] = useState(route.key),
    [q, setQ] = useState(route.q);
  const claims = s.returns.map((r) => ({
    ...r,
    status: caseInfo(summary, r.id).status,
  }));
  const alerts = flaggedReturns(s);
  const includes = (r, k) =>
    k === "packAlerts"
      ? alerts.has(r.id)
      : k === "pendingChecks"
        ? returnBacklog(s, r).length > 0
        : k === "all" || r.status === k;
  const count = (k) => claims.filter((r) => includes(r, k)).length;
  const rows = claims.filter(
    (r) => includes(r, key) && matches(q, r.id, r.order, r.tracking),
  );
  return (
    <>
      <div className="metrics four">
        <Metric
          name={t("heldCents")}
          value={<TextMoney n={summary.heldCents} />}
          icon="finance"
          tone="amber"
        />
        <Metric
          name={t("activeReturns")}
          value={counts.returns}
          icon="returns"
          onClick={() => setKey("all")}
        />
        <Metric
          name={t("received")}
          value={count("received")}
          icon="products"
          tone="purple"
          onClick={() => setKey("received")}
        />
        <Metric
          name={t("credits")}
          value={s.credits.length}
          icon="invoice"
          tone="green"
          onClick={() => setKey("credited")}
        />
      </div>
      <Card
        title={t("returns")}
        icon="returns"
        action={
          <Button variant="primary" onClick={() => open("openReturn")}>
            {t("openReturn")}
          </Button>
        }
      >
        <Notice>{t("returnHold")}</Notice>
        <Query
          placeholder={t("return") + " · " + t("order") + " · " + t("tracking")}
          test="return-search"
          value={q}
          set={setQ}
        />
        <NavChoices
          name={t("filter")}
          selected={key}
          change={setKey}
          items={[
            "all",
            "open",
            "transit",
            "received",
            "pendingChecks",
            "packAlerts",
            "credited",
            "review",
            "dispute",
            "released",
          ]
            .map((k) => [k, t(k === "open" ? "returnOpen" : k), count(k)])
            .filter(([id, , n]) => !!n || id === key || id === "all")}
        />
        {rows.length === 0 ? (
          <Blank
            reset={() => {
              setKey("all");
              setQ("");
            }}
          />
        ) : (
          <div className="return-list">
            {rows.map((r) => (
              <article key={r.id} className="case">
                <div className="spread">
                  <bdi>{r.id}</bdi>
                  <State name={r.status} />
                </div>
                {alerts.has(r.id) && (
                  <Notice kind="danger">
                    <strong>{t("packAlerts")}</strong> · {t("isolatePack")}
                  </Notice>
                )}
                <ProductTitle
                  p={productOf(s, r.sku)}
                  caption={<bdi>{r.order}</bdi>}
                />
                <Row label={t("reason")}>
                  {t(r.reason === "size" ? "sizeReason" : r.reason)}
                </Row>
                <Row label={t("value")} bold>
                  <TextMoney n={r.amountCents} />
                </Row>
                <Row label={t("inspection")}>
                  {r.inspected
                    ? t(r.inspected === "damaged" ? "damage" : r.inspected)
                    : t("waiting")}
                </Row>
                <Row label={t("decision")}>
                  {r.decision ? t(r.decision) : t("waiting")}
                </Row>
                {r.decision && (
                  <Row label={t("packChecked")}>
                    <bdi>
                      {r.qty - returnBacklog(s, r).length}/{r.qty}
                    </bdi>
                  </Row>
                )}
                {r.status === "open" && (
                  <small>
                    {t("expires")} · {when(holdDeadline(r.openedAt))}
                  </small>
                )}
                <Button
                  data-testid={"return-" + r.id}
                  variant="solid"
                  tail
                  onClick={() => open("ticket", { id: r.id })}
                >
                  {t("open")}
                </Button>
              </article>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
function NewReturn() {
  const { s, t, overlay, close, act, open } = useDesk();
  const eligible = s.orders.filter(
    (o) => o.receivedAt && !s.returns.some((r) => r.order === o.id),
  );
  const [id, setId] = useState(overlay.id || eligible[0]?.id),
    [qty, setQty] = useState("1"),
    [reason, setReason] = useState("size");
  const order = orderFor(s, id);
  const { error, attempt } = useErrors();
  return (
    <Modal title={t("openReturn")} close={close} test="new-ticket">
      {order ? (
        <>
          <Notice>{t("returnHold")}</Notice>
          <Field label={t("order")}>
            <select
              value={id}
              onChange={(e) => {
                setId(e.target.value);
                setQty("1");
              }}
            >
              {eligible.map((o) => (
                <option key={o.id}>{o.id}</option>
              ))}
            </select>
          </Field>
          <ProductTitle p={productOf(s, order.sku)} />
          <Field label={t("packs")}>
            <select value={qty} onChange={(e) => setQty(e.target.value)}>
              {Array.from({ length: order.qty }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </Field>
          <Field label={t("reason")}>
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {["size", "damage", "wrongItem", "other"].map((k) => (
                <option key={k} value={k}>
                  {t(k === "size" ? "sizeReason" : k)}
                </option>
              ))}
            </select>
          </Field>
          <Row label={t("heldCents")} bold>
            <TextMoney n={order.priceCents * Number(qty)} />
          </Row>
          {error}
          <Button
            variant="primary"
            data-testid="open-return"
            onClick={() =>
              attempt(() => {
                const next = act("openReturn", {
                  id,
                  qty: readCount(qty),
                  reason,
                });
                open("ticket", { id: next.returns[0].id });
              })
            }
          >
            {t("openReturn")}
          </Button>
        </>
      ) : (
        <Blank text={t("waitingProof")} />
      )}
    </Modal>
  );
}

function Ticket() {
  const { s, t, when, summary, overlay, close, open, act } = useDesk();
  const id = overlay.id;
  const r = s.returns.find((x) => x.id === id);
  const order = orderFor(s, r.order);
  const original = invoiceFor(s, r.order);
  const claim = caseInfo(summary, id);
  const credit = s.credits.find((c) => c.ticket === id);
  const [condition, inspect] = useState(""),
    [choice, choose] = useState(""),
    [explanation, explain] = useState("");
  const { error, attempt } = useErrors();
  return (
    <Modal title={t("return") + " · " + id} close={close} test="ticket">
      <div className="spread">
        <ProductTitle p={productOf(s, r.sku)} />
        <State name={claim.status} />
      </div>
      <div className="facts">
        <Row label={t("order")}>
          <Button
            variant="link"
            data-testid="original-order"
            onClick={() => open("order", { id: order.id })}
          >
            {order.id}
          </Button>
        </Row>
        <Row label={t("reason")}>
          {t(r.reason === "size" ? "sizeReason" : r.reason)}
        </Row>
        <Row label={t("tracking")}>
          <bdi>{r.tracking}</bdi>
        </Row>
        <Row label={t("date")}>{when(r.openedAt)}</Row>
        <Row label={t("qty")}>
          {r.qty} × {order.pack}
        </Row>
        <Row label={t("value")} bold>
          <TextMoney n={r.amountCents} />
        </Row>
        {original && (
          <Row label={t("original")}>
            <Button
              variant="link"
              onClick={() => open("document", { id: original.id })}
            >
              {original.id}
            </Button>
          </Row>
        )}
        {r.receivedAt && <Row label={t("received")}>{when(r.receivedAt)}</Row>}
        {r.inspected && (
          <Row label={t("inspection")}>
            {t(r.inspected === "damaged" ? "damage" : r.inspected)}
          </Row>
        )}
        {r.decision && (
          <Row label={t("decision")}>
            {t(r.decision)}
            {r.explanation && " · " + t(r.explanation)}
          </Row>
        )}
      </div>
      {error}
      {r.receivedAt && <Notice>{t("quarantine")}</Notice>}
      {claim.status === "open" && (
        <p>
          {t("expires")} · {when(claim.deadline)}
        </p>
      )}
      {["open", "transit"].includes(claim.status) && (
        <div className="actions">
          {claim.status === "open" && (
            <Button
              data-testid="hand-in"
              onClick={() => attempt(() => act("inTransit", { id }))}
            >
              {t("inTransit")}
            </Button>
          )}
          <Button
            variant="primary"
            data-testid="receive"
            onClick={() => attempt(() => act("receive", { id }))}
          >
            {t("receive")}
          </Button>
        </div>
      )}
      {claim.status === "received" && !r.inspected && (
        <>
          <Field label={t("inspection")}>
            <select
              value={condition}
              data-testid="condition"
              onChange={(e) => inspect(e.target.value)}
            >
              <option value="">—</option>
              {[...packConditions, ...(r.qty > 1 ? ["mixed"] : [])].map((k) => (
                <option key={k} value={k}>
                  {t(k === "damaged" ? "damage" : k)}
                </option>
              ))}
            </select>
          </Field>
          <Button
            variant="primary"
            data-testid="inspect"
            disabled={!condition}
            onClick={() => attempt(() => act("inspect", { id, condition }))}
          >
            {t("inspect")}
          </Button>
        </>
      )}
      {claim.status === "received" && r.inspected && (
        <>
          <Field label={t("decision")}>
            <select
              data-testid="choice"
              value={choice}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">—</option>
              {["refund", "repair", "replace", "decline"].map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </Field>
          {choice && choice !== "refund" && (
            <Field label={t("reason")}>
              <select
                data-testid="explain"
                value={explanation}
                onChange={(e) => explain(e.target.value)}
              >
                <option value="">—</option>
                {["mismatch", "damage", "missing", "customerRequest"].map(
                  (k) => (
                    <option key={k} value={k}>
                      {t(k)}
                    </option>
                  ),
                )}
              </select>
            </Field>
          )}
          {choice === "refund" && !original ? (
            <>
              <Notice>{t("missingInvoice")}</Notice>
              <Button
                onClick={() => {
                  if (!order.request) act("request", { id: order.id });
                  open("issue", { id: order.id, returnId: r.id });
                }}
              >
                {t("issue")}
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              data-testid="decide"
              disabled={!choice || (choice !== "refund" && !explanation)}
              onClick={() =>
                attempt(() =>
                  act("decision", {
                    id,
                    choice,
                    explanation: choice === "refund" ? null : explanation,
                  }),
                )
              }
            >
              {t("confirm")}
            </Button>
          )}
        </>
      )}
      {["dispute", "review"].includes(claim.status) && (
        <Notice>{t("pendingReview")}</Notice>
      )}
      {credit && (
        <Button
          variant="primary"
          icon="invoice"
          data-testid="credit"
          onClick={() => open("document", { id: credit.id })}
        >
          {t("credit")} · {credit.id}
        </Button>
      )}
      <ReviewedPacks ticket={r} />
    </Modal>
  );
}
export function ShipmentModal() {
  const { overlay } = useDesk();
  const Component = {
    order: OrderDetail,
    pickList: Pick,
    label: ShippingDocuments,
    ticket: Ticket,
    reviewPack: PackReview,
    openReturn: NewReturn,
  }[overlay.kind];
  return <Component />;
}
