import { useState } from "react";
import { Send } from "lucide-react";
import {
  caseMessage,
  missingSteps,
  goods,
  flow,
  available,
  readMoney,
  ensure,
} from "./workflows.mjs";
import {
  useDesk,
  NavChoices,
  Button,
  Card,
  Query,
  Field,
  ProductTitle,
  State,
  Blank,
  Row,
  download,
  productOf,
  Modal,
  useErrors,
  Notice,
  Badge,
} from "./ui.jsx";

function Support() {
  const { s, t, when, open, route } = useDesk();
  const [key, set] = useState(route.key);
  const [q, setQ] = useState(route.q);
  const items = s.messages.filter(
    (i) =>
      (key === "all" || i.state === key) &&
      [i.id, i.order, t(i.topic)].some((v) =>
        v?.toLowerCase().includes(q.trim().toLowerCase()),
      ),
  );
  return (
    <Card
      icon="support"
      title={t("support")}
      action={
        <Button
          variant="primary"
          data-testid="ask"
          onClick={() => open("question")}
        >
          {t("ask")}
        </Button>
      }
    >
      <Notice>{t("messageHelp")}</Notice>
      <NavChoices
        name={t("filter")}
        selected={key}
        change={set}
        items={["all", "waitingSeller", "waitingPlatform"].map((k) => [
          k,
          t(k),
          s.messages.filter((m) => m.state === k || k === "all").length,
        ])}
      />
      <Query
        test="case-search"
        value={q}
        set={setQ}
        placeholder={t("order") + " · " + t("topic")}
      />
      <div className="rows">
        {items.map((item) => (
          <div key={item.id} className="row-item">
            <div>
              <b>{t(item.topic)}</b> · <bdi>{item.id}</bdi>
              <small>
                {item.order ? (
                  <>
                    <bdi>{item.order}</bdi> · {t("brief")}
                  </>
                ) : (
                  t("ask")
                )}
              </small>
              {item.state === "waitingSeller" && (
                <small>
                  {t("due")} · {when(item.due)}
                </small>
              )}
            </div>
            <State name={item.state} />
            <Button
              data-testid={"message-" + item.id}
              variant="small"
              onClick={() => open("message", { id: item.id })}
            >
              {t("open")}
            </Button>
          </div>
        ))}
        {!items.length && (
          <Blank
            reset={() => {
              set("all");
              setQ("");
            }}
          />
        )}
      </div>
    </Card>
  );
}

function Message() {
  const { s, t, overlay, act, open, close } = useDesk();
  const item = s.messages.find((m) => m.id === overlay.id);
  const [topic, choose] = useState("delivery");
  const [input, setInput] = useState("");
  const { error, attempt, setError } = useErrors();
  const submit = () => {
    const message = caseMessage(input);
    ensure(message, "contactBlocked");
    if (item) act("reply", { id: item.id, message });
    else act("ask", { topic, message });
    close();
  };
  return (
    <Modal
      title={t(item?.channel === "brief" ? "brief" : "ask")}
      close={close}
      test="message-modal"
    >
      <Notice>{t("messageHelp")}</Notice>
      {item ? (
        <div className="facts">
          <Row label={t("number")}>{item.id}</Row>
          {item.order && (
            <Row label={t("order")}>
              <Button
                variant="link"
                onClick={() => open("order", { id: item.order })}
              >
                {item.order}
              </Button>
            </Row>
          )}
          {item.channel === "brief" && <p>{t("brief_" + item.topic)}</p>}
          {item.answer && <p dir="auto">{item.answer}</p>}
          <State name={item.state} />
        </div>
      ) : (
        <Field label={t("topic")}>
          <select value={topic} onChange={(e) => choose(e.target.value)}>
            {["delivery", "billing", "catalogue"].map((k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {(!item || item.state === "waitingSeller") && (
        <>
          <small>{t("privacy")}</small>
          <Field
            label={t(item ? "reply" : "message")}
            hint={t("contactBlocked")}
          >
            <textarea
              value={input}
              rows={4}
              maxLength={750}
              data-testid="message-input"
              onChange={(e) => {
                setInput(e.target.value);
                setError(null);
              }}
            />
          </Field>
          {error}
          <div className="actions">
            <Button
              data-testid="template"
              onClick={() => {
                setError(null);
                setInput(t(item ? "replyTemplate" : "askTemplate"));
              }}
            >
              {t("useTemplate")}
            </Button>
            <Button
              data-testid="send"
              variant="primary"
              onClick={() => attempt(submit)}
            >
              <Send size={16} aria-hidden />
              {t("saveReply")}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
function Registration() {
  const { s, t, shopInfo, open, act } = useDesk();
  const completed = missingSteps.filter((step) =>
    s.registration.includes(step),
  ).length;
  const { attempt, error } = useErrors();
  const pct = Math.floor(((completed + 1) / (missingSteps.length + 1)) * 100);
  return (
    <>
      <Notice>
        {t("privacy")} {t("submitNote")}
      </Notice>
      <div className="columns">
        <Card
          title={t("register")}
          icon="register"
          action={<Badge>{t("local")}</Badge>}
        >
          <div className="facts">
            <Row label={t("shop")}>{shopInfo.name}</Row>
            <Row label={t("legalCompany")}>{shopInfo.entity}</Row>
            <Row label={t("number")}>
              <bdi>{s.company}</bdi>
            </Row>
            <Row label={t("markets")}>
              <bdi>NL · BE · DE · FR</bdi>
            </Row>
          </div>
          <h3>{t("remainingSteps")}</h3>
          <div className="rows">
            {missingSteps.map((step, i) => (
              <div className="row-item" key={step}>
                <span className="index">{i + 1}</span>
                <b>{t(step)}</b>
                {s.registration.includes(step) ? (
                  <State name="verified" />
                ) : (
                  <Button
                    variant="small"
                    data-testid={"fill-" + step}
                    onClick={() => open("registration", { id: step })}
                  >
                    {t("sample")}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
        <Card title={t("completion")} icon="perf">
          <strong className="big-qty" data-testid="completion">
            {pct}%
          </strong>
          <progress value={pct} max={100} aria-label={t("completion")} />
          <p>
            {t("remainingSteps")} · {missingSteps.length - completed}
          </p>
          <p>{t("submitNote")}</p>
          {error}
          {s.submitted ? (
            <Notice kind="good" test="registration-review">
              {t("sentReview")}
            </Notice>
          ) : (
            <Button
              data-testid="submit-registration"
              variant="primary"
              disabled={pct !== 100}
              onClick={() => attempt(() => act("submit"))}
            >
              {t("submit")}
            </Button>
          )}
        </Card>
      </div>
    </>
  );
}
export function ActivityModal() {
  const { t, shopInfo, overlay, close, act } = useDesk();
  const { error, attempt } = useErrors();
  if (overlay.kind !== "registration") return <Message />;
  const fixture =
    {
      contact: "TEST-SERVICE",
      bank: "TEST-ACCOUNT",
      tax: "TEST-TAX",
      returnsAddress: "TEST-DEPOT",
      logo: "TEST-BRAND",
    }[overlay.id] +
    "-" +
    shopInfo.tag;
  return (
    <Modal title={t(overlay.id)} close={close} test="registration-modal">
      <Notice>{t("privacy")}</Notice>
      <Row label={t("company")}>{shopInfo.entity}</Row>
      <Row label={t("fixtures")}>
        <bdi>{fixture}</bdi>
      </Row>
      {error}
      <Button
        variant="primary"
        data-testid="fill-confirm"
        onClick={() =>
          attempt(() => {
            act("register", { field: overlay.id });
            close();
          })
        }
      >
        {t("sample")}
      </Button>
    </Modal>
  );
}

function Proposals() {
  const { s, t, title, page, act, amount } = useDesk();
  const offer = page === "promos",
    kind = offer ? "promotion" : "ad";
  const availableItems = s.products.filter(
    (p) => p.approved && p.state === "live" && available(s, p) > 0,
  );
  const [sku, setSku] = useState(availableItems[0]?.sku);
  const selected = productOf(s, sku);
  const [input, change] = useState("");
  const draft = offer ? s.proposals : s.plans;
  const { error, attempt } = useErrors();
  const cents = readMoney(input);
  return (
    <>
      <Notice>
        {t(offer ? "promoNote" : "adNote")} {t("disclaimer")}
      </Notice>
      <div className="columns">
        <Card title={t(offer ? "proposal" : "ads")} icon={page}>
          {selected ? (
            <>
              <Field label={t("product")}>
                <select
                  value={sku}
                  onChange={(e) => {
                    setSku(e.target.value);
                    change("");
                  }}
                >
                  {availableItems.map((p) => (
                    <option key={p.sku} value={p.sku}>
                      {title(p)} · {p.sku}
                    </option>
                  ))}
                </select>
              </Field>
              <ProductTitle p={selected} />
              <Row label={t("price")}>{amount(selected.priceCents)}</Row>
              <Field label={t(kind) + " · EUR"}>
                <input
                  maxLength={9}
                  data-testid="budget"
                  value={input}
                  inputMode="decimal"
                  onChange={(e) => change(e.target.value)}
                />
              </Field>
              {offer && cents > 0 && (
                <Row label={t("margin")}>
                  {amount(selected.priceCents - cents)}
                </Row>
              )}
              {error}
              <Button
                variant="primary"
                data-testid="proposal"
                onClick={() =>
                  attempt(() => {
                    act(kind, { sku, cents });
                    change("");
                  })
                }
              >
                {t("propose")}
              </Button>
            </>
          ) : (
            <Blank />
          )}
        </Card>
        <Card title={t("campaigns")} action={<Badge>{draft.length}</Badge>}>
          {!draft.length && <Blank text={t("nothing")} />}
          {draft.map((item) => (
            <Row key={item.sku} label={item.sku}>
              {amount(item.cents)}
              {item.previous !== productOf(s, item.sku).priceCents && (
                <State name="needsAttention" />
              )}
            </Row>
          ))}
        </Card>
      </div>
    </>
  );
}
function Analytics() {
  const { s, t, open, amount, summary } = useDesk();
  const [key, set] = useState("revenue");
  const groups = [
    "revenue",
    "coverage",
    "returns",
    "keywords",
    "opportunities",
    "brand",
    "reports",
  ];
  const rows = s.products
    .map((p) => {
      const orders = s.orders.filter((o) => o.sku === p.sku);
      return {
        p,
        qty: orders.reduce((n, o) => n + o.qty, 0),
        gross: orders.reduce((n, o) => n + goods(o), 0),
        returns: s.returns.filter((r) => r.sku === p.sku).length,
      };
    })
    .filter((r) =>
      key === "returns"
        ? r.returns
        : key === "opportunities"
          ? available(s, r.p) <= 5
          : r.qty || key === "coverage",
    )
    .sort((a, b) => b.gross - a.gross);
  return (
    <Card title={t("analytics")} icon="analytics">
      <NavChoices
        name={t("analytics")}
        mode="tabs"
        items={groups.map((k) => [k, t(k)])}
        selected={key}
        change={set}
      />
      {key === "reports" ? (
        <>
          <Row label={t("orders")}>{s.orders.length}</Row>
          <Row label={t("receipts")}>
            {summary.deliveries.filter((d) => d.receivedAt).length}
          </Row>
          <Button
            icon="download"
            data-testid="sales-report"
            onClick={() =>
              download(
                s.shop + "-orders.csv",
                [
                  "order;sku;pack;quantity;amount_eur_cents;receipt_week_due",
                  ...s.orders.map((o) =>
                    [
                      o.id,
                      o.sku,
                      o.pack,
                      o.qty,
                      goods(o),
                      flow(s, o.id).week?.due ?? "",
                    ].join(";"),
                  ),
                ].join("\r\n"),
              )
            }
          >
            {t("download")} · CSV
          </Button>
        </>
      ) : ["brand", "keywords"].includes(key) ? (
        <Blank text={t("noData")} />
      ) : (
        <>
          {key === "opportunities" && (
            <Badge tone="amber">{t("lowStock")}</Badge>
          )}
          <div className="links">
            {rows.map(({ p, qty, gross, returns }) => (
              <button
                type="button"
                key={p.sku}
                onClick={() => open("offer", { id: p.sku })}
              >
                <ProductTitle p={p} />
                <span className="stat">
                  {key === "revenue"
                    ? amount(gross)
                    : key === "returns"
                      ? returns
                      : available(s, p)}
                  <small>
                    {key === "revenue"
                      ? qty + " · " + t("packs")
                      : t(key === "returns" ? "returns" : "freeStock")}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
function Team() {
  const { s, t, act } = useDesk(),
    { error, attempt } = useErrors();
  return (
    <div className="columns">
      <Card title={t("members")} icon="team">
        <Notice>{t("noEffect")}</Notice>
        <div className="rows">
          {["catalogue", "warehouse", "reports"].map((role, i) => (
            <div className="row-item" key={role}>
              <div>
                <b>{t(["roleCatalog", "roleShipping", "roleReports"][i])}</b>
                <small>{t(["products", "orders", "analytics"][i])}</small>
              </div>
              <State name={s.team.includes(role) ? "enabled" : "disabled"} />
              <button
                type="button"
                data-testid={"role-" + role}
                className="btn small"
                aria-pressed={s.team.includes(role)}
                onClick={() =>
                  attempt(() =>
                    act("member", { role, enabled: !s.team.includes(role) }),
                  )
                }
              >
                {t(s.team.includes(role) ? "disable" : "enable")}
              </button>
            </div>
          ))}
        </div>
        {error}
      </Card>
      <Card title={t("activity")} icon="waiting">
        <Activity />
      </Card>
    </div>
  );
}
function Activity() {
  const { s, t, when } = useDesk();
  if (!s.eventLog.length) return <Blank text={t("nothing")} />;
  const labels = {
    pack: "packAction",
    simulateProof: "simulateProof",
    undo: "undo",
    register: "register",
    consent: "invoiceMode",
    request: "request",
    member: "team",
    preference: "preferences",
  };
  return (
    <div className="log">
      {s.eventLog
        .slice(-20)
        .reverse()
        .map((e) => (
          <Row label={t(labels[e.kind] || e.kind)} key={e.revision}>
            <small>
              #{e.revision + 1} · {when(e.at)}
            </small>
          </Row>
        ))}
    </div>
  );
}

function Settings() {
  const { s, t, open, go, act, storage, shopInfo } = useDesk();
  const { error, attempt } = useErrors();
  return (
    <div className="settings-grid">
      <Card title={t("account")} icon="home">
        <Row label={t("shop")}>{shopInfo.name}</Row>
        <Row label={t("markets")}>
          <bdi>NL · BE · DE · FR</bdi>
        </Row>
        <p>{t("languageNote")}</p>
        <Button onClick={() => go("products")} tail>
          {t("catalogue")}
        </Button>
      </Card>
      <Card title={t("company")} icon="register">
        <Row label={t("legalCompany")}>{shopInfo.entity}</Row>
        <Row label={t("number")}>{s.company}</Row>
        <div className="actions">
          <Button onClick={() => go("register")}>{t("register")}</Button>
          <Button onClick={() => go("team")}>{t("team")}</Button>
        </div>
      </Card>
      <Card title={t("preferences")} icon="settings">
        {Object.keys(s.preferences).map((field) => (
          <label key={field} className="tick">
            <input
              type="checkbox"
              checked={s.preferences[field]}
              onChange={(e) =>
                attempt(() =>
                  act("preference", { field, value: e.target.checked }),
                )
              }
            />
            {t(field)}
          </label>
        ))}
        {error}
        <Row label={t("invoiceMode")}>
          <Button variant="link" onClick={() => go("invoices")}>
            {t(s.delegated ? "enabled" : "disabled")}
          </Button>
        </Row>
      </Card>
      <Card title={t("recovery")} icon="returns">
        <p>{t(storage)}</p>
        <p>{t("privacy")}</p>
        <Button onClick={() => open("reset")} data-testid="reset">
          {t("reset")}
        </Button>
      </Card>
    </div>
  );
}
function Performance() {
  const { s, t, go, page, counts } = useDesk();
  const items = s.orders.filter((order) => order.handedAt);
  const completed = s.messages.filter(
    (m) => m.channel === "brief" && m.state === "waitingPlatform",
  );
  const rewards = page === "rewards";
  return (
    <div className="columns">
      <Card title={t(rewards ? "badges" : "serviceLevel")} icon={page}>
        <Notice>{t("rewardsNote")}</Notice>
        <Row label={t("dispatched")}>
          {items.length} / {s.orders.length}
        </Row>
        <Row label={t("delivered")}>
          {items.filter((o) => o.receivedAt).length} / {items.length}
        </Row>
        <Row label={t("pendingResponse")}>{counts.support}</Row>
        <Row label={t("reply")}>{completed.length}</Row>
        <Button icon="orders" onClick={() => go("orders")}>
          {t("openOrders")}
        </Button>
      </Card>
      <Card title={t(rewards ? "rewards" : "perf")} icon="perf">
        {(rewards
          ? ["reduced", "campaigns", "badges"]
          : ["strikes", "policy", "firstOffer"]
        ).map((k) => (
          <Row key={k} label={t(k)}>
            {t("noData")}
          </Row>
        ))}
        <Button onClick={() => go("support")}>{t("ask")}</Button>
      </Card>
    </div>
  );
}
export function Operations() {
  const { page } = useDesk();
  const View = {
    support: Support,
    register: Registration,
    promos: Proposals,
    ads: Proposals,
    analytics: Analytics,
    perf: Performance,
    rewards: Performance,
    team: Team,
    settings: Settings,
  }[page];
  return <View />;
}
