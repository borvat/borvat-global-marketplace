import { useState } from "react";
import { Printer } from "lucide-react";
import { previewInvoiceTiers } from "../../../packages/markets/invoice-tiers.mjs";
import { shopInvoiceCsv } from "../../../packages/markets/company-invoices.mjs";
import {
  who,
  companyShops,
  orderFor,
  invoiceFor,
  goods,
  flow,
  requested,
  experiment,
  readCount,
  ensure,
} from "./workflows.mjs";
import { matchesSample, samplePdf } from "./sample-document.mjs";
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
  Logo,
  download,
  productOf,
  Modal,
  useErrors,
  Notice,
  Badge,
  TextMoney,
} from "./ui.jsx";

function InvoicePreferences() {
  const { s, t, act, fees, amount } = useDesk();
  const week = fees.weeks?.[0],
    { error, attempt } = useErrors();
  return (
    <Card
      icon="settings"
      title={t("invoiceMode")}
      action={<State name={s.delegated ? "enabled" : "disabled"} />}
    >
      <p>{t("consentNote")}</p>
      {week && (
        <div className="facts">
          <Row label={t("company")}>{who(s.shop).entity}</Row>
          <Row label={t("issuedWeek")}>
            <bdi>
              {week.from} – {week.through}
            </bdi>
          </Row>
          <Row label={t("shareCount")}>{week.quantity}</Row>
          <Row label={t("nextOriginal")} bold>
            {amount(previewInvoiceTiers(week.quantity).nextCents)}
          </Row>
        </div>
      )}
      <small>{t("noCharge")}</small>
      {error}
      <Button
        disabled={!week && !s.delegated}
        variant={s.delegated ? "base" : "primary"}
        data-testid="delegation"
        onClick={() =>
          attempt(() => act("consent", { delegated: !s.delegated }))
        }
      >
        {t(s.delegated ? "disable" : "enable")}
      </Button>
    </Card>
  );
}

function CompanyWeek() {
  const { s, fees, t, amount, shopInfo } = useDesk();
  const [period, setPeriod] = useState("");
  if (fees.state !== "ready")
    return (
      <Card title={t("issuancePool")} icon="invoice">
        <Notice test="company-incomplete">{t("issuerPartial")}</Notice>
        <p>{t("issuedElsewhere")}</p>
        <ul className="issuer-member-list">
          {companyShops(s.shop).map((key) => (
            <li key={key}>{who(key).name}</li>
          ))}
        </ul>
      </Card>
    );
  const week = fees.weeks.find((w) => w.from === period) ?? fees.weeks[0];
  const own = week.originals.filter((row) => row.store === s.shop);
  const csv = shopInvoiceCsv(week, s.shop);
  const used = Math.min(week.quantity, 10);
  return (
    <Card
      className="issuer-card"
      title={t("issuancePool")}
      icon="invoice"
      data-testid="company-week"
      data-quantity={week.quantity}
      data-preview={week.feeCents}
    >
      <div className="issuer-heading">
        <bdi>{shopInfo.entity}</bdi>
        <Field label={t("issuedWeek")}>
          <select
            dir="ltr"
            data-testid="company-period"
            value={week.from}
            onChange={(event) => setPeriod(event.target.value)}
          >
            {fees.weeks.map((range) => (
              <option key={range.from} value={range.from}>
                {range.from} – {range.through}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="issuer-totals" aria-live="polite">
        <div>
          <span>{t("issuerReviewLabel")}</span>
          <strong>
            <TextMoney n={week.feeCents} />
          </strong>
        </div>
        <div>
          <span>{t("issuerUsage")}</span>
          <bdi dir="ltr">{used} / 10</bdi>
        </div>
        <div className="issuer-track" aria-hidden>
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} className={i < used ? "filled" : ""} />
          ))}
        </div>
      </div>
      <p>{t("issuerRule")}</p>
      <table
        className="tiers issuer-by-shop"
        aria-label={t("issuerRecordLabel")}
      >
        <thead>
          <tr>
            {["shop", "shareCount", "issuerOnly"].map((k) => (
              <th key={k} scope="col">
                {t(k)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {week.stores.map((row) => (
            <tr
              key={row.store}
              className={row.store === s.shop ? "selected" : ""}
            >
              <th scope="row">
                <bdi>{who(row.store).name}</bdi>
              </th>
              <td>{row.quantity}</td>
              <td>{row.own}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="price-study issuer-detail" key={week.from}>
        <summary data-testid="company-detail">
          {t("activeShopOnly")} ({own.length})
        </summary>
        {!own.length ? (
          <p>{t("issuerEmpty")}</p>
        ) : (
          <>
            <p>{t("issuerPositionNote")}</p>
            <table
              data-testid="company-lines"
              className="tiers"
              aria-label={t("activeShopOnly")}
            >
              <thead>
                <tr>
                  {["issuerPosition", "invoice", "estimate"].map((k) => (
                    <th key={k} scope="col">
                      {t(k)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {own.map((row) => (
                  <tr key={row.id}>
                    <td>{row.position}</td>
                    <th scope="row">
                      <bdi>{row.id}</bdi>
                    </th>
                    <td>
                      <bdi>
                        {row.rateCents ? amount(row.rateCents) : t("free")}
                      </bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {csv && (
              <Button
                data-testid="company-export"
                onClick={() =>
                  download(`BORVAT-TEST-${shopInfo.tag}-${week.from}.csv`, csv)
                }
              >
                {t("issuerExport")}
              </Button>
            )}
          </>
        )}
      </details>
    </Card>
  );
}
function InvoiceFee() {
  const { fees, t } = useDesk();
  return fees.state === "ready" ? (
    <TextMoney n={fees.weeks[0].feeCents} />
  ) : (
    <span className="unknown-fee">{t("issuerUnavailable")}</span>
  );
}

function Calculator() {
  const { fees } = useDesk();
  if (fees.state !== "ready") return null;
  const [current] = fees.weeks;
  return <WhatIf key={current.from + "/" + current.quantity} />;
}

function WhatIf() {
  const { t, fees, amount } = useDesk();
  const [input, setInput] = useState(String(fees.weeks[0].quantity));
  const quantity = readCount(input);
  const study = quantity == null ? null : previewInvoiceTiers(quantity);
  return (
    <Card title={t("costStudy")} icon="invoice">
      <Field label={t("perCompany")}>
        <input
          type="text"
          inputMode="numeric"
          data-testid="invoice-count"
          maxLength={6}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
      </Field>
      {study ? (
        <>
          <table className="tiers">
            <thead>
              <tr>
                {["band", "qty", "perOriginal", "amount"].map((k) => (
                  <th key={k}>{t(k)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {study.rows.map((row) => (
                <tr key={row.from}>
                  <th scope="row">
                    <bdi>
                      {row.from}
                      {row.through ? "–" + row.through : "+"}
                    </bdi>
                  </th>
                  <td>{row.count}</td>
                  <td>{row.rateCents ? amount(row.rateCents) : t("free")}</td>
                  <td>{amount(row.amountCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Row label={t("estimate")} bold>
            <bdi data-testid="estimated-fee" data-cents={study.feeCents}>
              {amount(study.feeCents)}
            </bdi>
          </Row>
          <small>{t("noCharge")}</small>
        </>
      ) : (
        <Notice alert>{t("error")}</Notice>
      )}
    </Card>
  );
}

export function Invoices() {
  const { s, t, open, route, fees, when, shopInfo } = useDesk();
  const [tab, setTab] = useState(route.tab || "newRequests");
  const [q, setQ] = useState("");
  const wants = requested(s);
  const present =
    tab === "newRequests"
      ? wants.map((o) => ({ order: o.id }))
      : tab === "issued"
        ? s.invoices.slice().reverse()
        : s.credits.slice().reverse();
  const rows = present.filter((row) =>
    [row.id, row.order, row.ticket, row.original].some((v) =>
      v?.toLowerCase().includes(q.trim().toLowerCase()),
    ),
  );
  return (
    <>
      <div className="metrics four">
        {[
          ["newRequests", wants.length, "invoices", "amber"],
          ["issued", s.invoices.length, "invoice", "blue"],
          ["credits", s.credits.length, "returns", "purple"],
        ].map(([key, n, icon, tone]) => (
          <Metric
            key={key}
            active={key === tab}
            name={t(key)}
            value={n}
            icon={icon}
            tone={tone}
            onClick={() => {
              setQ("");
              setTab(key);
            }}
          />
        ))}
        <Metric
          name={t("currentIssuerFee")}
          icon="finance"
          tone="green"
          value={<InvoiceFee />}
        />
      </div>
      <div className="columns billing">
        <Card
          title={t("invoices")}
          icon="invoice"
          action={<Badge>{shopInfo.entity}</Badge>}
        >
          <NavChoices
            name={t("invoices")}
            selected={tab}
            change={(k) => {
              setQ("");
              setTab(k);
            }}
            mode="tabs"
            items={[
              ["newRequests", t("newRequests"), wants.length],
              ["issued", t("issued"), s.invoices.length],
              ["credits", t("credits"), s.credits.length],
            ]}
          />
          <Query
            test="document-search"
            value={q}
            set={setQ}
            placeholder={t("number") + " · " + t("order") + " · " + t("return")}
          />
          {rows.length ? (
            <div className="rows">
              {rows.map((d) => {
                const o = orderFor(s, d.order);
                return (
                  <div key={d.order} className="row-item">
                    <div>
                      <button
                        className="plain"
                        onClick={() => open("order", { id: d.order })}
                      >
                        <bdi>{d.order}</bdi>
                      </button>
                      <small>{d.id || t("request")}</small>
                      {d.mode && (
                        <small>
                          {t(d.mode)} · {when(d.issuedAt)}
                        </small>
                      )}
                      {d.ticket && (
                        <small>
                          <bdi>{d.ticket}</bdi> · <bdi>{d.original}</bdi>
                        </small>
                      )}
                    </div>
                    <strong>
                      <TextMoney n={d.amountCents ?? goods(o)} />
                    </strong>
                    <Button
                      variant={d.id ? "small" : "primary"}
                      data-testid={(d.id ? "view-" : "issue-") + d.order}
                      onClick={() =>
                        d.id
                          ? open("document", { id: d.id })
                          : open("issue", { id: d.order })
                      }
                    >
                      {t(d.id ? "view" : "issue")}
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : (
            <Blank
              text={q ? t("none") : t("nothing")}
              reset={q ? () => setQ("") : null}
            />
          )}
        </Card>
        <div className="stack">
          <CompanyWeek key={fees.weeks?.[0]?.from} />
          <InvoicePreferences />
          <Calculator />
        </div>
      </div>
    </>
  );
}

function Issue() {
  const { s, t, fees, open, act, close, overlay, amount, shopInfo } = useDesk();
  const { id, returnId } = overlay;
  const [mode, choose] = useState(s.delegated ? "delegated" : "own"),
    [valid, setValid] = useState(false),
    [busy, setBusy] = useState(false);
  const { error, attempt, setError } = useErrors();
  const order = orderFor(s, id);
  const canIssue =
    !busy &&
    (mode === "delegated" ? s.delegated && fees.state === "ready" : valid);
  const select = async (e) => {
    setValid(false);
    setError(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      if (await matchesSample(file, s, id)) setValid(true);
      else setError("invalidDoc");
    } catch {
      setError("invalidDoc");
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    ensure(canIssue, "invalidDoc");
    const updated = act("issue", { id, mode });
    open("document", { id: invoiceFor(updated, id).id, returnId });
  };
  return (
    <Modal
      title={t("issue")}
      test="issue-modal"
      close={close}
      footer={
        <>
          <Button onClick={close}>{t("cancel")}</Button>
          <Button
            data-testid="issue-final"
            variant="primary"
            onClick={() => attempt(submit)}
            disabled={!canIssue}
          >
            {t(mode === "delegated" ? "issue" : "ownFile")}
          </Button>
        </>
      }
    >
      <Notice>
        {t("sampleDoc")} · {t("privacy")}
      </Notice>
      <ProductTitle p={productOf(s, order.sku)} />
      <div className="facts">
        <Row label={t("order")}>
          <bdi>{id}</bdi>
        </Row>
        <Row label={t("issuer")}>{shopInfo.entity}</Row>
        <Row label={t("gross")} bold>
          {amount(goods(order))}
        </Row>
      </div>
      <NavChoices
        name={t("invoiceMode")}
        selected={mode}
        change={(key) => {
          choose(key);
          setValid(false);
          setError(null);
        }}
        items={["own", "delegated"].map((k) => [k, t(k)])}
      />
      {mode === "own" ? (
        <>
          <p>{t("ownFileHelp")}</p>
          <Button
            data-testid="own-sample"
            icon="download"
            onClick={() =>
              download(id + "-TEST.pdf", samplePdf(s, id), "application/pdf")
            }
          >
            {t("download")} · PDF
          </Button>
          <Field label={t("ownFile")}>
            <input
              data-testid="own-pdf"
              disabled={busy}
              type="file"
              accept=".pdf"
              onChange={select}
            />
          </Field>
          {valid && <Notice kind="good">{t("checked")}</Notice>}
        </>
      ) : (
        <>
          <p>{t("consentNote")}</p>
          {fees.state !== "ready" ? (
            <Notice>{t("issuerPartial")}</Notice>
          ) : (
            <>
              <Row label={t("nextOriginal")} bold>
                {amount(previewInvoiceTiers(fees.weeks[0].quantity).nextCents)}
              </Row>
              {!s.delegated && (
                <Button
                  data-testid="enable-issue"
                  onClick={() =>
                    attempt(() => act("consent", { delegated: true }))
                  }
                >
                  {t("enable")} · {t("invoiceMode")}
                </Button>
              )}
            </>
          )}
          <small>{t("noCharge")}</small>
        </>
      )}
      {error}
    </Modal>
  );
}

function Document() {
  const { s, t, when, shopInfo, open, overlay, close, amount } = useDesk();
  const doc = [...s.invoices, ...s.credits].find((d) => d.id === overlay.id);
  const o = orderFor(s, doc.order);
  const ticket = doc.ticket || overlay.returnId;
  return (
    <Modal
      title={t(doc.ticket ? "credit" : "invoice")}
      close={close}
      test="document-dialog"
      footer={
        <>
          <Button onClick={close}>{t("close")}</Button>
          <Button
            variant="primary"
            data-testid="print-doc"
            onClick={() => window.print()}
          >
            <Printer size={16} aria-hidden />
            {t("print")}
          </Button>
        </>
      }
    >
      <div className="spread">
        <Logo />
        <Badge tone="amber">{t("sampleDoc")}</Badge>
      </div>
      <bdi>{doc.id}</bdi>
      <div className="facts">
        <Row label={t("issuer")}>{shopInfo.entity}</Row>
        <Row label={t("date")}>{when(doc.issuedAt)}</Row>
        {doc.mode && <Row label={t("invoiceMode")}>{t(doc.mode)}</Row>}
        <Row label={t("order")}>
          <Button variant="link" onClick={() => open("order", { id: o.id })}>
            {o.id}
          </Button>
        </Row>
        {ticket && (
          <Row label={t("return")}>
            <Button
              variant="link"
              data-testid="linked-ticket"
              onClick={() => open("ticket", { id: ticket })}
            >
              {ticket}
            </Button>
          </Row>
        )}
        {doc.original && (
          <Row label={t("original")}>
            <Button
              variant="link"
              data-testid="linked-invoice"
              onClick={() =>
                open("document", { id: doc.original, returnId: ticket })
              }
            >
              {doc.original}
            </Button>
          </Row>
        )}
      </div>
      <ProductTitle p={productOf(s, o.sku)} />
      <div className="facts">
        <Row label={t("qty")}>
          {doc.ticket ? s.returns.find((r) => r.id === ticket).qty : o.qty} ×{" "}
          {o.pack} {t("units")}
        </Row>
        <Row label={t("gross")} bold>
          <bdi>{amount(doc.ticket ? -doc.amountCents : goods(o))}</bdi>
        </Row>
      </div>
      <Notice>{t("disclaimer")}</Notice>
    </Modal>
  );
}
export function BillingModal() {
  return useDesk().overlay.kind === "issue" ? <Issue /> : <Document />;
}

function SettlementExercise() {
  const { t, date } = useDesk();
  const [status, setStatus] = useState("open"),
    [days, setDays] = useState(0);
  const result = experiment(status, days);
  return (
    <Card icon="finance" title={t("example")} data-testid="cash-demo">
      <p>{t("exampleHint")}</p>
      <Field label={t("oldTicket")}>
        <select
          data-testid="cash-status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {["none", "open", "transit", "dispute", "credited"].map((k) => (
            <option key={k} value={k}>
              {t(
                k === "none" ? "beforeTicket" : k === "open" ? "returnOpen" : k,
              )}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("day") + " " + days + " · " + date(result.date)}>
        <input
          data-testid="cash-day"
          type="range"
          min={0}
          max={21}
          step={1}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        />
      </Field>
      <div className="facts">
        <Row label={t("earnings")}>
          <TextMoney n={result.accruedCents - result.paidCents} />
        </Row>
        <Row label={t("heldCents")}>
          <TextMoney n={result.heldCents} />
        </Row>
        <Row label={t("creditedCents")}>
          <TextMoney n={result.creditedCents} />
        </Row>
        <Row label={t("payable")} bold>
          <span data-testid="cash-available" data-cents={result.upcomingCents}>
            <TextMoney n={result.upcomingCents} />
          </span>
        </Row>
      </div>
      {result.claims.length > 0 && <State name={result.claims[0].status} />}
      <small>
        {t("expires")} · {t("simulation")}
      </small>
    </Card>
  );
}

function Statement() {
  const { t, date, short, summary, open, shopInfo } = useDesk();
  const claims = summary.claims;
  const [bucket, setBucket] = useState("all");
  const seen = summary.deliveries.filter(
    (d) => bucket === "all" || bucket === d.due,
  );
  return (
    <>
      <div className="columns">
        <div className="stack">
          <Card
            title={t("settlement")}
            icon="finance"
            action={<Badge>{shopInfo.entity}</Badge>}
          >
            <Notice>{t("rule")}</Notice>
            <div className="facts">
              {[
                ["gross", summary.grossCents],
                ["commission", -summary.feeCents],
                ["heldCents", -summary.heldCents],
                ["creditedCents", -summary.creditedCents],
                ["restoredCents", summary.restoredCents],
                ["paid", -summary.paidCents],
                ["carry", summary.shortfallCents],
              ].map(([label, value]) => (
                <Row key={label} label={t(label)}>
                  <TextMoney n={value} />
                </Row>
              ))}
              {summary.blocked ? (
                <Notice alert>{t("needsAttention")}</Notice>
              ) : (
                <>
                  <Row label={t("futureWeek")}>
                    <TextMoney n={summary.laterCents} />
                  </Row>
                  <Row label={t("expected") + " · " + date(summary.next)} bold>
                    <span
                      data-testid="payable"
                      data-cents={summary.upcomingCents}
                    >
                      <TextMoney n={summary.upcomingCents} />
                    </span>
                  </Row>
                </>
              )}
            </div>
            <p>{t("feesOnly")}</p>
          </Card>
          <Card title={t("heldCents")} icon="returns">
            <div className="links">
              {claims.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => open("ticket", { id: c.id })}
                >
                  <span className="line">
                    <bdi>{c.id}</bdi>
                    <small>
                      <bdi>{c.order}</bdi>
                    </small>
                  </span>
                  <State name={c.status} />
                  <TextMoney n={c.amountCents} />
                </button>
              ))}
            </div>
          </Card>
        </div>
        <SettlementExercise />
      </div>
      <Card title={t("receipts")} icon="shipping">
        <NavChoices
          name={t("week")}
          selected={bucket}
          change={setBucket}
          items={[
            ["all", t("all"), summary.deliveries.length],
            ...summary.weeks.map((w) => [
              w.due,
              short(w.from) + " – " + short(w.through),
              w.count,
            ]),
          ]}
        />
        <table className="responsive">
          <thead>
            <tr>
              {[
                "order",
                "receipts",
                "payout",
                "gross",
                "commission",
                "net",
              ].map((k) => (
                <th key={k}>{t(k)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {seen.map((row) => (
              <tr key={row.parcel}>
                <th scope="row">
                  <Button
                    variant="link"
                    onClick={() => open("order", { id: row.order })}
                  >
                    {row.order}
                  </Button>
                </th>
                <td data-label={t("receipts")}>
                  {row.receivedAt ? short(row.receivedAt) : t("waitingProof")}
                </td>
                <td data-label={t("payout")}>
                  {row.due ? date(row.due) : "—"}
                </td>
                <td data-label={t("gross")}>
                  <TextMoney n={row.grossCents} />
                </td>
                <td data-label={t("commission")}>
                  <TextMoney n={row.feeCents} />
                </td>
                <td data-label={t("net")}>
                  <TextMoney n={row.grossCents - row.feeCents} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

export function Finance() {
  const { s, t, route, date, summary, shopInfo } = useDesk();
  const [tab, setTab] = useState(route.tab || "settlement");
  const shipping = s.orders.reduce(
    (n, o) => n + flow(s, o.id).shippingCents,
    0,
  );
  return (
    <>
      <NavChoices
        name={t("finance")}
        selected={tab}
        change={setTab}
        mode="tabs surface"
        items={["settlement", "commissions", "taxReport"].map((k) => [k, t(k)])}
      />
      <div className="metrics four">
        <Metric
          name={t("nextPayout")}
          icon="finance"
          value={
            summary.blocked ? (
              t("needsAttention")
            ) : (
              <TextMoney n={summary.upcomingCents} />
            )
          }
          meta={date(summary.next)}
        />
        <Metric
          name={t("heldCents")}
          test="held-total"
          tone="amber"
          icon="returns"
          value={<TextMoney n={summary.heldCents} />}
        />
        <Metric
          name={t("awaiting")}
          tone="purple"
          icon="shipping"
          value={<TextMoney n={summary.awaitingCents} />}
        />
        <Metric
          name={t("futureWeek")}
          tone="green"
          icon="waiting"
          value={summary.blocked ? "—" : <TextMoney n={summary.laterCents} />}
        />
      </div>
      {tab === "settlement" && <Statement />}
      {tab === "commissions" && (
        <div className="columns">
          <Card title={t("commissions")} icon="invoice">
            <Notice>{t("feesOnly")}</Notice>
            <div className="facts">
              <Row label={t("commission")}>
                <TextMoney n={summary.feeCents} />
              </Row>
              <Row label={t("restoredCents")}>
                <TextMoney n={summary.restoredCents} />
              </Row>
              <Row label={t("shipping")}>
                <TextMoney n={shipping} />
              </Row>
              <Row label={t("currentIssuerFee")}>
                <InvoiceFee />
              </Row>
            </div>
            <p>{t("dispatchHint")}</p>
            <Row label={t("reduced")}>{t("noData")}</Row>
          </Card>
          <Calculator />
        </div>
      )}
      {tab === "taxReport" && (
        <Card title={t("taxReport")} icon="register">
          <Notice>{t("taxNote")}</Notice>
          <div className="facts">
            <Row label={t("company")}>{shopInfo.entity}</Row>
            <Row label={t("issuer")}>{s.company}</Row>
            <Row label={t("issued")}>{s.invoices.length}</Row>
            <Row label={t("credits")}>{s.credits.length}</Row>
            <Row label={t("tax")}>
              <State
                name={s.registration.includes("tax") ? "review" : "incomplete"}
              />
            </Row>
          </div>
        </Card>
      )}
    </>
  );
}
