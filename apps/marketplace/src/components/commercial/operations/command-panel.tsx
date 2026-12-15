import { useState, useRef } from "react";
import { ClipboardCheck, CheckCircle2, ArrowRight, Clock3 } from "lucide-react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopMoney, useShopDate } from "../shop/i18n";
const steps = {
  pick: "Verzamellijst",
  pack: "Pakbon",
  ship: "Leverbon",
  invoice: "Factuur",
  receipt: "Ontvangstboeking",
  return: "Retourbon",
  inspect: "Retourcontrole",
  credit: "Creditnota",
  "provider-refund": "Terugbetaling via de testsimulator",
  refund: "Terugbetaling",
};
const states = {
  busy: "Controle loopt",
  review: "Nader onderzoek nodig",
  not_sent: "Nog niet verstuurd",
  unknown: "Bevestiging ontbreekt",
  recorded: "Bevestiging gevonden",
  rejected: "Geweigerd door de testdienst",
};
const notices = {
  applied: "De bevestiging is verwerkt in de bestelling.",
  review: "Laat deze handeling verder onderzoeken.",
  pending: "Nog geen bevestiging gevonden. De handeling blijft open.",
};
type Entry = {
  id: string;
  revision: string;
  order: string;
  seller: string;
  shop: string;
  operation: keyof typeof steps;
  state: keyof typeof states;
  canCheck: boolean;
  updatedAt: string;
  attempts: number;
  round?: number;
  parcel?: number;
  parcels?: number;
  amountCents?: number;
  sku?: string;
  units?: number;
  disposition?: "held" | "released";
};
type Result = { outcome: keyof typeof notices; order: string; operation: keyof typeof steps };
export type CommandQueue = { entries: Entry[]; page: number; total: number; pages: number };
export function CommandPanel({
  queue,
  run,
  reload,
  showOrder,
}: {
  queue: CommandQueue;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: (page: number) => Promise<void>;
  showOrder: (id: string) => void;
}) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    date = useShopDate();
  const [last, setLast] = useState<Result | null>(null);
  const [failed, setFailed] = useState("");
  const status = useRef<HTMLDivElement>(null);
  const focus = () =>
    requestAnimationFrame(() => {
      status.current?.focus();
      status.current?.scrollIntoView({ block: "center" });
    });
  const confirm = (entry: Entry) =>
    void run(async () => {
      setLast(null);
      setFailed("");
      try {
        const result = await commerceApi<Result>("admin/command-review", {
          id: entry.id,
          revision: entry.revision,
        });
        setLast(result);
      } catch (error) {
        setFailed(error instanceof Error ? error.message : "Actie mislukt");
      } finally {
        try {
          await reload(queue.page);
        } finally {
          focus();
        }
      }
    });
  if (!queue.total && !last && !failed) return null;
  const navigate = (page: number) =>
    void run(async () => {
      await reload(page);
      setLast(null);
      setFailed("");
      focus();
    });
  return (
    <section
      className="space-y-3 rounded-2xl border border-border bg-white p-4 text-sm sm:p-6 [overflow-wrap:anywhere]"
      data-testid="command-panel"
      aria-label={copy("Ontbrekende bevestigingen")}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-lg font-bold">
          <ClipboardCheck size={21} className="shrink-0 text-primary" aria-hidden />
          {copy("Ontbrekende bevestigingen")}
        </h2>
        <span
          data-testid="command-total"
          className="rounded-full bg-surface px-3 py-1 font-bold text-primary"
        >
          {copy("Nog te controleren")} · {queue.total}
        </span>
      </header>
      {queue.total > 0 && (
        <p className="max-w-3xl text-sm text-muted-foreground">
          {copy(
            "Zoek de oorspronkelijke bevestiging op. Alleen een bevestigde handeling wordt bijgewerkt. Je verstuurt geen nieuwe opdracht.",
          )}
        </p>
      )}
      <div
        role="status"
        aria-live="polite"
        tabIndex={-1}
        ref={status}
        className="rounded-xl focus-visible:outline-2 focus-visible:outline-primary"
        data-testid="command-message"
      >
        {failed ? (
          <p className="p-3 bg-amber-50 rounded-xl">{copy(failed)}</p>
        ) : (
          last && (
            <div className="p-3 bg-surface rounded-xl">
              <p className="flex items-start gap-2 font-semibold text-primary">
                {last.outcome === "applied" ? (
                  <CheckCircle2 size={18} className="shrink-0" aria-hidden />
                ) : (
                  <Clock3 size={18} className="shrink-0" aria-hidden />
                )}
                {copy(notices[last.outcome])}
              </p>
              <p className="mt-1 text-xs">
                {copy(steps[last.operation])} · <bdi>{last.order}</bdi>
              </p>
              <button type="button" className="bv-link mt-2" onClick={() => showOrder(last.order)}>
                {copy("Naar bestelling")}
              </button>
            </div>
          )
        )}
      </div>
      {queue.total > 0 && (
        <ol className="grid gap-3 lg:grid-cols-2">
          {queue.entries.map((entry) => (
            <li
              key={entry.id}
              data-testid={"command-" + entry.operation}
              data-state={entry.state}
              data-order={entry.order}
              className="min-w-0 flex flex-col gap-3 rounded-xl border border-border px-4 py-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-base font-bold">
                  {copy(steps[entry.operation])}
                  {entry.parcel && entry.parcels && (
                    <span className="block text-xs font-medium text-muted-foreground">
                      {copy("Pakket")}{" "}
                      <bdi dir="ltr">
                        {entry.parcel} / {entry.parcels}
                      </bdi>
                    </span>
                  )}
                  {entry.round && (
                    <span className="block text-xs font-medium text-muted-foreground">
                      {copy("Retour")} {entry.round}
                    </span>
                  )}
                </h3>
                <span className="rounded-md bg-surface px-2 py-1 text-xs font-semibold text-primary">
                  {copy(states[entry.state])}
                </span>
              </div>
              <div>
                <p className="font-semibold">
                  {copy(entry.shop)}{" "}
                  {entry.amountCents !== undefined && (
                    <bdi data-cents={entry.amountCents}>· {money(entry.amountCents)}</bdi>
                  )}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  <bdi>{entry.order}</bdi>
                </p>
                {entry.sku && (
                  <p className="mt-1">
                    {entry.units} × <bdi>{entry.sku}</bdi>
                    {entry.disposition && (
                      <>
                        {" "}
                        ·{" "}
                        {copy(
                          entry.disposition === "released" ? "Terug op voorraad" : "Apart gehouden",
                        )}
                      </>
                    )}
                  </p>
                )}
                <p className="mt-2 text-xs text-muted-foreground">
                  <time dateTime={entry.updatedAt}>{date.format(new Date(entry.updatedAt))}</time>
                  {" · "}
                  {copy("Verzendpogingen")} {entry.attempts}
                </p>
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-3">
                {entry.canCheck && (
                  <button
                    type="button"
                    className="brv-cta"
                    data-testid="command-verify"
                    onClick={() => confirm(entry)}
                  >
                    {copy("Bevestiging controleren")}
                  </button>
                )}
                <button
                  type="button"
                  className="bv-link inline-flex items-center gap-1 min-h-10"
                  data-testid="command-order"
                  onClick={() => showOrder(entry.order)}
                >
                  {copy("Naar bestelling")}
                  <ArrowRight size={16} aria-hidden className="rtl:rotate-180" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {queue.pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            className="brv-cta-quiet"
            type="button"
            disabled={queue.page <= 1}
            onClick={() => navigate(queue.page - 1)}
          >
            {copy("Vorige")}
          </button>
          <p data-testid="command-page">
            {copy("Pagina")} {queue.page} / {queue.pages}
          </p>
          <button
            className="brv-cta-quiet"
            type="button"
            disabled={queue.page >= queue.pages}
            onClick={() => navigate(queue.page + 1)}
          >
            {copy("Volgende")}
          </button>
        </div>
      )}
    </section>
  );
}
