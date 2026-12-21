import { useRef, useState } from "react";
import {
  planCheck,
  returnBacklog,
  orderFor,
  controlCodes,
  packConditions,
  serial,
  readCount,
} from "./workflows.mjs";
import {
  useDesk,
  Button,
  Field,
  Row,
  Notice,
  Badge,
  ProductTitle,
  productOf,
  Modal,
  useErrors,
} from "./ui.jsx";

const showCondition = (t, key) => t(key === "damaged" ? "damage" : key);
function Advice({ row, test }) {
  const { t } = useDesk();
  return (
    <div
      className={"stock-advice" + (row.alerts.length ? " alert" : "")}
      data-testid={test}
      data-next={row.next}
    >
      <strong>{t("checkAdvice")}</strong>
      <div>{t(row.next)}</div>
      {row.alerts.length === 2 && <div>{t("privacyReview")}</div>}
    </div>
  );
}

export function ReviewedPacks({ ticket }) {
  const { s, t, when, open } = useDesk();
  const waiting = returnBacklog(s, ticket);
  const history = s.checks.filter((row) => row.ticket === ticket.id);
  if (!waiting.length && !history.length) return null;
  return (
    <section className="stack">
      <div className="spread">
        <h3>{t("packChecks")}</h3>
        <Badge tone={waiting.length ? "amber" : "blue"}>
          {t("packChecked")}{" "}
          <bdi>
            {ticket.qty - waiting.length}/{ticket.qty}
          </bdi>
        </Badge>
      </div>
      <small>{t("packCaution")}</small>
      {Array.from({ length: ticket.qty }, (_, i) => {
        const number = i + 1,
          current = history.findLast((row) => row.number === number);
        return (
          <div key={number} className="stock-card stack">
            <div className="spread">
              <b>
                {t("packNo")} {number}
              </b>
              {current && <bdi>{current.ref}</bdi>}
            </div>
            {current && (
              <>
                <span>
                  {showCondition(t, current.condition)} ·{" "}
                  {current.units === null ? (
                    t("packUncounted")
                  ) : (
                    <bdi>
                      {current.units}/{current.pack}
                    </bdi>
                  )}{" "}
                  · {t("control" + current.control)}
                </span>
                <Advice row={current} test={"pack-plan-" + number} />
              </>
            )}
            <Button
              data-testid={"pack-check-" + number}
              variant={current ? "base" : "solid"}
              tail
              onClick={() => open("reviewPack", { id: ticket.id, number })}
            >
              {t(current ? "recheckPack" : "checkPack")} {number}
            </Button>
          </div>
        );
      })}
      {history.length > 0 && (
        <details className="check-log">
          <summary data-testid="pack-history">
            {t("packJournal")} ({history.length})
          </summary>
          <ol data-testid="pack-log" className="stack">
            {[...history].reverse().map((row) => (
              <li key={row.ref} className="stock-card stack">
                <div>
                  <bdi>{row.ref}</bdi> · {t("packNo")} {row.number} ·{" "}
                  {when(row.checkedAt)}
                </div>
                {row.previous && (
                  <small>
                    {t("recheckPack")} · <bdi>{row.previous}</bdi>
                  </small>
                )}
                <div>
                  {showCondition(t, row.condition)} ·{" "}
                  {t("control" + row.control)}
                </div>
                <div>
                  <bdi>{row.label ?? t("packUnreadable")}</bdi> ·{" "}
                  {row.units === null ? (
                    t("packUncounted")
                  ) : (
                    <bdi>
                      {row.units}/{row.pack}
                    </bdi>
                  )}
                </div>
                <Advice row={row} />
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

export function PackReview() {
  const { s, t, shopInfo, when, overlay, open, act } = useDesk();
  const { id, number } = overlay;
  const ticket = s.returns.find((r) => r.id === id);
  const sale = orderFor(s, ticket.order);
  const last = s.checks.findLast(
    (row) => row.ticket === id && row.number === number,
  );
  const [scan, setScan] = useState(""),
    [unreadable, setUnreadable] = useState(false);
  const [units, setUnits] = useState(""),
    [unknown, setUnknown] = useState(false);
  const [condition, setCondition] = useState(
    ticket.inspected === "mixed" ? "" : ticket.inspected,
  );
  const [control, setControl] = useState("");
  const amount = useRef(null);
  const { error, attempt } = useErrors();
  const parsed = readCount(units);
  const mismatch = !unreadable && !!scan && serial(scan) !== serial(sale.gtin);
  const invalid = !unknown && !!units && (parsed === null || parsed > 1000);
  const payload = {
    id,
    number,
    scan: unreadable ? null : scan,
    units: unknown ? null : parsed,
    condition,
    control,
    previous: last?.ref ?? null,
  };
  let row, problem;
  if (
    !invalid &&
    !mismatch &&
    (unreadable || scan) &&
    (unknown || units) &&
    condition &&
    control
  ) {
    try {
      row = planCheck(s, payload);
    } catch (e) {
      problem = e.message;
    }
  }
  const back = () => open("ticket", { id });
  const save = () =>
    attempt(() => {
      act("checkPack", payload);
      back();
    });
  return (
    <Modal
      title={t("checkPack") + " · " + number + "/" + ticket.qty}
      close={back}
      test="pack-dialog"
    >
      <ProductTitle
        p={productOf(s, sale.sku)}
        caption={
          <>
            <bdi>{sale.sku}</bdi> · {t("pack")} {sale.pack}
          </>
        }
      />
      <div className="facts">
        <Row label={t("company")}>
          <bdi>{shopInfo.entity}</bdi> · <bdi>{shopInfo.name}</bdi>
        </Row>
        <Row label={t("order")}>
          <bdi>{sale.id}</bdi> · <bdi>{id}</bdi>
        </Row>
        <Row label={t("received")}>{when(ticket.receivedAt)}</Row>
      </div>
      {last && (
        <Notice>
          <bdi>{last.ref}</bdi> · {t("packReviewNote")}
        </Notice>
      )}
      <div className="form-grid">
        <div className="stack">
          <Field label={t("packScan")} hint={t("gtin") + " · " + sale.gtin}>
            <input
              data-testid="pack-scan"
              autoComplete="off"
              dir="ltr"
              inputMode="numeric"
              maxLength={96}
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              disabled={unreadable}
              aria-invalid={mismatch}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (serial(scan) === serial(sale.gtin))
                    amount.current?.focus();
                }
              }}
            />
          </Field>
          <label className="tick">
            <input
              data-testid="pack-unreadable"
              type="checkbox"
              checked={unreadable}
              onChange={(e) => {
                setUnreadable(e.target.checked);
                setScan("");
              }}
            />
            {t("packUnreadable")}
          </label>
        </div>
        <div className="stack">
          <Field label={t("packCount")}>
            <input
              data-testid="pack-units"
              ref={amount}
              autoComplete="off"
              dir="ltr"
              inputMode="numeric"
              maxLength={16}
              value={units}
              onChange={(e) => setUnits(e.target.value)}
              disabled={unknown}
              aria-invalid={invalid}
            />
          </Field>
          <label className="tick">
            <input
              data-testid="pack-uncounted"
              type="checkbox"
              checked={unknown}
              onChange={(e) => {
                setUnknown(e.target.checked);
                setUnits("");
              }}
            />
            {t("packUncounted")}
          </label>
        </div>
      </div>
      {mismatch && (
        <Notice alert test="pack-mismatch">
          {t("labelMismatch")}
        </Notice>
      )}
      {invalid && <Notice alert>{t("packCountError")}</Notice>}
      {ticket.inspected === "mixed" ? (
        <Field label={t("inspection")}>
          <select
            value={condition}
            data-testid="pack-condition"
            onChange={(e) => setCondition(e.target.value)}
          >
            <option value="">—</option>
            {packConditions.map((name) => (
              <option key={name} value={name}>
                {showCondition(t, name)}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <Row label={t("inspection")}>{showCondition(t, condition)}</Row>
      )}
      <fieldset className="pack-controls">
        <legend>{t("controlResult")}</legend>
        <small>{t("controlTip")}</small>
        {controlCodes.map((key) => (
          <label key={key} className="tick">
            <input
              type="radio"
              name="control"
              data-testid={"control-" + key}
              value={key}
              checked={control === key}
              onChange={() => setControl(key)}
            />
            {t("control" + key)}
          </label>
        ))}
      </fieldset>
      <div aria-live="polite">
        {row && <Advice row={row} test="pack-preview" />}
        {problem && (
          <Notice alert={problem !== "unchanged"}>{t(problem)}</Notice>
        )}
      </div>
      <small>{t("packCaution")}</small>
      {error}
      <div className="actions">
        <Button
          variant="primary"
          data-testid="pack-record"
          disabled={!row}
          onClick={save}
        >
          {t("recordCheck")}
        </Button>
        <Button onClick={back}>{t("cancel")}</Button>
      </div>
    </Modal>
  );
}
