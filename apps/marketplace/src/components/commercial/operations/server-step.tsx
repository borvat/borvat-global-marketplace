import { ReturnCount } from "./merchant/return-count";
import { ParcelName, PlanChoice } from "./parcel-plan";
import { useState } from "react";
import { commerceApi, type ServerOrder } from "../../../lib/commercial/server-adapter";
import { useShopCopy } from "../shop/i18n";
const nextAction: Record<string, string> = {
  pending_reservation: "reserve",
  reserved: "pick",
  picked: "pack",
  packed: "ship",
  shipped: "invoice",
  invoiced: "receipt",
  receipted: "return",
  return_requested: "return",
  returned: "credit",
  credited: "refund",
};
const labels: Record<string, string> = {
  reserve: "Voorraad reserveren",
  pick: "Verzamelen",
  pack: "Verpakken",
  ship: "Leverbon boeken",
  invoice: "Factuur boeken",
  return: "Ontvangst retour boeken",
  credit: "Creditnota boeken",
  receipt: "Testontvangst in Accounting boeken",
  refund: "Testterugbetaling in Accounting boeken",
};

type Portion = ServerOrder["portions"][number];

export function ServerStep({
  order,
  portion,
  run,
  reload,
}: {
  order: ServerOrder;
  portion: Portion;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const copy = useShopCopy();
  const lines = order.lines.filter((line) => line.sellerId === portion.sellerId);
  const [selected, setSelected] = useState(portion.returnNotice?.offerId ?? lines[0]?.offerId),
    [entered, setQuantity] = useState(portion.returnNotice?.units ?? 1),
    [count, setCount] = useState("");
  const check = portion.testReturnScan && portion.returnNotice;
  const quantity = check ? (/^[1-9][0-9]*$/.test(count) ? Number(count) : 0) : entered;
  const item = lines.find((line) => line.offerId === selected);
  const priorUnits = (portion.priorReturns ?? []).reduce(
    (sum, entry) => sum + (entry.return.lineId === item?.skuId ? Number(entry.return.quantity) : 0),
    0,
  );
  const limit = item ? Math.max(0, item.quantity * item.packQuantity - priorUnits) : 0;
  const [parcels, selectCount] = useState(1);
  const action = portion.dispatch?.step ?? nextAction[portion.state];
  const planned = action === "pick" && !!portion.parcelPlans?.[parcels] && !!portion.parcelLimit;
  const batch = portion.dispatch?.step
    ? { parcel: portion.dispatch.parcel, parcels: portion.dispatch.parcels }
    : planned
      ? { parcel: 1, parcels }
      : undefined;
  if (!action || order.cancellationRequested || portion.returnReview) return null;
  if (
    ["reserve", "pick", "pack", "ship"].includes(action) &&
    order.productNotices?.some((n) => lines.some((l) => l.productId === n.productId))
  )
    return null;
  if (["pick", "pack", "ship"].includes(action) && order.payment.status !== "succeeded") {
    return <p className="text-sm">{copy("De betaling is nog niet bevestigd.")}</p>;
  }
  if (
    action === "refund" &&
    order.payment.mode.startsWith("provider:") &&
    portion.refund?.state !== "confirmed"
  ) {
    return (
      <p className="text-sm">
        {copy("Wacht op bevestiging van de testaanbieder voordat je de terugbetaling boekt.")}
      </p>
    );
  }
  if (action === "invoice" && (portion.invoiceBlocked ?? !!order.shippingCents)) {
    return (
      <p className="text-sm">
        {copy("Boeking geblokkeerd: de koppeling van verzendkosten met Accounting ontbreekt.")}
      </p>
    );
  }
  const matchesNotice =
    !portion.returnNotice ||
    (selected === portion.returnNotice.offerId && quantity === portion.returnNotice.units);
  const valid =
    action !== "return" ||
    (item &&
      lines.filter((l) => l.skuId === item.skuId).length === 1 &&
      matchesNotice &&
      Number.isInteger(quantity) &&
      quantity > 0 &&
      quantity <= limit);
  const act = async () => {
    if (!valid) return;
    const result = await commerceApi<{ command: { state: string } }>(
      "orders/" + order.id + "/action",
      {
        sellerId: portion.sellerId,
        round: portion.returnRound,
        action,
        payload: action === "return" ? { quantity, lineId: item!.skuId } : (batch ?? {}),
      },
    );
    if (batch) await reload();
    if (result.command.state !== "completed")
      throw new Error(
        result.command.state === "unknown"
          ? "Uitkomst nog onbekend. Controleer opnieuw met dezelfde actie; niet opnieuw bestellen."
          : "De gekoppelde dienst heeft de actie geweigerd.",
      );
    if (!batch) await reload();
  };
  return (
    <div className="space-y-3 border-t border-border pt-3">
      {action === "pick" && portion.parcelLimit && (
        <PlanChoice portion={portion} lines={lines} selected={parcels} change={selectCount} />
      )}
      {action === "return" && check && item && (
        <ReturnCount
          seller={portion.sellerId}
          title={copy(item.title)}
          sku={item.skuId}
          expected={check.units}
          value={count}
          change={setCount}
          valid={!!valid}
        />
      )}
      {action === "return" && check && !item && (
        <p role="alert">{copy("Controleer het artikel en aantal op de retourmelding.")}</p>
      )}
      {action === "return" && !check && (
        <>
          <label className="block text-sm">
            {copy("Artikel voor retour")}
            <select
              data-testid={"return-line-" + portion.sellerId}
              className="mt-1 block w-full min-w-0 rounded-md border bg-background p-2"
              value={selected}
              onChange={(e) => {
                setSelected(e.target.value);
                setQuantity(1);
              }}
            >
              {lines.map((l) => (
                <option key={l.offerId} value={l.offerId}>
                  {copy(l.title)} · {l.skuId}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            {copy("Aantal retour")} {limit > 1 ? `(1–${limit})` : `(${limit})`}
            <input
              data-testid={"return-count-" + portion.sellerId}
              className="mt-1 block h-10 w-24 rounded-md border bg-background px-3"
              type="number"
              min={1}
              max={limit}
              value={quantity || ""}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </label>
          {!valid && (
            <p role="alert">
              {copy(
                matchesNotice
                  ? "Kies een geleverd artikel en een geldig aantal."
                  : "Controleer het artikel en aantal op de retourmelding.",
              )}
            </p>
          )}
        </>
      )}
      <button
        className="brv-cta"
        type="button"
        disabled={!valid}
        data-testid={"step-" + portion.sellerId + "-" + action}
        onClick={() => void run(act)}
      >
        {copy(labels[action])}
        {batch && (
          <span>
            {" "}
            · <ParcelName i={batch.parcel} count={batch.parcels} />
          </span>
        )}
      </button>
    </div>
  );
}
