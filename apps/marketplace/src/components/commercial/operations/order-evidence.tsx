import { useState } from "react";
import { isRate } from "../../../../../../packages/markets/delivery-rates.mjs";
import { stages } from "../shop/parcel-labels";
import { profileTitles } from "../shop/delivery-copy";
import { commerceApi } from "../../../lib/commercial/server-adapter";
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
  inspect: "Retourcontrole",
  credit: "Creditnota",
  providerRefund: "Terugbetaling via de testsimulator",
  refund: "Terugbetaling",
};
const names: Record<string, string> = {
  quantity: "Aantal stuks",
  round: "Retour",
  previousCreditReference: "Vorige creditnota",
  shippingBasis: "Verzendtarief",
  lineId: "Artikel",
  disposition: "Voorraadstatus",
  rule: "Rekenregel",
  returnReference: "Retourbon",
  invoiceReference: "Factuur",
  document: "Bijbehorend document",
  creditReference: "Creditnota",
  reference: "Referenties",
  currency: "Valuta",
  warehouse: "Magazijn",
  sales_order: "Verkooporder",
  order_id: "Verkooporder",
  reservation: "Voorraadreservering",
  pick_list: "Verzamellijst",
  packing_slip: "Pakbon",
  delivery_note: "Leverbon",
  delivery_notes: "Leverbonnen",
  return_notes: "Retourbonnen",
  invoice: "Factuur",
  payment_entry: "Betaalboeking",
  provider: "Betaaldienst",
  return_note: "Retourbon",
  credit_note: "Creditnota",
};
const dispositionLabels: Record<string, string> = {
  quarantine: "Wacht op controle in het magazijn",
  held: "Apart gehouden",
  released: "Terug op voorraad",
};
const rank = Object.keys(documents);
export function OrderEvidence({ portion, earlier }: { portion: Portion; earlier?: number }) {
  const copy = useShopCopy(),
    format = useShopMoney(),
    t = useShopText();
  const deliveryTerms = (binding: unknown) => {
    if (
      !binding ||
      typeof binding !== "object" ||
      !("rate" in binding) ||
      !isRate(binding.rate) ||
      !("method" in binding) ||
      (binding.method !== "express" && binding.method !== "standaard")
    )
      return "—";
    return [
      copy(profileTitles[binding.rate.id]),
      binding.method === "express" ? t.express : t.standard,
      "v" + binding.rate.revision,
    ].join(" · ");
  };
  const amountNames: Record<string, string> = {
    itemsCents: copy("Artikelwaarde"),
    totalCents: t.total,
    shippingCents: t.shipping,
    gross_minor: t.total,
    amount_minor: t.total,
  };
  return (
    <details
      data-testid={"documents-" + portion.sellerId + (earlier ? "-" + earlier : "")}
      className="rounded-lg bg-surface px-3 text-xs"
    >
      <summary className="cursor-pointer py-3 font-semibold text-primary">
        {copy("Referenties")}
      </summary>
      {portion.parcelDocuments?.map((row, i) => (
        <div
          className="border-t border-border py-3"
          data-testid={"parcel-references-" + (i + 1)}
          key={i}
        >
          <h4 className="mb-2 text-sm font-bold">
            {copy("Pakket")} {i + 1}
          </h4>
          <dl className="space-y-2">
            {(["pick", "pack", "ship"] as const).map(
              (k) =>
                row[k] && (
                  <div key={k}>
                    <dt className="text-muted-foreground">{copy(documents[k])}</dt>
                    <dd className="break-all font-mono text-[11px] leading-4">
                      <bdi dir="ltr">{row[k]}</bdi>
                    </dd>
                  </div>
                ),
            )}
          </dl>
        </div>
      ))}
      {Object.entries(portion.references)
        .filter(
          ([action]) =>
            action !== "dispatch" &&
            !(portion.dispatch && ["pick", "pack", "ship"].includes(action)),
        )
        .sort(([a], [b]) => rank.indexOf(b) - rank.indexOf(a))
        .map(([action, fields]) => (
          <div key={action} className="border-t border-border py-3">
            <h4 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold">
              <FileText size={14} aria-hidden />
              {copy(documents[action] ?? action)}
            </h4>
            <dl className="space-y-1">
              {Object.entries(fields)
                .filter(([key, value]) => {
                  if (key === "testIssuer") return false;
                  if (key === "return_note" && fields.return_notes) return false;
                  if (key === "gross_minor") return value !== fields.totalCents;
                  if (key === "invoiceReference") return value !== fields.invoice;
                  if (key === "returnReference") return value !== fields.return_note;
                  if (key === "reference")
                    return ![fields.credit_note, fields.return_note, fields.invoice].includes(
                      value,
                    );
                  return true;
                })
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
                        <bdi>
                          {money
                            ? format(value)
                            : kind === "disposition"
                              ? copy(dispositionLabels[value] ?? String(value))
                              : kind === "shippingBasis"
                                ? deliveryTerms(value)
                                : String(value)}
                        </bdi>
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
  ["Verzending geregistreerd", ["shipped", "invoiced", "receipted", "return_requested"]],
  ["Retour ontvangen", ["returned", "credited"]],
  ["Terugbetaling", ["refund_recorded"]],
] as const;

/** Display completed logistics only. No fictional tracking number, arrival date or bank confirmation. */
export function OrderRoute({ portion }: { portion: Portion }) {
  const copy = useShopCopy();
  const phase =
    portion.refund?.state === "confirmed"
      ? phases.length - 1
      : phases.findIndex(([, states]) => states.some((state) => state === portion.state));
  if (phase < 0) return null;
  if (portion.dispatch && phase < 4) return null;
  const delivered =
    portion.shipment?.stage === "delivered" ||
    (!!portion.dispatch &&
      portion.shipments?.length === portion.dispatch.parcels &&
      portion.shipments.every((x) => x.stage === "delivered"));
  // A return can be received without a parcel delivery scan. Never invent that scan.
  const includeDelivery = !!(portion.shipment || portion.dispatch) && (phase === 3 || delivered);
  const steps: string[] = phases.slice(0, phase >= 4 ? 6 : 4).map(([label]) => label);
  const pickup = !!portion.shipment?.events.some((event) => event.stage === "pickup");
  if (includeDelivery)
    steps.splice(
      4,
      0,
      ...(pickup ? [stages.pickup] : []),
      portion.dispatch ? "Alle pakketten bezorgd" : stages.delivered,
    );
  const position =
    phase + (includeDelivery && pickup ? 1 : 0) + (includeDelivery && delivered ? 1 : 0);
  return (
    <ol
      aria-label={copy("Voortgang per verkoper")}
      className="@container flex items-start pt-1 pb-2"
      data-testid={"route-" + portion.sellerId}
    >
      {steps.map((label, i) => (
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

export function Inspection({
  order,
  portion,
  earlier,
  run,
  reload,
}: {
  order: ServerOrder;
  portion: Portion;
  earlier?: number;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const copy = useShopCopy();
  const [disposition, setDisposition] = useState("");
  const item = portion.references.return;
  const lines = order.lines.filter((l) => l.sellerId === portion.sellerId);
  const title = lines.find((l) => l.skuId === item?.lineId)?.title;
  const recalled = order.productNotices?.some((n) =>
    lines.some((l) => l.productId === n.productId),
  );
  if (!portion.inspection || !item || !title) return null;
  const valid = disposition === "held" || (disposition === "released" && !recalled);
  const record = async () => {
    if (!valid) return;
    const result = await commerceApi<{ command: { state: string } }>(
      "orders/" + order.id + "/action",
      {
        sellerId: portion.sellerId,
        action: "inspect",
        round: earlier ?? portion.returnRound,
        payload: { disposition },
      },
    );
    if (result.command.state !== "completed")
      throw Error("De retourcontrole kon niet worden bevestigd. Controleer het magazijn.");
    await reload();
  };
  return (
    <div
      data-testid={"inspection-" + portion.sellerId + (earlier ? "-" + earlier : "")}
      data-state={portion.inspection}
      className="space-y-2 rounded-xl border border-border p-3 text-sm"
    >
      <h4 className="font-bold">{copy("Retourcontrole")}</h4>
      <p>
        {item.quantity} × {copy(title)} · <bdi>{item.lineId}</bdi>
      </p>
      <p role="status" className="rounded-lg bg-surface px-2 py-2 font-semibold">
        {copy(dispositionLabels[portion.inspection])}
      </p>
      {portion.inspection === "quarantine" && (
        <>
          <p className="text-xs text-muted-foreground">
            {copy(
              "Dit besluit geldt voor alle ontvangen stuks van dit artikel. Je kunt het niet wijzigen.",
            )}
          </p>
          {(["held", "released"] as const).map((value) => (
            <label key={value} className="flex items-center gap-2 py-1">
              <input
                type="radio"
                name={
                  "inspection-" +
                  order.id +
                  "-" +
                  portion.sellerId +
                  "-" +
                  (earlier ?? portion.returnRound ?? 1)
                }
                value={value}
                disabled={value === "released" && recalled}
                checked={value === disposition}
                onChange={() => setDisposition(value)}
              />
              {copy(value === "released" ? "Na controle weer verkoopbaar" : "Apart houden")}
            </label>
          ))}
          <button
            className="brv-cta-quiet"
            type="button"
            disabled={!valid}
            onClick={() => void run(record)}
          >
            {copy("Controle vastleggen")}
          </button>
        </>
      )}
    </div>
  );
}

export function ProviderRefund({
  order,
  portion,
  admin,
  run,
  reload,
}: {
  order: ServerOrder;
  portion: Portion;
  admin: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const copy = useShopCopy(),
    format = useShopMoney(),
    t = useShopText(),
    [checked, setChecked] = useState(false);
  const proof = portion.refund;
  if (!proof) return null;
  const confirmed = proof.state === "confirmed";
  const send = async () => {
    if (confirmed || !checked) return;
    try {
      await commerceApi("orders/" + order.id + "/refund-credit", {
        sellerId: portion.sellerId,
        round: portion.returnRound,
      });
    } finally {
      await reload();
    }
  };
  return (
    <section
      className="space-y-3 rounded-xl bg-surface p-4 text-sm"
      data-testid={"provider-refund-" + portion.sellerId}
      data-state={proof.state}
    >
      <h4 className="font-bold">{copy("Terugbetaling via de testsimulator")}</h4>
      <dl className="space-y-1">
        <div className="flex flex-wrap justify-between gap-1">
          <dt>{copy("Artikelwaarde")}</dt>
          <dd>{format(proof.itemsCents)}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-1">
          <dt>{t.shipping}</dt>
          <dd>{format(proof.shippingCents)}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-1 border-t border-border pt-2 font-bold">
          <dt>{t.total}</dt>
          <dd data-testid={"refund-value-" + portion.sellerId}>{format(proof.amountCents)}</dd>
        </div>
      </dl>
      <p role="status" className="font-bold text-primary">
        {copy(
          confirmed
            ? "Terugbetaling bevestigd"
            : proof.state === "checking"
              ? "Wacht op bevestiging"
              : "Nog niet terugbetaald",
        )}
      </p>
      <p className="text-xs">{copy("Geen echt geld overgemaakt.")}</p>
      {admin && !confirmed && (
        <>
          <label className="flex items-start gap-2">
            <input
              className="mt-1"
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.currentTarget.checked)}
            />
            {copy("Ik heb het bedrag en de creditnota gecontroleerd.")}
          </label>
          <button
            type="button"
            className="brv-cta"
            disabled={!checked}
            onClick={() => void run(send)}
          >
            {copy(
              proof.state === "ready" ? "Terugbetaling simuleren" : "Terugbetaling controleren",
            )}
          </button>
        </>
      )}
    </section>
  );
}
