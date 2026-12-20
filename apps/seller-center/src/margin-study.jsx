import { priceScenario } from "../../../packages/markets/price-scenario.mjs";
import { readMoney } from "./catalog.mjs";
import {
  Button,
  Field,
  Notice,
  Row,
  TextMoney,
  formatInput,
  useDesk,
} from "./ui.jsx";

const inputs = [
  ["purchaseCents", "cost"],
  ["shippingCents", "costDelivery"],
  ["storageCents", "costStorage"],
  ["returnsCents", "costReturns"],
  ["otherCents", "costOther"],
  ["vatBps", "vatEstimate", 3000],
  ["feeBps", "commission", 5000],
  ["targetBps", "targetMargin", 9000],
];
const example = {
  purchaseCents: "10,00",
  shippingCents: "3,00",
  storageCents: "0,50",
  returnsCents: "0,90",
  otherCents: "0,30",
  vatBps: "21",
  feeBps: "10",
  targetBps: "20",
  feeBase: "gross",
};
const arabic = "٠١٢٣٤٥٦٧٨٩";
const parse = (s) =>
  readMoney(
    s?.replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d))).replace("٫", "."),
  );
export function MarginStudy({ form, set, price, copy, preview }) {
  const { t } = useDesk();
  const active = Object.values(form).some(Boolean);
  if (preview && !active) return null;
  const values = { feeBase: form.feeBase };
  for (const [key, , limit] of inputs) {
    const n = parse(form[key]);
    values[key] = limit && n > limit ? null : n;
  }
  const complete =
    price > 0 &&
    values.feeBase &&
    inputs.every(([key]) => values[key] !== null);
  const study = complete ? priceScenario(values, price) : null;
  const change = (key) => (e) => set({ ...form, [key]: e.target.value });
  const result = study ? (
    <StudyOutput {...study} copy={preview ? null : copy} />
  ) : (
    active && (
      <Notice test="model-incomplete">
        {t("modelRange")} {t("modelLimits")}
      </Notice>
    )
  );
  if (preview) return result;
  return (
    <details className="price-study">
      <summary data-testid="model-start">{t("marginStudy")}</summary>
      <div className="stack">
        <p>{t("marginHint")}</p>
        <div className="spread">
          {!active ? (
            <Button data-testid="model-sample" onClick={() => set(example)}>
              {t("fillExample")}
            </Button>
          ) : (
            <Button data-testid="model-clear" onClick={() => set({})}>
              {t("clearCosts")}
            </Button>
          )}
          <span>
            {t("amountGross")} <TextMoney n={price} />
          </span>
        </div>
        <div className="form-grid">
          {inputs.map(([key, label, limit]) => (
            <Field key={key} label={t(label) + " · " + (limit ? "%" : "EUR")}>
              <input
                dir="ltr"
                data-testid={"model-" + key}
                value={form[key] ?? ""}
                aria-invalid={Boolean(form[key]) && values[key] === null}
                autoComplete="off"
                inputMode="decimal"
                maxLength={9}
                onChange={change(key)}
              />
            </Field>
          ))}
          <Field label={t("feeOn")}>
            <select
              data-testid="model-feeBase"
              value={form.feeBase ?? ""}
              onChange={change("feeBase")}
            >
              <option value="">—</option>
              <option value="gross">{t("amountGross")}</option>
              <option value="net">{t("amountNet")}</option>
            </select>
          </Field>
        </div>
        <div role="status">{result}</div>
      </div>
    </details>
  );
}

function StudyOutput({ current, minimum, copy }) {
  const { t, num } = useDesk();
  return (
    <section
      data-testid="model-output"
      data-minimum={minimum?.priceCents}
      data-profit={current.profitCents}
      className="facts model-output"
      aria-label={t("marginStudy")}
    >
      <Notice kind={current.meets ? "good" : "danger"}>
        {t(current.meets ? "meetsGoal" : "underGoal")}
      </Notice>
      {[
        ["amountGross", current.priceCents],
        ["vatEstimate", current.vatCents],
        ["amountNet", current.netCents],
        ["costTotal", current.costCents],
        ["commission", current.feeCents],
        ["estProfit", current.profitCents],
      ].map(([label, n]) => (
        <Row key={label} bold={label === "estProfit"} label={t(label)}>
          <TextMoney n={n} />
        </Row>
      ))}
      <Row label={t("computedMargin")}>
        <bdi>
          {current.marginBps === null
            ? "—"
            : num(current.marginBps / 100) + "%"}
        </bdi>
      </Row>
      {!minimum ? (
        <p>{t("priceUnavailable")}</p>
      ) : (
        !current.meets && (
          <>
            <Row bold label={t("priceGoal")}>
              <TextMoney n={minimum.priceCents} />
            </Row>
            {copy && (
              <Button
                data-testid="model-copy"
                variant="primary"
                onClick={() => copy(formatInput(minimum.priceCents))}
              >
                {t("priceUse")}
              </Button>
            )}
          </>
        )
      )}
      <p>{t("modelScope")}</p>
    </section>
  );
}
