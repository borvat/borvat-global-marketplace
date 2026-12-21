import { useRef, useState } from "react";
import { FileDown, FileUp } from "lucide-react";
import { MarginStudy } from "./margin-study.jsx";
import {
  available,
  reserved,
  serial,
  findMatch,
  csvPreview,
  csvExample,
  stockReport,
  MAX_CSV,
  readCount,
  readMoney,
  validateCreation,
  ensure,
  updateOffer,
  csvHeaderFor,
} from "./workflows.mjs";
import {
  useDesk,
  NavChoices,
  Button,
  Icon,
  Card,
  Query,
  Field,
  ProductTitle,
  State,
  Metric,
  Blank,
  Row,
  productOf,
  statusOf,
  searchItem,
  Modal,
  formatInput,
  useErrors,
  Notice,
  Badge,
  TextMoney,
  download,
} from "./ui.jsx";

export function Catalogue() {
  const { s, t, title, route, open, go, act } = useDesk();
  const [query, setQuery] = useState(route.q);
  const [filter, setFilter] = useState(route.key);
  const [market, setMarket] = useState(route.country);
  const [sort, setSort] = useState("bestSelling");
  const { error, attempt } = useErrors();
  const match = (key, p) => {
    if (key === "all") return true;
    if (key === "blocked") return p.state !== "live";
    if (key === "lowStock") return p.state === "live" && available(s, p) <= 5;
    if (key === "incomplete") return !p.complete;
    if (key === "variants") return p.pack > 1;
    if (key === "safety") return !p.approved;
    return key === statusOf(s, p);
  };
  const existing = s.products.filter(
    (p) =>
      (market === "all" || p.markets.includes(market)) &&
      searchItem(p, title, query),
  );
  const count = (key) => existing.filter((p) => match(key, p)).length;
  const volume = (p) =>
    s.orders.filter((o) => o.sku === p.sku).reduce((n, o) => n + o.qty, 0);
  const rows = existing
    .filter((p) => match(filter, p))
    .sort((a, b) =>
      sort === "bestSelling"
        ? volume(b) - volume(a)
        : sort === "cheapest"
          ? a.priceCents - b.priceCents
          : available(s, a) - available(s, b),
    );
  const reset = () => {
    setFilter("all");
    setMarket("all");
    setQuery("");
  };
  const exportStock = () =>
    download("BORVAT-" + s.shop + "-stock.csv", stockReport(s));
  const branch = (key) => {
    if (key === "create") open("create");
    else if (["import", "bulkPrice", "bulkStock"].includes(key))
      open("import", { mode: key });
    else if (key === "reduced") go("finance", { tab: "commissions" });
    else if (key === "editProduct") open("find");
    else {
      reset();
      if (key === "draft") setFilter("draft");
      if (key === "quality") setFilter("incomplete");
      if (key === "safety" || key === "variants") setFilter(key);
      document.querySelector("#my-catalogue")?.scrollIntoView();
    }
  };
  return (
    <>
      <div className="metrics">
        {["all", "live", "blocked", "lowStock", "soldOut"].map((id, i) => (
          <Metric
            key={id}
            name={t(id === "all" ? "products" : id)}
            icon={["products", "success", "warning", "waiting", "shipping"][i]}
            tone={["blue", "green", "red", "purple", "amber"][i]}
            value={count(id)}
            test={"metric-" + id}
            active={filter === id}
            onClick={() => setFilter(id)}
          />
        ))}
      </div>
      <div className="actions">
        <Button
          icon="products"
          variant="primary"
          data-testid="create"
          onClick={() => open("create")}
        >
          {t("create")}
        </Button>
        <Button data-testid="import" onClick={() => open("import")}>
          <FileUp size={17} aria-hidden />
          {t("import")}
        </Button>
        <Button onClick={exportStock} data-testid="download-stock">
          <FileDown size={17} aria-hidden />
          {t("downloadStock")}
        </Button>
        {s.undo && (
          <Button
            onClick={() => attempt(() => act("undo"))}
            icon="returns"
            data-testid="undo"
          >
            {t("undo")} ({s.undo.length})
          </Button>
        )}
      </div>
      {error}
      <Card
        title={t("myOffers")}
        id="my-catalogue"
        action={
          <Badge>
            {rows.length} / {s.products.length}
          </Badge>
        }
      >
        <NavChoices
          name={t("filter")}
          selected={filter}
          change={setFilter}
          items={[
            "all",
            "live",
            "paused",
            "soldOut",
            "lowStock",
            "draft",
            "review",
          ].map((k) => [k, t(k), count(k)])}
        />
        <Query
          value={query}
          set={setQuery}
          test="product-search"
          placeholder={"GTIN / EAN · SKU · " + t("title")}
        >
          <select
            aria-label={t("markets")}
            value={market}
            onChange={(e) => setMarket(e.target.value)}
          >
            <option value="all">{t("acrossMarkets")}</option>
            {["NL", "BE", "DE", "FR"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            aria-label={t("sort")}
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            {["bestSelling", "cheapest", "lowestStock"].map((k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </Query>
        {["safety", "incomplete"].includes(filter) && (
          <Notice>
            <b>
              {t(filter)} · {rows.length}
            </b>{" "}
            {t("notApproval")}
          </Notice>
        )}
        {filter === "variants" && (
          <Notice>
            <b>
              {t("variants")} · {rows.length}
            </b>{" "}
            {t("packNote")} {t("matchHint")}
          </Notice>
        )}
        {!rows.length ? (
          <Blank reset={reset} />
        ) : (
          <table className="responsive" data-testid="catalogue">
            <thead>
              <tr>
                {[
                  "product",
                  "status",
                  "price",
                  "freeStock",
                  "held",
                  "markets",
                  "actions",
                ].map((k) => (
                  <th key={k}>{t(k)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.sku} data-sku={p.sku}>
                  <th scope="row">
                    <button
                      type="button"
                      className="item-link"
                      onClick={() => open("offer", { id: p.sku })}
                    >
                      <ProductTitle
                        p={p}
                        caption={
                          <>
                            <bdi>{p.sku}</bdi> · <bdi>{p.gtin}</bdi> · ×{p.pack}
                          </>
                        }
                      />
                    </button>
                  </th>
                  <td data-label={t("status")}>
                    <State name={statusOf(s, p)} />
                    {!p.complete && <small>{t("incomplete")}</small>}
                  </td>
                  <td data-label={t("price")}>
                    <TextMoney n={p.priceCents} />
                  </td>
                  <td data-label={t("freeStock")}>
                    <b>{available(s, p)}</b>
                  </td>
                  <td data-label={t("held")}>{reserved(s, p)}</td>
                  <td data-label={t("markets")}>
                    <bdi>{p.markets.join(" · ")}</bdi>
                  </td>
                  <td className="cell-action">
                    <Button
                      variant="small"
                      data-testid={"edit-" + p.sku}
                      onClick={() => open("offer", { id: p.sku })}
                    >
                      {t("edit")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card title={t("catalogue")} icon="products">
        <div className="branches">
          {[
            "overview",
            "create",
            "editProduct",
            "import",
            "bulkPrice",
            "bulkStock",
            "quality",
            "safety",
            "reduced",
            "draft",
            "variants",
          ].map((key) => (
            <Button
              key={key}
              data-testid={"tool-" + key}
              variant="branch"
              tail
              onClick={() => branch(key)}
            >
              {t(key)}
            </Button>
          ))}
        </div>
      </Card>
    </>
  );
}

const terms = (values) => ({
  priceCents: readMoney(values.price),
  stock: readCount(values.stock),
  service: values.service,
});
function Terms({ value, set, product, priceRef }) {
  const { s, t } = useDesk();
  const change = (k) => (e) => set({ ...value, [k]: e.target.value });
  return (
    <div className="form-grid">
      <Field label={t("price") + " · EUR"}>
        <input
          ref={priceRef}
          name="price"
          data-testid="price"
          inputMode="decimal"
          maxLength={9}
          value={value.price}
          onChange={change("price")}
        />
      </Field>
      <Field
        label={t("stock")}
        hint={product ? t("held") + " · " + reserved(s, product) : t("packs")}
      >
        <input
          name="stock"
          data-testid="stock"
          inputMode="numeric"
          maxLength={6}
          value={value.stock}
          onChange={change("stock")}
        />
      </Field>
      <Field label={t("service")}>
        <select
          value={value.service}
          data-testid="service"
          onChange={change("service")}
        >
          {["standard", "economy"].map((key) => (
            <option value={key} key={key}>
              {t(key)}
            </option>
          ))}
        </select>
      </Field>
      {product && (
        <Field label={t("status")}>
          <select
            data-testid="offer-state"
            value={value.state}
            disabled={!product.approved}
            onChange={change("state")}
          >
            {(product.approved ? ["live", "paused"] : [product.state]).map(
              (key) => (
                <option value={key} key={key}>
                  {t(key)}
                </option>
              ),
            )}
          </select>
        </Field>
      )}
    </div>
  );
}

function Safety({ value, set, id }) {
  const { t } = useDesk();
  return (
    <>
      <div className="facts">
        <Row label={t("testMaker")}>
          <bdi>LAB 01</bdi>
        </Row>
        <Row label={t("testContact")}>
          <bdi>LAB NL 02</bdi>
        </Row>
        <Row label={t("testSheet")}>
          <bdi>TEST GPSR 01</bdi>
        </Row>
      </div>
      <label className="tick">
        <input
          type="checkbox"
          checked={value}
          onChange={(e) => set(e.target.checked)}
          data-testid={id}
        />
        {t("evidence")}
      </label>
    </>
  );
}
function SubmitDraft() {
  const { s, t, overlay, act, close } = useDesk();
  const p = productOf(s, overlay.id);
  const [safety, setSafety] = useState(false);
  const { error, attempt } = useErrors();
  return (
    <Modal
      title={t("submitDraft")}
      test="draft-dialog"
      close={close}
      footer={
        <>
          <Button onClick={close}>{t("cancel")}</Button>
          <Button
            variant="primary"
            data-testid="draft-next"
            disabled={!safety}
            onClick={() =>
              attempt(() => {
                act(
                  "submitDraft",
                  { sku: p.sku, safety },
                  { message: "sentReview" },
                );
                close();
              })
            }
          >
            {t("sendStep")}
          </Button>
        </>
      }
    >
      <ProductTitle p={p} />
      <Row label={t("gtin")}>
        <bdi>{p.gtin}</bdi> · ×{p.pack}
      </Row>
      <Notice>
        {t("notApproval")} {t("disclaimer")}
      </Notice>
      <Safety id="draft-safety" value={safety} set={setSafety} />
      {error}
    </Modal>
  );
}
function EditOffer() {
  const { s, t, act, overlay, close, amount, open } = useDesk();
  const p = productOf(s, overlay.id);
  const [study, setStudy] = useState({});
  const priceRef = useRef(null);
  const [values, set] = useState({
    price: formatInput(p.priceCents),
    stock: String(p.stock),
    service: p.service,
    state: p.state,
  });
  const [preview, setPreview] = useState(false);
  const { error, attempt } = useErrors();
  const next = { sku: p.sku, ...terms(values), state: values.state };
  const submit = () => {
    if (!preview) {
      updateOffer(structuredClone(s), next);
      setPreview(true);
      return;
    }
    act("edit", next);
    close();
  };
  return (
    <Modal
      title={t("editProduct")}
      test="edit-dialog"
      close={close}
      footer={
        <>
          <Button onClick={() => (preview ? setPreview(false) : close())}>
            {t(preview ? "back" : "cancel")}
          </Button>
          <Button
            variant="primary"
            data-testid="edit-next"
            onClick={() => attempt(submit)}
          >
            {t(preview ? "save" : "preview")}
          </Button>
        </>
      }
    >
      <div className="spread">
        <ProductTitle p={p} />
        <State name={statusOf(s, p)} />
      </div>
      <div className="facts">
        <Row label={t("gtin")}>
          <bdi>{p.gtin}</bdi> · ×{p.pack}
        </Row>
        <Row label={t("quality")}>
          <State name={p.complete ? "complete" : "incomplete"} />
        </Row>
        <Row label={t("firstOffer")}>{t("notAssessed")}</Row>
        <Row label={t("markets")}>
          <bdi>{p.markets.join(" · ")}</bdi>
        </Row>
      </div>
      {!p.approved && (
        <Notice>
          {t("needsReview")} · {t("notApproval")}
        </Notice>
      )}
      {p.state === "draft" && !preview && (
        <Button
          data-testid="draft-start"
          disabled={
            p.priceCents !== next.priceCents ||
            p.stock !== next.stock ||
            p.service !== next.service
          }
          onClick={() => open("submitDraft", { id: p.sku })}
        >
          {t("submitDraft")}
        </Button>
      )}
      {preview ? (
        <div className="facts" data-testid="offer-review">
          {[
            [t("price"), amount(p.priceCents), amount(next.priceCents)],
            [t("stock"), p.stock, next.stock],
            [t("freeStock"), available(s, p), next.stock - reserved(s, p)],
            [t("status"), t(p.state), t(next.state)],
            [t("service"), t(p.service), t(next.service)],
          ].map(([label, a, b]) => (
            <Row label={label} key={label}>
              <span className="pair">
                <bdi>{a}</bdi>
                <Icon name="arrow" />
                <bdi>{b}</bdi>
              </span>
            </Row>
          ))}
        </div>
      ) : (
        <Terms value={values} set={set} product={p} priceRef={priceRef} />
      )}
      <MarginStudy
        form={study}
        set={setStudy}
        price={next.priceCents}
        preview={preview}
        copy={(price) => {
          set({ ...values, price });
          priceRef.current?.focus();
        }}
      />
      {error}
      <Notice>
        {t("future")} {t("packNote")}
      </Notice>
    </Modal>
  );
}
const sample = {
  gtin: "0206400000309",
  sku: "LAB-30",
  title: "Studio Duo",
  pack: "2",
  price: "29,95",
  stock: "10",
  service: "standard",
  safety: false,
};
function NewOffer() {
  const { s, t, act, close, open, amount } = useDesk();
  const [step, advance] = useState(0);
  const [v, set] = useState({
    gtin: "",
    sku: "",
    title: "",
    pack: "1",
    price: "",
    stock: "",
    service: "standard",
    safety: false,
  });
  const { error, attempt, setError } = useErrors();
  const data = {
    gtin: v.gtin,
    sku: v.sku,
    pack: readCount(v.pack),
    title: v.title,
    ...terms(v),
    safety: v.safety,
  };
  const match = findMatch(s, v.gtin) || findMatch(s, v.sku);
  const steps = ["matchStep", "dataStep", "offerStep", "checkStep", "sendStep"];
  const next = () => {
    if (match) {
      open("offer", { id: match.sku });
      return;
    }
    if (step === 0) ensure(!!serial(v.gtin), "gtin");
    if (step === 1) validateCreation(s, { ...data, stock: 0, priceCents: 1 });
    if (step >= 2) validateCreation(s, data);
    if (step === 4) {
      act("create", data, { message: "sentReview" });
      close();
      return;
    }
    advance(step + 1);
  };
  const entry = (id, length, inputMode) => (
    <Field label={t(id)}>
      <input
        autoComplete="off"
        maxLength={length}
        inputMode={inputMode}
        value={v[id]}
        data-testid={"new-" + id}
        dir={id === "title" ? "auto" : "ltr"}
        onChange={(e) => {
          setError(null);
          set({
            ...v,
            [id]: id === "sku" ? e.target.value.toUpperCase() : e.target.value,
          });
        }}
      />
    </Field>
  );
  return (
    <Modal
      title={t("create")}
      close={close}
      test="create-dialog"
      footer={
        <>
          <Button
            onClick={() => {
              setError(null);
              step === 0 ? close() : advance(step - 1);
            }}
          >
            {t(step === 0 ? "cancel" : "back")}
          </Button>
          <Button
            variant="primary"
            onClick={() => attempt(next)}
            data-testid="new-next"
          >
            {t(match ? "editProduct" : step < 4 ? "next" : "sendStep")}
          </Button>
        </>
      }
    >
      <ol className="wizard">
        {steps.map((key, i) => (
          <li
            key={key}
            aria-current={step === i ? "step" : undefined}
            className={i <= step ? "passed" : ""}
          >
            {i + 1} · {t(key)}
          </li>
        ))}
      </ol>
      {step === 0 && (
        <>
          <Notice>{t("matchHint")}</Notice>
          {entry("gtin", 14, "numeric")}
          <Button
            onClick={() => {
              setError(null);
              set(sample);
            }}
          >
            {t("sample")}
          </Button>
        </>
      )}
      {step === 1 && (
        <>
          {entry("sku", 24)}
          {entry("title", 80)}
          {entry("pack", 4, "numeric")}
          <Notice>{t("notApproval")}</Notice>
          <Safety
            id="new-safety"
            value={v.safety}
            set={(safety) => set({ ...v, safety })}
          />
        </>
      )}
      {step === 2 && (
        <>
          <Terms value={v} set={set} />
          <p>{t("packNote")}</p>
        </>
      )}
      {step >= 3 && (
        <>
          <div className="facts">
            {["title", "gtin", "sku", "pack", "stock"].map((k) => (
              <Row key={k} label={t(k)}>
                <bdi>{v[k]}</bdi>
              </Row>
            ))}
            <Row label={t("price")}>{amount(data.priceCents)}</Row>
            <Row label={t("service")}>{t(v.service)}</Row>
            <Row label={t("status")}>
              <State name="review" />
            </Row>
          </div>
          {step === 4 && (
            <Notice>
              {t("notApproval")} {t("disclaimer")}
            </Notice>
          )}
        </>
      )}
      {match && (
        <Notice>
          <strong>{t("match")}</strong>
          <ProductTitle p={match} />
        </Notice>
      )}
      {error}
    </Modal>
  );
}

function Bulk() {
  const { s, t, amount, act, close, overlay } = useDesk();
  const mode = overlay.mode || "import";
  const header = csvHeaderFor(mode);
  const [csv, setCsv] = useState("");
  const [result, setResult] = useState(null);
  const { error, attempt, setError } = useErrors();
  const [reading, setReading] = useState(false);
  const change = (text) => {
    setError(null);
    setResult(null);
    setCsv(text);
  };
  const readFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    change("");
    if (file.size > MAX_CSV) {
      setError("size");
      return;
    }
    setReading(true);
    try {
      change(await file.text());
    } catch {
      setError("fields");
    } finally {
      setReading(false);
    }
  };
  const submit = () => {
    if (!result) {
      const checked = csvPreview(s, csv, mode);
      checked.changed = checked.rows.filter(
        ({ before, next }) =>
          before.priceCents !== next.priceCents || before.stock !== next.stock,
      ).length;
      setResult(checked);
      return;
    }
    ensure(!result.errors.length, "invalidBatch");
    act("import", { csv, mode });
    close();
  };
  return (
    <Modal
      title={t(overlay.mode || "bulk")}
      test="import-dialog"
      close={close}
      wide
      footer={
        <>
          <Button onClick={() => (result ? setResult(null) : close())}>
            {t(result ? "back" : "cancel")}
          </Button>
          <Button
            variant="primary"
            data-testid="batch-next"
            disabled={
              reading ||
              !csv ||
              !!result?.errors.length ||
              result?.changed === 0
            }
            onClick={() => attempt(submit)}
          >
            {t(result ? "apply" : "reviewBatch")}
          </Button>
        </>
      }
    >
      <Notice>
        {t("bulkHelp")} {t("privacy")}
      </Notice>
      {mode !== "import" && (
        <strong>
          {t(mode === "bulkStock" ? "lockedPrice" : "lockedStock")}
        </strong>
      )}
      <code dir="ltr">{header}</code>
      <div className="actions">
        <Button
          data-testid="batch-sample"
          disabled={reading}
          onClick={() => change(csvExample(s, mode))}
        >
          {t("sample")}
        </Button>
        <Button
          disabled={reading}
          icon="download"
          onClick={() =>
            download(
              "BORVAT-" + s.shop + "-" + mode + ".csv",
              stockReport(s, mode),
            )
          }
        >
          {t("downloadStock")}
        </Button>
      </div>
      <input
        type="file"
        aria-label={t("import")}
        data-testid="batch-file"
        accept=".csv,text/csv"
        disabled={reading}
        onChange={readFile}
      />
      <Field label={t("bulkData")}>
        <textarea
          dir="ltr"
          spellCheck="false"
          className="csv"
          data-testid="batch-data"
          rows={4}
          disabled={reading}
          placeholder={header}
          value={csv}
          maxLength={MAX_CSV + 1}
          onChange={(e) => change(e.target.value)}
        />
      </Field>
      {error}
      {result && (
        <>
          {result.errors.length > 0 ? (
            <Notice alert test="batch-errors">
              <b>
                {t("invalidBatch")} · {result.errors.length}
              </b>
              <ul>
                {result.errors.map((e) => (
                  <li key={e.line}>
                    {t("line")} {e.line} · {t(e.reason)}
                  </li>
                ))}
              </ul>
            </Notice>
          ) : (
            <Notice kind="good" test="batch-ready">
              {t("valid")} · {result.rows.length} ·{" "}
              {result.changed
                ? t("changes") + " · " + result.changed
                : t("unchanged")}
            </Notice>
          )}
          {result.rows.length > 0 && (
            <table className="responsive">
              <thead>
                <tr>
                  {["line", "sku", "price", "stock"].map((k) => (
                    <th key={k}>{t(k)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.sku}>
                    <td data-label={t("line")}>{row.line}</td>
                    <th scope="row">
                      <bdi>{row.sku}</bdi>
                    </th>
                    <td data-label={t("price")}>
                      <span className="pair">
                        {amount(row.before.priceCents)}
                        <Icon name="arrow" />
                        {amount(row.next.priceCents)}
                      </span>
                    </td>
                    <td data-label={t("stock")}>
                      <span className="pair">
                        {row.before.stock}
                        <Icon name="arrow" />
                        {row.next.stock}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </Modal>
  );
}
export function ProductModal() {
  const { overlay } = useDesk();
  if (overlay.kind === "submitDraft") return <SubmitDraft />;
  return overlay.kind === "offer" ? (
    <EditOffer />
  ) : overlay.kind === "create" ? (
    <NewOffer />
  ) : (
    <Bulk />
  );
}
