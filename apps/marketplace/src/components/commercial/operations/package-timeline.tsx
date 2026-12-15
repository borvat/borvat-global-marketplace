import { useState } from "react";
import { Contents, ParcelName, ParcelSummary } from "./parcel-plan";
import { Truck, CircleAlert, CheckCircle2, Package } from "lucide-react";
import {
  commerceApi,
  type ParcelStage,
  type TrackedParcel,
  type ServerOrder,
} from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate } from "../shop/i18n";
import { stages } from "../shop/parcel-labels";
import { useMerchant } from "./merchant/format";
type Portion = ServerOrder["portions"][number];
type Props = {
  order: ServerOrder;
  portion: Portion;
  buyer: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
};
export function PackageTimeline(props: Props) {
  const { order, portion, buyer } = props;
  const { dispatch, shipment, shipments } = portion;
  const copy = useShopCopy();
  const lines = order.lines.filter((line) => line.sellerId === portion.sellerId);
  if (!dispatch) return shipment ? <Timeline {...props} parcel={shipment} /> : null;
  const plan = portion.parcelPlans?.[dispatch.parcels];
  return (
    <div className="space-y-3">
      <ParcelSummary portion={portion} buyer={buyer} />
      <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
        {plan?.map((packs, index) => {
          const n = index + 1;
          const parcel = shipments?.find((row) => row.parcel === n);
          return parcel ? (
            <Timeline key={parcel.id} {...props} parcel={parcel} number={n} packs={parcel.packs} />
          ) : (
            <details
              key={"pending" + n}
              className="min-w-0 rounded-xl border border-dashed border-border px-3 text-sm"
              data-testid={"pending-" + portion.sellerId + "-" + n}
            >
              <summary className="cursor-pointer py-3 font-bold text-primary">
                <ParcelName i={n} count={dispatch.parcels} />
                <span className="mt-2 flex items-center gap-2 rounded-lg bg-surface px-2 py-2 font-medium text-foreground">
                  <Package size={17} className="shrink-0" aria-hidden />
                  {copy(
                    n === dispatch.parcel && dispatch.step !== "pick"
                      ? "Pakket wordt klaargemaakt"
                      : "Dit pakket is nog niet verzonden.",
                  )}
                </span>
              </summary>
              <div className="pb-3">
                <Contents lines={lines} packs={packs} operator={!buyer} />
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
function Timeline({
  order,
  portion,
  buyer,
  run,
  reload,
  parcel,
  number,
  packs,
}: Props & { parcel: TrackedParcel; number?: number; packs?: number[] }) {
  const orderId = order.id;
  const { t } = useMerchant();
  const copy = useShopCopy(),
    date = useShopDate();
  const [update, setUpdate] = useState<ParcelStage | "">("");
  const delayed = parcel.stage === "delay" || parcel.stage === "attempted";
  const Icon = delayed ? CircleAlert : parcel.stage === "delivered" ? CheckCircle2 : Truck;
  const submit = async () => {
    if (!update || !parcel.next.includes(update)) return;
    try {
      await commerceApi("orders/" + orderId + "/test-shipment", {
        parcel: parcel.id,
        stage: update,
        version: parcel.version,
        sellerId: portion.sellerId,
      });
    } finally {
      setUpdate("");
      await reload();
    }
  };
  return (
    <details
      data-testid={"parcel-" + portion.sellerId + (number ? "-" + number : "")}
      data-state={parcel.stage}
      className="min-w-0 rounded-xl border border-border px-3 text-sm"
    >
      <summary className="cursor-pointer py-3 font-semibold text-primary">
        {number && portion.dispatch ? (
          <ParcelName i={number} count={portion.dispatch.parcels} />
        ) : (
          copy(buyer ? "Volg je pakket" : "Pakketgegevens")
        )}
        <span
          className={
            "mt-2 flex items-center gap-2 rounded-lg px-2 py-2 " +
            (delayed
              ? "bg-amber-50 text-amber-950"
              : parcel.stage === "delivered"
                ? "bg-emerald-50 text-emerald-950"
                : "bg-surface text-foreground")
          }
        >
          <Icon size={17} className="shrink-0" aria-hidden />
          {copy(stages[parcel.stage])}
        </span>
      </summary>
      <div className="space-y-3 pb-3">
        <div className="flex flex-wrap justify-between gap-1 text-xs">
          <bdi dir="ltr" className="font-mono">
            {parcel.id}
          </bdi>
          <span>
            {copy("Stuks in dit pakket")} · {parcel.units}
          </span>
        </div>
        {packs && (
          <Contents
            lines={order.lines.filter((line) => line.sellerId === portion.sellerId)}
            packs={packs}
            operator={!buyer}
          />
        )}
        <ol className="ms-2 border-s-2 border-border">
          {parcel.events.map((event, index) => (
            <li className="relative ps-4 pb-3 last:pb-0" key={event.stage}>
              <span
                aria-hidden
                className={
                  "absolute -start-[6px] top-1 size-2.5 rounded-full " +
                  (index === parcel.events.length - 1 ? "bg-primary" : "bg-slate-400")
                }
              />
              <p className={index === parcel.events.length - 1 ? "font-bold" : ""}>
                {copy(stages[event.stage])}
              </p>
              <time className="text-xs text-muted-foreground" dateTime={event.at}>
                {date.format(new Date(event.at))}
              </time>
              {event.reportedAt && (
                <p className="text-xs text-muted-foreground">
                  {t("reportedLate")} ·{" "}
                  <time dateTime={event.reportedAt}>{date.format(new Date(event.reportedAt))}</time>
                </p>
              )}
              {event.correctedFrom && (
                <p className="text-xs text-muted-foreground">
                  {t("corrected")} · {t("initial")}{" "}
                  <time dateTime={event.correctedFrom}>
                    {date.format(new Date(event.correctedFrom))}
                  </time>
                </p>
              )}
            </li>
          ))}
        </ol>
        {parcel.receiptReview && <p role="status">{t("receiptCheck")}</p>}
        {parcel.awaitingEvidence && <p role="status">{t("proofWait")}</p>}
        <p className="text-xs text-muted-foreground">
          {copy("Alleen testberichten. Er is geen pakket verzonden.")}
        </p>
        {buyer && delayed && (
          <p className="text-sm">{copy("Vraag de verkoper hieronder om hulp bij je bezorging.")}</p>
        )}
        {parcel.next.length > 0 && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="block min-w-0 text-xs font-bold">
              {copy("Kies een testbericht")}
              {number && (
                <span className="sr-only">
                  {" "}
                  · {copy("Pakket")} {number}
                </span>
              )}
              <select
                className="mt-1 block max-w-full rounded-lg border border-border bg-background px-2 py-2.5 text-sm font-normal"
                value={update}
                onChange={(e) => setUpdate(e.currentTarget.value as ParcelStage | "")}
              >
                <option value="">—</option>
                {parcel.next.map((stage) => (
                  <option value={stage} key={stage}>
                    {copy(stages[stage])}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="brv-cta-quiet"
              disabled={!update || !parcel.next.includes(update)}
              onClick={() => void run(submit)}
            >
              {copy("Vervoerder simuleren")}
              {number && (
                <span className="sr-only">
                  {" "}
                  · {copy("Pakket")} {number}
                </span>
              )}
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
