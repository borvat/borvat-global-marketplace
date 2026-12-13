import { useState } from "react";
import { Truck, CircleAlert, CheckCircle2 } from "lucide-react";
import {
  commerceApi,
  type ParcelStage,
  type ServerOrder,
} from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate } from "../shop/i18n";
import { stages } from "../shop/parcel-labels";
type Portion = ServerOrder["portions"][number];
export function PackageTimeline({
  orderId,
  portion,
  buyer,
  run,
  reload,
}: {
  orderId: string;
  portion: Portion;
  buyer: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const copy = useShopCopy(),
    date = useShopDate();
  const [update, setUpdate] = useState<ParcelStage | "">("");
  const parcel = portion.shipment;
  if (!parcel) return null;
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
      data-testid={"parcel-" + portion.sellerId}
      data-state={parcel.stage}
      className="rounded-xl border border-border px-3 text-sm"
    >
      <summary className="cursor-pointer py-3 font-semibold text-primary">
        {copy(buyer ? "Volg je pakket" : "Pakketgegevens")}
        <span
          className={
            "mt-2 flex items-center gap-2 rounded-lg px-2 py-2 " +
            (delayed ? "bg-amber-50 text-amber-950" : "bg-surface text-foreground")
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
            </li>
          ))}
        </ol>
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
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
