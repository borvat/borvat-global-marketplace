import type { ServerOrder, EarlierReturn } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate, useShopMoney } from "../shop/i18n";
import { HandInRecord } from "./merchant/hand-in-evidence";
import { Inspection, OrderEvidence } from "./order-evidence";

type Portion = ServerOrder["portions"][number];
function priorStatus(portion: Portion, entry: EarlierReturn): Portion["inspection"] {
  if (!portion.canInspectEarlier) return;
  const status = entry.inspect?.disposition ?? entry.return.disposition;
  return status === "quarantine" || status === "released" || status === "held" ? status : undefined;
}

export function EarlierReturns({
  order,
  portion,
  operator,
  run,
  reload,
}: {
  order: ServerOrder;
  portion: Portion;
  operator: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const copy = useShopCopy(),
    date = useShopDate(),
    money = useShopMoney();
  const earlier = portion.priorReturns;
  if (portion.returnReview)
    return (
      <p role="status" className="bv-notice text-sm" data-testid="return-review">
        {copy("We controleren je retouren. Het bijgewerkte bedrag is nog niet beschikbaar.")}
      </p>
    );
  if (!earlier?.length) return null;
  return (
    <section
      aria-label={copy("Eerdere retouren")}
      className="space-y-2"
      data-testid={"earlier-" + portion.sellerId}
    >
      <h4 className="font-bold text-sm">{copy("Eerdere retouren")}</h4>
      <ol className="space-y-2">
        {earlier.map((entry, i) => {
          const round = i + 1;
          const row = portion.settledReturns?.find((x) => x.round === round);
          if (!row) return null;
          const line = order.lines.find(
            (l) => l.sellerId === portion.sellerId && l.skuId === row.skuId,
          );
          const handIn = portion.priorHandIns?.find((scan) => scan.round === round);
          const inspection = priorStatus(portion, entry);
          const { notice, ...references } = entry;
          const previous = { ...portion, references, inspection };
          return (
            <li
              key={round}
              className="rounded-xl border border-border px-3 text-sm"
              data-round={round}
            >
              <div className="flex flex-wrap justify-between gap-1 pt-3">
                <h5 className="font-bold">
                  {copy("Retour")} {round}
                </h5>
                <bdi className="font-bold tabular-nums text-primary" data-cents={row.amountCents}>
                  {money(row.amountCents)}
                </bdi>
              </div>
              <p className="mt-1">
                {row.units} × {copy(line?.title ?? row.skuId)}
              </p>
              <p className="text-xs text-muted-foreground">
                <bdi>{row.skuId}</bdi>
                {notice && (
                  <>
                    {" "}
                    ·{" "}
                    <time dateTime={notice.requestedAt}>
                      {date.format(new Date(notice.requestedAt))}
                    </time>
                  </>
                )}
              </p>
              {handIn && <HandInRecord scan={handIn} earlier received />}
              <p className="py-2 text-xs font-semibold">
                {copy(
                  row.source === "accounting"
                    ? "Testterugbetaling geboekt"
                    : "Terugbetaling bevestigd",
                )}
              </p>
              {operator && (
                <div className="pb-3 space-y-2">
                  {inspection && (
                    <Inspection
                      order={order}
                      portion={previous}
                      earlier={round}
                      run={run}
                      reload={reload}
                    />
                  )}
                  <OrderEvidence portion={previous} earlier={round} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <h4 className="pt-2 text-sm font-bold" data-testid="current-return">
        {copy("Retour")} {portion.returnRound}
      </h4>
    </section>
  );
}
