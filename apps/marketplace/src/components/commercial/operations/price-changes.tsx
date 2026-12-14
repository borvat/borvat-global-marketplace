import { useShopCopy, useShopMoney, useShopText, useShopLanguage } from "../shop/i18n";
import type { PriceLine } from "../../../lib/commercial/price-files";
import type { OperatorOffer } from "./server-offers";

export function PriceChanges({ lines, offers }: { lines: PriceLine[]; offers: OperatorOffer[] }) {
  const money = useShopMoney(),
    copy = useShopCopy(),
    t = useShopText();
  const percentage = new Intl.NumberFormat(useShopLanguage(), {
    style: "percent",
    signDisplay: "exceptZero",
    maximumFractionDigits: 2,
  });
  const byId = new Map(offers.map((o) => [o.id, o]));
  return (
    <ul
      data-testid="price-changes"
      className="my-3 max-h-[55vh] space-y-2 overflow-y-auto rounded-xl"
      tabIndex={0}
      aria-label={copy("Prijswijzigingen")}
    >
      {lines.map((l) => {
        const item = byId.get(l.offerId),
          diff = l.after - l.before;
        return (
          <li
            key={l.offerId}
            className="grid min-w-0 gap-2 rounded-xl border border-border bg-white p-3 md:grid-cols-2 md:items-center"
          >
            <div className="min-w-0">
              <b>{item ? copy(item.info.title) : <bdi>{l.offerId}</bdi>}</b>
              {item && (
                <p className="mt-1 text-xs text-muted-foreground">
                  <bdi>{item.sku}</bdi> · {t.perPack(item.pack)} · v{l.version}
                </p>
              )}
            </div>
            <dl className="grid min-w-0 grid-cols-2 gap-2 tabular-nums sm:grid-cols-3">
              <div>
                <dt className="text-xs">{copy("Huidige prijs")}</dt>
                <dd className="font-semibold">
                  <bdi>{money(l.before)}</bdi>
                </dd>
              </div>
              <div>
                <dt className="text-xs">{copy("Nieuwe prijs")}</dt>
                <dd className="font-bold text-primary">
                  <bdi>{money(l.after)}</bdi>
                </dd>
              </div>
              <div className="col-span-2 bg-slate-50 rounded-lg p-1.5 sm:col-span-1">
                <dt className="text-xs">{copy("Verschil")}</dt>
                <dd className="font-semibold">
                  <bdi>
                    {diff > 0 ? "+" : ""}
                    {money(diff)}
                  </bdi>{" "}
                  <bdi className="text-xs">({percentage.format(diff / l.before)})</bdi>
                </dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
