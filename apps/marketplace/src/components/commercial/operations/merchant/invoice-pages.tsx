import { invoicePageSize } from "../../../../../../../packages/markets/invoice-usage.mjs";
import { useMerchant } from "./format";

export function InvoicePager({
  name,
  total,
  offset,
  move,
  disabled = false,
}: {
  name: "invoice-check" | "invoice-docs";
  total: number;
  offset: number;
  move: (n: number) => void;
  disabled?: boolean;
}) {
  const { t } = useMerchant();
  const pages = Math.ceil(total / invoicePageSize);
  if (total <= invoicePageSize) return null;
  return (
    <div className="md-spread md-invoice-pages">
      <button
        type="button"
        className="md-outline"
        data-testid={name + "-prev"}
        disabled={disabled || !offset}
        onClick={() => move(offset - invoicePageSize)}
      >
        {t("invoicePrev")}
      </button>
      <span role="status" data-testid={name + "-range"}>
        <bdi dir="ltr">
          {offset + 1}–{Math.min(offset + invoicePageSize, total)} / {total}
        </bdi>
      </span>
      {pages > 2 && (
        <form
          className="md-invoice-jump"
          key={offset + "-" + total}
          onSubmit={(event) => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem("page") as HTMLInputElement;
            const n = Number(input.value);
            if (!disabled && Number.isSafeInteger(n) && n >= 1 && n <= pages)
              move((n - 1) * invoicePageSize);
          }}
        >
          <label>
            {t("invoicePage")}
            <input
              data-testid={name + "-page"}
              name="page"
              className="md-field"
              type="number"
              step={1}
              required
              inputMode="numeric"
              min={1}
              max={pages}
              disabled={disabled}
              defaultValue={offset / invoicePageSize + 1}
            />
            <bdi dir="ltr">/ {pages}</bdi>
          </label>
          <button
            type="submit"
            className="md-outline"
            disabled={disabled}
            data-testid={name + "-go"}
          >
            {t("invoiceGo")}
          </button>
        </form>
      )}
      <button
        type="button"
        className="md-outline"
        data-testid={name + "-next"}
        disabled={disabled || offset + invoicePageSize >= total}
        onClick={() => move(offset + invoicePageSize)}
      >
        {t("invoiceNext")}
      </button>
    </div>
  );
}
