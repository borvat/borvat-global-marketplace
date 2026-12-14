import { useRef } from "react";
import { CircleCheck, Minus, Plus, ScanBarcode } from "lucide-react";
import { type PickRows } from "../../../../lib/commercial/merchant-stock";
import { useMerchant } from "./format";

import type { usePackCount } from "./use-pack-count";
type Row = PickRows[number];
type Check = ReturnType<typeof usePackCount>;

export function PackScan({ rows, check }: { rows: PickRows; check: Check }) {
  const { t } = useMerchant();
  const field = useRef<HTMLInputElement>(null);
  const target = rows.reduce((s, r) => s + r.packs, 0);
  const counted = rows.reduce((s, r) => s + check.n(r), 0);
  const complete = target > 0 && counted === target;
  const submit = () => {
    if (!field.current) return;
    check.scan(field.current.value);
    field.current.value = "";
    field.current.focus();
  };
  if (check.restart)
    return (
      <div className="md-count" role="alert" data-testid="pick-changed">
        <strong>{t("scanChanged")}</strong>{" "}
        <button
          type="button"
          className="md-outline"
          data-testid="pick-restart"
          onClick={check.reset}
        >
          {t("scanRestart")}
        </button>
      </div>
    );
  if (!rows.length) return null;
  return (
    <section className="md-count" data-finished={complete}>
      <div className="md-spread">
        <h3 className="md-heading">
          <ScanBarcode size={20} aria-hidden />
          {t("pickCheck")}
        </h3>
        <strong data-testid="pick-count">
          <bdi>
            {counted} / {target}
          </bdi>
        </strong>
      </div>
      <progress max={target} value={counted} aria-label={t("counted")} />
      <div className="md-stock-search">
        <label>
          <ScanBarcode size={18} aria-hidden />
          <input
            ref={field}
            data-testid="pick-scan"
            autoComplete="off"
            spellCheck={false}
            maxLength={160}
            aria-label={t("scanOne")}
            placeholder="EAN · GTIN · SKU"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!e.repeat) submit();
              }
            }}
          />
        </label>
        <button className="md-outline" type="button" data-testid="pick-add" onClick={submit}>
          {t("scanAdd")}
        </button>
      </div>
      {check.problem && (
        <p role="alert" data-testid="pick-error" className="md-count-error">
          {t(check.problem)}
        </p>
      )}
      <div role="status" className="md-count-state">
        {complete ? (
          <strong data-testid="pick-complete">
            <CircleCheck size={18} aria-hidden />
            {t("scanDone")}
          </strong>
        ) : (
          check.last && (
            <strong>
              <bdi>{check.last}</bdi> · {t("counted")}{" "}
              <bdi>
                {counted} / {target}
              </bdi>
            </strong>
          )
        )}
      </div>
      <p className="md-muted">{t("scanNote")}</p>
    </section>
  );
}
export function PackButtons({ row, check }: { row: Row; check: Check }) {
  const { t } = useMerchant(),
    done = check.n(row);
  return (
    <div className="md-count-row" data-checked={done === row.packs}>
      <strong>
        {done === row.packs && <CircleCheck size={16} aria-hidden />}
        {t("counted")}{" "}
        <bdi>
          {done} / {row.packs}
        </bdi>
      </strong>
      <div>
        <button
          type="button"
          className="md-outline"
          data-testid="pick-less"
          aria-label={t("scanLess") + " · " + row.item.sku}
          disabled={check.restart || done === 0}
          onClick={() => check.bump(row, -1)}
        >
          <Minus size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="md-outline"
          data-testid="pick-more"
          aria-label={t("scanAdd") + " · " + row.item.sku}
          disabled={check.restart || done === row.packs}
          onClick={() => check.bump(row, 1)}
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}
