import { useState } from "react";
import { initialOrders, type OrderPage, type OrderQuery } from "../../../lib/commercial/order-feed";
import { MessagesSquare } from "lucide-react";
import { useShopCopy, useShopDate } from "./i18n";
type Props = { parcels?: boolean; value: OrderPage; onChange: (query: OrderQuery) => void };
const options = {
  all: "Alle bestellingen",
  support: "Met een gesprek",
  reply: "Actie nodig in gesprek",
  returns: "Met retourmelding",
  delivery: "Vertraging of mislukte bezorging",
  withdrawals: "Herroepingen",
};
function ReplySummary({ value, onChange }: Props) {
  const copy = useShopCopy(),
    date = useShopDate();
  const replies = value.replies;
  if (!replies) return null;
  const { asOf, conversations, orders, overdue, soon, firstDue } = replies;
  const inQueue = value.queue === "reply";
  const counts = [
    ["conversations", "Gesprekken", conversations, "text-primary"],
    ["orders", "Bestellingen", orders, "text-primary"],
    ["overdue", "Streefdatum verstreken", overdue, overdue ? "text-red-800" : ""],
    ["soon", "Binnen 6 uur", soon, soon ? "text-amber-900" : ""],
    ["later", "Na 6 uur", conversations - overdue - soon, ""],
  ] as const;
  return (
    <div
      className="min-w-0 rounded-xl border border-blue-200 bg-white p-4 [overflow-wrap:anywhere]"
      data-testid="reply-summary"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex min-w-0 items-center gap-2 font-bold text-primary">
          <MessagesSquare size={19} className="shrink-0" aria-hidden />
          {copy("Gesprekken die op je wachten")}
        </h3>
        <button
          type="button"
          className="brv-cta-quiet"
          data-testid="show-replies"
          onClick={() =>
            onChange({ queue: "reply", number: value.number, page: inQueue ? value.page : 1 })
          }
        >
          {copy(inQueue ? "Vernieuwen" : "Open op volgorde van streefdatum")}
        </button>
      </div>
      {firstDue ? (
        <>
          <dl className="my-3 grid grid-cols-2 gap-2 lg:grid-cols-5">
            {counts.map(([key, label, n, color]) => (
              <div
                key={key}
                className={
                  "flex min-w-0 rounded-lg px-3 py-1.5 lg:col-span-1 lg:flex-col-reverse lg:items-start lg:justify-end lg:p-3 " +
                  (key === "orders" || key === "conversations"
                    ? "flex-col-reverse bg-blue-50 "
                    : "col-span-2 items-center justify-between gap-x-2 bg-slate-50 ") +
                  color
                }
              >
                <dt className="text-xs font-semibold">{copy(label)}</dt>
                <dd
                  data-testid={"replies-" + key}
                  className="text-lg font-extrabold tabular-nums lg:text-xl"
                >
                  {n}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mb-1 font-semibold">
            {copy("Eerstvolgende streefdatum")} ·{" "}
            <time dateTime={firstDue}>{date.format(new Date(firstDue))}</time>
          </p>
          <p className="text-xs text-muted-foreground">
            {copy(
              "Interne testdoelstelling van 48 uur. Geen automatische actie na het verstrijken.",
            )}
          </p>
        </>
      ) : (
        <p className="mt-2 font-medium" role="status" data-testid="reply-clear">
          {copy("Geen gesprekken die op je wachten met deze filters.")}
        </p>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        {copy("Stand van")} <time dateTime={asOf}>{date.format(new Date(asOf))}</time>
      </p>
    </div>
  );
}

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
      <ReplySummary
        value={value}
        onChange={(next) => {
          select(next.queue);
          enter(next.number);
          setError(false);
          onChange(next);
        }}
      />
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
      {!value.total && !value.replies && <p>{copy("Geen bestellingen met deze filters.")}</p>}
    </section>
  );
}
