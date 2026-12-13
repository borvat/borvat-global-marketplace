import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { commerceApi, type ServerOrder } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate } from "../shop/i18n";
import { ShopDialog } from "../shop/shop-header";

const reasons = {
  labelling: "Informatie op het etiket",
  manufacturer: "Melding van de fabrikant",
  safety: "Veiligheidsmelding",
};
export const issues = {
  incomplete: "Onvolledige productgegevens",
  restricted: "Artikel met verkoopbeperking",
  contacts: "Contactgegevens ontbreken",
  instructions: "Productinstructies ontbreken",
  recall: "Teruggeroepen",
};
export type ProductControl = {
  productId: string;
  model: string | null;
  title: string;
  offers: number;
  issue: keyof typeof issues | null;
  reason: keyof typeof reasons | null;
  created: number | null;
  affected: number;
  seen: number;
};
type Load = {
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
};
export function RecallPanel({
  products,
  run,
  reload,
  busy,
}: Load & { products: ProductControl[]; busy: boolean }) {
  const copy = useShopCopy(),
    date = useShopDate();
  const [chosen, setChosen] = useState<ProductControl | null>(null);
  return (
    <details className="op-panel" data-testid="recall-control">
      <summary className="cursor-pointer text-lg font-bold">
        {copy("Productcontrole")} · {products.length}
      </summary>
      <p className="op-panel-info mt-3">
        {copy(
          "Betrokken bestellingen krijgen een melding in de winkel. Er wordt geen e-mail verstuurd.",
        )}
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {products.map((item) => (
          <article
            key={item.productId}
            className="min-w-0 space-y-3 rounded-xl border border-border p-3 text-sm"
            data-testid={"product-control-" + item.productId}
          >
            <h3 className="font-bold">
              {copy(item.title)} · <bdi>{item.model ?? item.productId}</bdi>
            </h3>
            {item.issue && <p className="text-destructive">{copy(issues[item.issue])}</p>}
            {item.reason ? (
              <div data-testid={"recall-summary-" + item.productId} className="space-y-1">
                <strong className="text-destructive">
                  {copy("Teruggeroepen")} · {copy(reasons[item.reason])}
                </strong>
                {item.created != null && <p>{date.format(new Date(item.created))}</p>}
                <p>
                  {copy("Betrokken bestellingen")}{" "}
                  <b data-testid={"recall-count-" + item.productId}>{item.affected}</b>
                </p>
                <p>
                  {copy("Gelezen door de koper")}{" "}
                  <b data-testid={"recall-reads-" + item.productId}>{item.seen}</b>
                </p>
              </div>
            ) : (
              <button
                className="brv-cta-quiet"
                data-testid={"recall-start-" + item.productId}
                type="button"
                disabled={busy}
                onClick={() => setChosen(item)}
              >
                {copy("Testartikel terugroepen")}
              </button>
            )}
          </article>
        ))}
      </div>
      {chosen && (
        <ShopDialog title={copy("Terugroepactie")} close={() => setChosen(null)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const reason = new FormData(e.currentTarget).get("reason");
              setChosen(null);
              void run(async () => {
                await commerceApi("admin/recalls", { productId: chosen.productId, reason });
                await reload();
              });
            }}
          >
            <p className="font-bold">
              {copy(chosen.title)} · <bdi>{chosen.model ?? chosen.productId}</bdi>
            </p>
            <p>
              {copy(
                "Alle aanbiedingen voor dit product verdwijnen. Je kunt dit in deze test niet ongedaan maken.",
              )}
            </p>
            <label className="block text-sm font-bold">
              {copy("Reden voor de terugroepactie")}
              <select
                className="mt-2 block h-11 w-full rounded-md border border-input bg-white px-2 font-normal"
                name="reason"
                required
                defaultValue=""
                data-testid="recall-reason"
              >
                <option value="" disabled>
                  —
                </option>
                {Object.entries(reasons).map(([key, label]) => (
                  <option key={key} value={key}>
                    {copy(label)}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={busy}
              type="submit"
              className="rounded-lg bg-destructive px-4 py-3 text-sm font-bold text-white"
              data-testid="recall-confirm"
            >
              {copy("Terugroepactie bevestigen")}
            </button>
          </form>
        </ShopDialog>
      )}
    </details>
  );
}
export function ProductNotices({
  order,
  buyer,
  run,
  reload,
}: Load & { order: ServerOrder; buyer: boolean }) {
  const copy = useShopCopy(),
    date = useShopDate();
  return order.productNotices?.map((notice) => {
    const line = order.lines.find((l) => l.productId === notice.productId);
    if (!line) return null;
    return (
      <div
        key={notice.productId}
        className="mt-4 space-y-2 rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950"
        data-testid={"recall-notice-" + notice.productId}
      >
        <h3 className="flex items-center gap-2 font-bold">
          <TriangleAlert aria-hidden size={18} />
          {copy("Terugroepactie")}
        </h3>
        <p>
          <strong>{copy(line.title)}</strong> · {copy(reasons[notice.reason])}
        </p>
        <p>
          {copy(
            "Testmelding. Dit artikel is uit de winkel gehaald. De terugroepactie wijzigt je betaling niet.",
          )}
        </p>
        <p>{date.format(new Date(notice.createdAt))}</p>
        {notice.seenAt ? (
          <p data-testid="recall-acknowledged">
            {copy("Gelezen door de koper")} · {date.format(new Date(notice.seenAt))}
          </p>
        ) : (
          buyer && (
            <button
              type="button"
              className="brv-cta-quiet"
              data-testid={"recall-read-" + notice.productId}
              onClick={() =>
                void run(async () => {
                  await commerceApi("orders/" + order.id + "/recall-seen", {
                    productId: notice.productId,
                  });
                  await reload();
                })
              }
            >
              {copy("Ik heb de melding gelezen")}
            </button>
          )
        )}
      </div>
    );
  });
}
