import { Check, FileText } from "lucide-react";
import type { ServerOrder } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopMoney, useShopText } from "../shop/i18n";

type Portion = ServerOrder["portions"][number];
const documents: Record<string, string> = {
  reserve: "Voorraadreservering",
  cancel: "Annulering",
  pick: "Verzamellijst",
  pack: "Pakbon",
  ship: "Leverbon",
  invoice: "Factuur",
  receipt: "Ontvangstboeking",
  return: "Retourbon",
  credit: "Creditnota",
  refund: "Terugbetaling",
};
const names: Record<string, string> = {
  reference: "Referenties",
  currency: "Valuta",
  warehouse: "Magazijn",
  sales_order: "Verkooporder",
  order_id: "Verkooporder",
  reservation: "Voorraadreservering",
  pick_list: "Verzamellijst",
  packing_slip: "Pakbon",
  delivery_note: "Leverbon",
  invoice: "Factuur",
  payment_entry: "Betaalboeking",
  provider: "Betaaldienst",
  return_note: "Retourbon",
  credit_note: "Creditnota",
};
const rank = Object.keys(documents);
export function OrderEvidence({ portion }: { portion: Portion }) {
  const copy = useShopCopy(),
    format = useShopMoney(),
    t = useShopText();
  const amountNames: Record<string, string> = {
    totalCents: t.total,
    shippingCents: t.shipping,
    gross_minor: t.total,
    amount_minor: t.total,
  };
  return (
    <details
      data-testid={"documents-" + portion.sellerId}
      className="rounded-lg bg-surface px-3 text-xs"
    >
      <summary className="cursor-pointer py-3 font-semibold text-primary">
        {copy("Referenties")}
      </summary>
      {Object.entries(portion.references)
        .sort(([a], [b]) => rank.indexOf(b) - rank.indexOf(a))
        .map(([action, fields]) => (
          <div key={action} className="border-t border-border py-3">
            <h4 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold">
              <FileText size={14} aria-hidden />
              {copy(documents[action] ?? action)}
            </h4>
            <dl className="space-y-1">
              {Object.entries(fields)
                .sort(([a], [b]) => Number(b in amountNames) - Number(a in amountNames))
                .map(([kind, value]) => {
                  const money =
                    typeof value === "number" &&
                    Number.isSafeInteger(value) &&
                    Object.hasOwn(amountNames, kind) &&
                    (fields.currency === undefined || fields.currency === "EUR");
                  if (kind === "currency" && value === "EUR") return null;
                  return (
                    <div
                      key={kind}
                      className={money ? "flex flex-wrap justify-between gap-1" : "grid gap-1"}
                    >
                      <dt className={kind === "reference" ? "sr-only" : "text-muted-foreground"}>
                        {money ? amountNames[kind] : copy(names[kind] ?? kind)}
                      </dt>
                      <dd
                        data-cents={money ? value : undefined}
                        data-field={action + "-" + kind}
                        className={
                          money
                            ? "font-bold tabular-nums"
                            : "break-all font-mono text-[11px] leading-4"
                        }
                      >
                        <bdi>{money ? format(value) : String(value)}</bdi>
                      </dd>
                    </div>
                  );
                })}
            </dl>
          </div>
        ))}
    </details>
  );
}

const phases = [
  ["Bestelling ontvangen", ["pending_reservation"]],
  ["Gereserveerd", ["reserved", "picked"]],
  ["Ingepakt", ["packed"]],
  ["Verzending geregistreerd", ["shipped", "invoiced", "receipted"]],
  ["Retour ontvangen", ["returned", "credited"]],
  ["Terugbetaling", ["refund_recorded"]],
] as const;

/** Display completed logistics only. No fictional tracking number, arrival date or bank confirmation. */
export function OrderRoute({ portion }: { portion: Portion }) {
  const copy = useShopCopy();
  const position = phases.findIndex(([, states]) =>
    states.some((state) => state === portion.state),
  );
  if (position < 0) return null;
  const steps = phases.slice(0, position >= 4 ? 6 : 4);
  return (
    <ol
      aria-label={copy("Voortgang per verkoper")}
      className="@container flex items-start pt-1 pb-2"
      data-testid={"route-" + portion.sellerId}
    >
      {steps.map(([label], i) => (
        <li
          key={label}
          aria-current={position === i ? "step" : undefined}
          className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center text-xs"
        >
          {i !== steps.length - 1 && (
            <span
              aria-hidden
              className={
                "absolute start-1/2 top-[11px] h-[2px] w-full " +
                (position > i ? "bg-primary" : "bg-border")
              }
            />
          )}
          <span
            aria-hidden
            className={
              "relative grid size-6 place-items-center rounded-full border-2 text-xs font-bold " +
              (position >= i
                ? "border-primary bg-primary text-white"
                : "border-border bg-white text-muted-foreground")
            }
          >
            {position >= i ? <Check size={14} /> : i + 1}
          </span>
          <span
            className={
              "sr-only @lg:not-sr-only @lg:[hyphens:auto] " +
              (position === i ? "font-bold text-primary" : "text-muted-foreground")
            }
          >
            {copy(label)}
          </span>
        </li>
      ))}
    </ol>
  );
}
