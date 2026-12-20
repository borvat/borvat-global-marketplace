import { useId } from "react";
import { useMerchant } from "./format";

export function ReturnCount({
  seller,
  title,
  sku,
  expected,
  value,
  change,
  valid,
}: {
  seller: string;
  title: string;
  sku: string;
  expected: number;
  value: string;
  change: (value: string) => void;
  valid: boolean;
}) {
  const { t } = useMerchant();
  const help = useId();
  const issue = useId();
  const mismatch = value !== "" && !valid;
  return (
    <div className="md-layout space-y-3 text-sm">
      <div>
        <strong>
          <bdi>{title}</bdi>
        </strong>{" "}
        · <bdi>{sku}</bdi>
        <p>
          {t("countExpected")} · <strong>{expected}</strong>
        </p>
      </div>
      <label className="block font-semibold">
        {t("countUnits")}
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          data-testid={"return-count-" + seller}
          aria-invalid={mismatch}
          aria-describedby={mismatch ? issue + " " + help : help}
          className="mt-1 block h-11 w-28 rounded-md border border-current bg-background px-3 text-base tabular-nums"
          value={value}
          onChange={(event) =>
            change(
              event.currentTarget.value.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15)),
            )
          }
        />
      </label>
      <p id={help}>{t("countOnly")}</p>
      {mismatch && (
        <p
          id={issue}
          role="alert"
          data-testid="return-difference"
          className="rounded-lg bg-amber-50 p-3 text-amber-950"
        >
          {t("countMismatch")}
        </p>
      )}
    </div>
  );
}
