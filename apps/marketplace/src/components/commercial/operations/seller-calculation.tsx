import { FileDown } from "lucide-react";
import { useState } from "react";
import type { CalculationState, ServerOrder } from "../../../lib/commercial/server-adapter";
import { useShopLanguage, useShopMoney, useShopCopy, useShopText } from "../shop/i18n";
const steps: Record<CalculationState, string> = {
  invoice: "Factuur ontbreekt nog",
  cancelled: "Bestelling vervallen",
  review: "Controleer de bedragen en documenten",
  receipt: "Ontvangstboeking ontbreekt nog",
  payment: "Geen bevestiging van de betaalsimulator",
  return: "Retour aangemeld",
  credit: "Creditnota ontbreekt nog",
  provider: "Terugbetaling nog te bevestigen",
  refund: "Terugbetaling nog te boeken",
  matched: "Testbedragen komen overeen",
};
type Portion = ServerOrder["portions"][number];
export function SellerCalculation({ order, portion }: { order: ServerOrder; portion: Portion }) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    lang = useShopLanguage(),
    t = useShopText(),
    [failed, setFailed] = useState(false);
  const calc = portion.illustration;
  if (!calc) return null;
  const rate = new Intl.NumberFormat(lang + "-" + order.country, {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(calc.itemsBps / 10000);
  function row(label: string, amount: number, mark?: string) {
    return (
      <div className="flex flex-wrap justify-between gap-2">
        <dt>{label}</dt>
        <dd
          data-testid={mark ? mark + "-" + portion.sellerId : undefined}
          data-cents={amount}
          className="font-semibold tabular-nums"
        >
          <bdi>{money(amount)}</bdi>
        </dd>
      </div>
    );
  }
  const download = () => {
    if (!calc || !("invoice" in calc)) return;
    setFailed(false);
    try {
      // Deliberately exclude people, addresses, discussions, the other shops and payment identifiers.
      const {
        state,
        version,
        itemsBps,
        currency,
        itemsCents,
        shippingCents,
        invoice,
        invoiceCents,
        credit,
        creditCents,
        creditShippingCents,
        grossFeeCents,
        reversedFeeCents,
        netFeeCents,
        residualCents,
      } = calc;
      const value = {
        type: "borvat.test-calculation.v1",
        testOnly: true,
        payout: false,
        order: order.id,
        seller: portion.sellerId,
        state,
        version,
        itemsBps,
        currency,
        itemsCents,
        shippingCents,
        invoice,
        invoiceCents,
        credit,
        creditCents,
        creditShippingCents,
        grossFeeCents,
        reversedFeeCents,
        netFeeCents,
        residualCents,
        shares: calc.shares.map(({ offerId, skuId, amountCents, feeCents, reversedCents = 0 }) => ({
          offerId,
          skuId,
          amountCents,
          feeCents,
          reversedCents,
        })),
      };
      const link = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
      );
      try {
        link.href = url;
        link.download = "BORVAT-TEST-" + order.id + "-" + portion.sellerId + ".json";
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      setFailed(true);
    }
  };
  return (
    <details
      data-testid={"calculation-" + portion.sellerId}
      data-state={calc.state}
      className="rounded-xl border border-border bg-white px-3 text-[13px]"
    >
      <summary className="cursor-pointer py-3 font-bold text-primary">
        {copy("Kosten per bestelling")} · <bdi>{rate}</bdi>
      </summary>
      <div className="space-y-3 pb-3">
        <p
          className={
            calc.state === "matched"
              ? "font-bold text-emerald-800"
              : calc.state === "review"
                ? "font-bold text-destructive"
                : "font-bold"
          }
        >
          {copy(steps[calc.state])}
        </p>
        <p className="text-xs text-muted-foreground">
          <bdi>{calc.version}</bdi> ·{" "}
          {copy("Testberekening. Alleen op artikelen, zonder btw. Er wordt niets uitbetaald.")}
        </p>
        {"invoice" in calc && (
          <>
            <dl className="space-y-1">
              {row(copy("Artikelwaarde"), calc.itemsCents)}
              {row(t.shipping, calc.shippingCents)}
              {row(copy("Factuur"), calc.invoiceCents)}
              {calc.credit && row(copy("Creditnota"), -calc.creditCents)}
              {calc.creditShippingCents > 0 &&
                row(copy("Waarvan verzendkosten"), -calc.creditShippingCents)}
            </dl>
            <dl className="space-y-1 border-t pt-2">
              {row(copy("Voorbeeldcommissie") + " · " + rate, calc.grossFeeCents, "fee-original")}
              {calc.credit && row(copy("Teruggedraaide commissie"), -calc.reversedFeeCents)}
              {calc.credit && row(copy("Commissie na retour"), calc.netFeeCents, "fee-after")}
            </dl>
            <dl className="rounded-lg bg-surface p-3 font-bold text-primary">
              {row(copy("Na aftrek van de commissie"), calc.residualCents, "fee-residual")}
            </dl>
            {calc.shares.length > 1 && (
              <details>
                <summary className="cursor-pointer py-2">{copy("Commissie per artikel")}</summary>
                <dl>
                  {calc.shares.map((line) => (
                    <div key={line.offerId} className="flex flex-wrap justify-between gap-2 py-1">
                      <dt className="break-all">
                        <bdi>{line.skuId}</bdi>
                      </dt>
                      <dd>
                        <bdi>{money(line.feeCents - (line.reversedCents ?? 0))}</bdi>
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            <button
              type="button"
              onClick={download}
              data-testid={"download-calculation-" + portion.sellerId}
              className="bv-link inline-flex min-h-10 items-center gap-2"
            >
              <FileDown size={16} aria-hidden />
              {copy("Download berekening")} (JSON)
            </button>
            {failed && (
              <p role="alert">{copy("Downloaden is niet gelukt. Probeer het opnieuw.")}</p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
