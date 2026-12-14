import { useState } from "react";
import { initialOrders, type OrderPage, type OrderQuery } from "../../../lib/commercial/order-feed";
import { useShopCopy } from "./i18n";
type Props = { parcels?: boolean; value: OrderPage; onChange: (query: OrderQuery) => void };
const options = {
  all: "Alle bestellingen",
  support: "Met een gesprek",
  reply: "Actie nodig in gesprek",
  returns: "Met retourmelding",
  delivery: "Vertraging of mislukte bezorging",
  withdrawals: "Herroepingen",
};
export function OrderFilters({ value, onChange, parcels }: Props) {
  const copy = useShopCopy();
  const [number, enter] = useState(value.number);
  const [queue, select] = useState(value.queue);
  const [error, setError] = useState(false);
  const control =
    "mt-1 h-11 block w-full min-w-0 px-3 rounded-lg bg-white border border-input font-normal";
  return (
    <section
      className="space-y-3 rounded-xl bg-muted p-3 text-sm"
      aria-label={copy("Bestellingen filteren")}
      data-testid="order-filters"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = number.trim();
          if (!/^[a-zA-Z0-9._:-]*$/.test(trimmed)) {
            setError(true);
            return;
          }
          setError(false);
          enter(trimmed);
          onChange({ queue, number: trimmed, page: 1 });
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="min-w-0 flex-1 basis-52 font-bold">
          {copy("Zoek op bestelnummer")}
          <input
            data-testid="order-number"
            dir="ltr"
            type="search"
            autoComplete="off"
            maxLength={128}
            value={number}
            onChange={(e) => enter(e.target.value)}
            className={control}
          />
        </label>
        <label className="min-w-0 flex-1 basis-52 font-bold">
          {copy("Bestellingen filteren")}
          <select
            data-testid="order-queue"
            value={queue}
            onChange={(e) => select(e.target.value as OrderQuery["queue"])}
            className={control}
          >
            {Object.entries(options)
              .filter(
                ([k]) =>
                  (parcels || k !== "delivery") && (value.withdrawals || k !== "withdrawals"),
              )
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {copy(
                    k === "withdrawals" && value.withdrawals === "inbox"
                      ? "Ongelezen herroepingen"
                      : v,
                  )}
                </option>
              ))}
          </select>
        </label>
        <button type="submit" className="brv-cta" data-testid="filter-orders">
          {copy("Zoeken")}
        </button>
        {(number || queue !== "all" || value.number || value.queue !== "all") && (
          <button
            type="button"
            className="brv-cta-quiet"
            data-testid="reset-orders"
            onClick={() => {
              enter("");
              select("all");
              setError(false);
              onChange(initialOrders);
            }}
          >
            {copy("Alles tonen")}
          </button>
        )}
      </form>
      {error && (
        <p role="alert" className="text-destructive">
          {copy("Controleer het bestelnummer.")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <span role="status" data-testid="order-count">
          {copy("Resultaten")} · {value.total}
        </span>
        {value.pages > 1 && (
          <>
            <button
              data-testid="previous-orders"
              type="button"
              className="brv-cta-quiet"
              disabled={value.page <= 1}
              onClick={() => onChange({ ...value, page: value.page - 1 })}
            >
              {copy("Vorige")}
            </button>
            <bdi>
              {value.page} / {value.pages}
            </bdi>
            <button
              data-testid="next-orders"
              type="button"
              className="brv-cta-quiet"
              disabled={value.page >= value.pages}
              onClick={() => onChange({ ...value, page: value.page + 1 })}
            >
              {copy("Volgende")}
            </button>
          </>
        )}
      </div>
      {!value.total && <p>{copy("Geen bestellingen met deze filters.")}</p>}
    </section>
  );
}
