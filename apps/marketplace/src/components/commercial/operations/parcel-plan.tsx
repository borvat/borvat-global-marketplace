import { Package, PackageCheck } from "lucide-react";
import type { ServerOrder } from "../../../lib/commercial/server-adapter";
import { useShopCopy } from "../shop/i18n";

type Portion = ServerOrder["portions"][number];
type Items = ServerOrder["lines"];
export function Contents({
  lines,
  packs,
  operator = false,
}: {
  lines: Items;
  packs: number[];
  operator?: boolean;
}) {
  const copy = useShopCopy();
  return (
    <div>
      <p className="mb-1 text-xs text-muted-foreground">
        {copy("Verpakkingen × stuks per verpakking")}
      </p>
      <ul className="space-y-2 text-sm [overflow-wrap:anywhere]">
        {lines.map((line, index) => (
          <li key={line.offerId} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
            <div className="min-w-0 flex-1">
              <span className="font-medium">{copy(line.title)}</span>
              {line.variant && (
                <span className="text-muted-foreground"> · {copy(line.variant)}</span>
              )}
              {operator && (
                <bdi className="block font-mono text-xs text-muted-foreground" dir="ltr">
                  {line.skuId}
                </bdi>
              )}
            </div>
            <bdi dir="ltr" className="font-bold tabular-nums" data-testid="parcel-quantity">
              {packs[index]} × {line.packQuantity}
            </bdi>
          </li>
        ))}
      </ul>
    </div>
  );
}
export function ParcelName({ i, count }: { i: number; count: number }) {
  const copy = useShopCopy();
  return (
    <>
      {copy("Pakket")}{" "}
      <bdi dir="ltr">
        {i} / {count}
      </bdi>
    </>
  );
}
export function PlanChoice({
  portion,
  lines,
  selected,
  change,
}: {
  portion: Portion;
  lines: Items;
  selected: number;
  change: (n: number) => void;
}) {
  const copy = useShopCopy();
  const options = portion.parcelPlans;
  if (!options || !portion.parcelLimit) return null;
  return (
    <div className="space-y-3 rounded-xl border border-border p-3 text-sm">
      <label className="block font-bold">
        {copy("Aantal pakketten")}
        <select
          className="mt-1 block w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5 font-normal"
          data-testid={"split-" + portion.sellerId}
          value={selected}
          onChange={(e) => change(Number(e.currentTarget.value))}
        >
          <option value={1}>{copy("Samen in één pakket")}</option>
          {Object.keys(options).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {options[selected] && (
        <>
          <div
            className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr))]"
            aria-live="polite"
            data-testid={"parcel-preview-" + portion.sellerId}
          >
            {options[selected].map((packs, i) => (
              <div key={i} className="rounded-lg bg-surface p-3">
                <p className="mb-2 flex items-center gap-1.5 font-bold text-primary">
                  <Package aria-hidden size={16} />
                  <ParcelName i={i + 1} count={selected} />
                </p>
                <Contents lines={lines} packs={packs} operator />
                <p className="mt-2 border-t border-border pt-2 text-xs font-semibold">
                  {copy("Stuks in dit pakket")} ·{" "}
                  {lines.reduce((n, l, i) => n + packs[i] * l.packQuantity, 0)}
                </p>
              </div>
            ))}
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            {copy(
              "Je legt de indeling vast bij de eerste verzamelstap. De verzendkosten blijven gelijk.",
            )}
          </p>
        </>
      )}
    </div>
  );
}

export function ParcelSummary({ portion, buyer }: { portion: Portion; buyer: boolean }) {
  const copy = useShopCopy(),
    dispatch = portion.dispatch;
  if (!dispatch) return null;
  const delivered = portion.shipments?.filter((x) => x.stage === "delivered").length ?? 0;
  const counts = [
    [copy("Verzonden pakketten"), dispatch.shipped],
    [copy("Bezorgde pakketten"), delivered],
  ] as const;
  return (
    <section
      data-testid={"parcel-progress-" + portion.sellerId}
      aria-label={copy("Verzending in delen")}
      className="rounded-xl bg-surface p-3 text-sm"
    >
      <div className="flex items-center gap-2 font-bold text-primary">
        <PackageCheck aria-hidden size={19} />
        {copy("Afzonderlijke pakketten")}
      </div>
      {buyer && (
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          {copy("Elk pakket heeft een eigen bezorgstatus. De verzendkosten blijven gelijk.")}
        </p>
      )}
      <dl className="mt-3 flex flex-wrap gap-4">
        {counts.map(([title, n]) => (
          <div
            key={title}
            className="grid min-w-0 flex-1 basis-32 grid-cols-[1fr_auto] items-start gap-x-2 text-xs"
          >
            <dt>{title}</dt>
            <dd className="font-bold tabular-nums">
              <bdi dir="ltr">
                {n} / {dispatch.parcels}
              </bdi>
            </dd>
            <dd aria-hidden className="col-span-full mt-1 flex gap-1">
              {Array.from({ length: dispatch.parcels }, (_, i) => (
                <span
                  key={i}
                  className={"h-1.5 flex-1 rounded-full " + (i < n ? "bg-primary" : "bg-slate-300")}
                />
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
