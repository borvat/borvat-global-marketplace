import { useShopCopy, useShopMoney, useShopText } from "./i18n";
import type { priceImpact } from "../../../lib/commercial/basket";

export function PriceImpact({
  comparison,
}: {
  comparison: NonNullable<ReturnType<typeof priceImpact>>;
}) {
  const { before, after, shippingOutweighsSaving } = comparison;
  const t = useShopText(),
    money = useShopMoney(),
    copy = useShopCopy();
  return (
    <section
      className={
        "min-w-0 rounded-xl border p-3 text-sm [overflow-wrap:anywhere] " +
        (shippingOutweighsSaving ? "border-amber-300 bg-amber-50" : "border-blue-200 bg-blue-50")
      }
      data-testid="price-impact"
    >
      <h2
        role="status"
        className={"font-bold " + (shippingOutweighsSaving ? "text-amber-950" : "text-primary")}
      >
        {copy(
          shippingOutweighsSaving
            ? "De artikelen zijn goedkoper, maar met bezorging betaal je meer."
            : "Wat verandert er in je mandje?",
        )}
      </h2>
      <table className="mt-2 w-full table-fixed text-start text-xs tabular-nums sm:text-sm">
        <caption className="caption-bottom pt-2 text-start text-xs">
          {copy(
            "Voor beide bedragen rekenen we met de huidige standaardbezorging en dezelfde aantallen.",
          )}
        </caption>
        <thead>
          <tr>
            <td />
            <th scope="col" className="p-1 text-end">
              {copy("Met vorige prijzen")}
            </th>
            <th scope="col" className="p-1 text-end">
              {copy("Met nieuwe prijzen")}
            </th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ["items", t.subtotal],
              ["shipping", t.shipping],
              ["total", t.total],
            ] as const
          ).map(([key, title]) => (
            <tr className={key === "total" ? "border-t border-slate-300 font-bold" : ""} key={key}>
              <th scope="row" className="py-1 text-start font-medium">
                {title}
              </th>
              <td className="p-1 text-end" data-testid={"before-" + key}>
                <bdi>{money(before[key])}</bdi>
              </td>
              <td className="p-1 text-end" data-testid={"after-" + key}>
                <bdi>{money(after[key])}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
