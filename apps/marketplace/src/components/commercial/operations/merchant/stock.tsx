import { useState, type ReactNode } from "react";
import {
  Boxes,
  ScanBarcode,
  Download,
  PackageCheck,
  ChevronRight,
  BadgeEuro,
  Tags,
} from "lucide-react";
import { gtinKey } from "../../../../../../../packages/markets/gtin.mjs";
import { useShopCopy, useShopText } from "../../shop/i18n";
import { normalizeSearch } from "../../../../lib/commercial/product-listing";
import {
  groupPicks,
  pickScope,
  pickingCSV,
  displayCode,
  type StockData,
  type StockItem,
} from "../../../../lib/commercial/merchant-stock";
import type { OperatorOffer } from "../server-offers";
import { useMerchant } from "./format";
import { usePackCount } from "./use-pack-count";
import { PackScan, PackButtons } from "./count-packs";

type Props = { stock: StockData | null; offers: OperatorOffer[] };
function Label({ offer, item }: { offer: OperatorOffer; item: StockItem }) {
  const copy = useShopCopy(),
    { t } = useMerchant();
  return (
    <div className="md-title">
      <strong>{copy(offer.info.title)}</strong>
      <small>
        <bdi>{item.sku}</bdi>
        {offer.info.variant !== "Voorbeeldvariant" && " · " + copy(offer.info.variant)} ·{" "}
        {t("each")} {item.pack}
      </small>
      {item.gtin && (
        <small>
          {item.gtin.startsWith("0") && (
            <>
              <bdi>EAN {displayCode(item.gtin)}</bdi> ·{" "}
            </>
          )}
          <bdi>GTIN-14 {item.gtin}</bdi>
        </small>
      )}
    </div>
  );
}
function Notice() {
  const { t } = useMerchant();
  return (
    <p role="status" className="md-paper">
      {t("noStock")}
    </p>
  );
}
export function Inventory({ stock, offers }: Props) {
  const { t, time, money } = useMerchant(),
    copy = useShopCopy(),
    text = useShopText();
  const [query, search] = useState(""),
    [low, filter] = useState(false),
    [size, limit] = useState(7);
  if (!stock) return <Notice />;
  const map = new Map(offers.map((o) => [o.id, o]));
  const q = query.trim();
  const code = gtinKey(q);
  const rows = stock.items
    .flatMap((item) => {
      const o = map.get(item.offer);
      if (!o) return [];
      const packs = item.units === null ? null : Math.floor(item.units / item.pack);
      if (low && (packs === null || packs > 5)) return [];
      if (
        q &&
        item.sku !== q &&
        (code
          ? item.gtin !== code
          : /^\d+$/.test(q) ||
            !normalizeSearch(
              [o.id, o.sku, copy(o.info.title), copy(o.info.variant)].join(" "),
            ).includes(normalizeSearch(q)))
      )
        return [];
      return [{ item, o, packs }];
    })
    .sort((a, b) => (a.packs ?? -1) - (b.packs ?? -1) || a.item.sku.localeCompare(b.item.sku));
  return (
    <section className="md-paper" data-testid="merchant-stock">
      <div className="md-spread">
        <h2 className="md-heading">
          <Boxes size={21} aria-hidden />
          {t("shelf")} <span>{rows.length}</span>
        </h2>
        <small className="md-muted">
          {time(stock.asOf)} · <bdi>{stock.company}</bdi>
        </small>
      </div>
      <p className="md-muted">{t("stockNote")}</p>
      <div className="md-stock-search">
        <label>
          <ScanBarcode size={20} aria-hidden />
          <input
            data-testid="stock-search"
            type="search"
            autoComplete="off"
            placeholder={t("scan")}
            aria-label={t("scan")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              limit(7);
            }}
          />
        </label>
        <button
          type="button"
          className="md-outline"
          aria-pressed={low}
          data-testid="stock-low"
          onClick={() => {
            filter(!low);
            limit(7);
          }}
        >
          {t("lowStock")}
        </button>
      </div>
      <div className="md-stock-list">
        {rows.slice(0, size).map(({ o, item, packs }) => (
          <article
            key={item.offer}
            className="md-stock-row"
            data-testid="stock-item"
            data-sku={item.sku}
          >
            <Label offer={o} item={item} />
            <div>
              <small>{t("packs")}</small>
              <strong data-testid="stock-packs" data-low={packs !== null && packs <= 5}>
                {packs ?? t("missing")}
              </strong>
            </div>
            <div>
              <small>{t("units")}</small>
              <strong data-testid="stock-units">{item.units ?? t("missing")}</strong>
            </div>
            <div>
              <small>{copy("Prijs per verpakking")}</small>
              <strong>
                <bdi>{money(o.price)}</bdi>
              </strong>
            </div>
          </article>
        ))}
        {!rows.length && <p role="status">{text.noResults}</p>}
        {size < rows.length && (
          <button type="button" className="md-link" onClick={() => limit(size + 10)}>
            {t("more")} ({rows.length - size})
          </button>
        )}
      </div>
    </section>
  );
}
export function ProductWorkspace({
  stock,
  offers,
  prices,
  catalog,
  active,
}: { prices: ReactNode; catalog: ReactNode; active: boolean } & Props) {
  const [page, show] = useState<"shelf" | "productPrices" | "productOffers">("shelf");
  const { t } = useMerchant();
  if (!active)
    return (
      <>
        {prices}
        {catalog}
      </>
    );
  const pages = { shelf: Boxes, productPrices: BadgeEuro, productOffers: Tags };
  const hasPriceEditor = offers.some(
    (o) =>
      o.seller_state === "approved" && o.state === "published" && o.supported && !o.productIssue,
  );
  return (
    <div className="md-layout md-catalog">
      <div className="md-spread">
        <div className="md-switch">
          {(["shelf", "productPrices", "productOffers"] as const).map((key) => {
            if (key === "productPrices" && !hasPriceEditor) return null;
            const Icon = pages[key];
            return (
              <button
                key={key}
                type="button"
                data-testid={"stock-tab-" + key}
                aria-pressed={page === key}
                onClick={() => show(key)}
              >
                <Icon size={16} aria-hidden />
                {t(key)}
              </button>
            );
          })}
        </div>
      </div>
      <div hidden={page !== "shelf"}>
        <Inventory stock={stock} offers={offers} />
      </div>
      <div hidden={page !== "productPrices"}>{prices}</div>
      <div hidden={page !== "productOffers"} className="space-y-4">
        {catalog}
      </div>
    </div>
  );
}
function download(stock: StockData) {
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + pickingCSV(stock)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "BORVAT-TEST-PICK-" + stock.seller + ".csv";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function Picking({ stock, offers, showOrder }: Props & { showOrder: (id: string) => void }) {
  const { t, time } = useMerchant();
  const rows = stock ? groupPicks(stock) : [];
  const check = usePackCount(stock ? pickScope(stock, rows) : "", rows);
  if (!stock)
    return (
      <div className="md-layout">
        <Notice />
      </div>
    );
  const byId = new Map(offers.map((o) => [o.id, o]));
  return (
    <div className="md-layout">
      <section className="md-paper" data-testid="merchant-picking">
        <div className="md-spread">
          <h2 className="md-heading">
            <PackageCheck size={21} aria-hidden />
            {t("picking")} <span>{stock.picks.length}</span>
          </h2>
          {!!rows.length && (
            <button
              type="button"
              className="md-outline"
              data-testid="pick-download"
              onClick={() => download(stock)}
            >
              <Download size={17} aria-hidden />
              {t("download")}
            </button>
          )}
        </div>
        <p className="md-muted">{t("pickingIntro")}</p>
        <PackScan rows={rows} check={check} />
        {!rows.length && <p className="md-empty">{t("pickNone")}</p>}
        {rows.map((row) => {
          const { item, packs, units, orders } = row;
          return (
            <article key={item.offer} className="md-pick" data-testid="pick-row">
              <div className="md-stock-row">
                <Label item={item} offer={byId.get(item.offer)!} />
                <div>
                  <small>{t("packs")}</small>
                  <strong>{packs}</strong>
                </div>
                <div>
                  <small>{t("units")}</small>
                  <strong data-testid="pick-units">{units}</strong>
                </div>
                <div>
                  <small>{t("orders")}</small>
                  <strong>{orders.length}</strong>
                </div>
              </div>
              <PackButtons row={row} check={check} />
              <div className="md-pick-orders">
                {orders.map((p) => (
                  <button
                    type="button"
                    key={p.order}
                    className="md-outline"
                    data-testid="pick-order"
                    onClick={() => showOrder(p.order)}
                  >
                    <bdi>#{p.order.slice(-8).toUpperCase()}</bdi> · {t("packs")} {p.packs}
                    <ChevronRight aria-hidden size={16} />
                  </button>
                ))}
              </div>
            </article>
          );
        })}
        <small className="md-muted">
          {time(stock.asOf)} · <bdi>{stock.company}</bdi>
        </small>
      </section>
    </div>
  );
}
