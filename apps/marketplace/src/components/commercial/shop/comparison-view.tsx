import { useEffect, useState, useRef, type ReactNode } from "react";
import { ArrowUpRight, Check, ChevronDown, MapPin, X } from "lucide-react";
import type { DemoOffer } from "../../../lib/commercial/demo-adapter";
import type { ProductListing } from "../../../lib/commercial/product-listing";
import { onePack } from "../../../lib/commercial/one-pack";
import {
  comparisonColumn,
  pickOffer,
  pairs,
  sameValues,
  visibleColumns,
  type ComparisonColumn,
} from "../../../lib/commercial/comparison";
import { countryNames, useShopCopy, useShopMoney, useShopText } from "./i18n";
import { formattedRange, useDeliveryClock } from "./delivery-date";
import { LocalLink } from "./local-link";
import { ShopDialog } from "./shop-header";
import { AvailabilityBadge, ProductImage } from "./shop-parts";
import { productLink, useShop } from "./shop-context";
import type { useComparison } from "./use-comparison";

type Props = { items: ProductListing[]; selection: ReturnType<typeof useComparison> };
const narrowScreen = "(max-width: 700px)";
function useNarrow() {
  const [narrow, set] = useState(
    () => typeof window !== "undefined" && window.matchMedia(narrowScreen).matches,
  );
  useEffect(() => {
    const mode = window.matchMedia(narrowScreen);
    const read = () => set(mode.matches);
    read();
    mode.addEventListener("change", read);
    return () => mode.removeEventListener("change", read);
  }, []);
  return narrow;
}
function OfferChoice({
  column,
  select,
}: {
  column: ComparisonColumn;
  select: (offer: DemoOffer) => void;
}) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    text = useShopText(),
    { route } = useShop();
  const { offer, product, offers } = column;
  if (offers.length === 1) return null;
  return (
    <label className="bv-compare-choice">
      <span>{copy("Wissel van aanbod")}</span>
      <ChevronDown size={15} aria-hidden />
      <select
        data-testid={"compare-choice-" + product.id}
        value={offer.id}
        aria-label={copy("Wissel van aanbod") + " · " + copy(product.title)}
        onChange={(e) => {
          const chosen = offers.find((o) => o.id === e.target.value);
          if (chosen) select(chosen);
        }}
      >
        {offers.map((o) => {
          const amount = onePack(o, route.country, null);
          const parts = [
            o.variant === "Voorbeeldvariant" ? "" : copy(o.variant),
            text.perPack(o.packQuantity),
            copy(o.sellerName),
            amount ? money(amount.totalCents) : text.outOfStock,
          ].filter(Boolean);
          return (
            <option key={o.id} value={o.id}>
              {parts.join(" · ")}
            </option>
          );
        })}
      </select>
    </label>
  );
}

type KeyValue = string | number | null;
function ComparedValues({ cols, differences }: { cols: ComparisonColumn[]; differences: boolean }) {
  const { route } = useShop(),
    copy = useShopCopy(),
    text = useShopText(),
    money = useShopMoney();
  const keys = Array.from(new Set(cols.flatMap((col) => [...col.specs.keys()])));
  const line = (
    id: string,
    label: string,
    value: (c: ComparisonColumn) => KeyValue,
    cell: (c: ComparisonColumn) => ReactNode,
  ) => {
    if (differences && sameValues(cols.map(value))) return [];
    return [
      <tr key={id} data-testid={"compare-row-" + id} role="row">
        <th scope="row" role="rowheader">
          {label}
        </th>
        {cols.map((col) => (
          <td role="cell" key={col.product.id}>
            {cell(col)}
          </td>
        ))}
      </tr>,
    ];
  };
  const rows = [
    ...line(
      "price",
      copy("Prijs"),
      (c) => c.offer.priceCents,
      (c) => <bdi>{money(c.offer.priceCents)}</bdi>,
    ),
    ...line(
      "shipping",
      copy("Bezorging"),
      (c) => c.estimate?.shippingCents ?? null,
      ({ estimate }) =>
        estimate ? (
          estimate.shippingCents === 0 ? (
            <span className="bv-compare-free">
              <Check aria-hidden size={15} />
              {text.free}
            </span>
          ) : (
            <bdi>{money(estimate.shippingCents)}</bdi>
          )
        ) : (
          "–"
        ),
    ),
    ...line(
      "arrival",
      copy("Verwacht"),
      ({ estimate }) => (estimate?.arrival ? estimate.arrival.from + estimate.arrival.to : null),
      ({ estimate, product }) => {
        const arrival = estimate?.arrival;
        return arrival ? (
          <bdi data-testid={"compare-date-" + product.id} data-to={arrival.to}>
            {formattedRange(arrival, route.language, route.country)}
          </bdi>
        ) : (
          "–"
        );
      },
    ),
    ...line(
      "variant",
      text.variant,
      (c) => c.offer.variant + "|" + c.offer.packQuantity,
      ({ offer }) => (
        <>
          {offer.variant !== "Voorbeeldvariant" && <>{copy(offer.variant)} · </>}
          {text.perPack(offer.packQuantity)}
        </>
      ),
    ),
    ...line(
      "seller",
      text.soldBy,
      (c) => c.offer.sellerId,
      ({ offer }) => <bdi>{copy(offer.sellerName)}</bdi>,
    ),
    ...line(
      "stock",
      copy("Voorraad"),
      (c) => Math.min(4, c.offer.availabilityExample),
      (c) => <AvailabilityBadge available={c.offer.availabilityExample} />,
    ),
    ...keys.flatMap((key, i) =>
      line(
        "spec-" + i,
        copy(key),
        (c) => c.specs.get(key) ?? null,
        (c) => copy(c.specs.get(key) ?? "–"),
      ),
    ),
  ];
  return (
    <tbody role="rowgroup">
      {rows.length ? (
        rows
      ) : (
        <tr role="row">
          <td colSpan={cols.length + 1} role="cell">
            {copy("Alle kenmerken zijn gelijk.")}
          </td>
        </tr>
      )}
    </tbody>
  );
}

function Compare({ items, selection }: Props) {
  const { route, link } = useShop(),
    copy = useShopCopy(),
    text = useShopText(),
    money = useShopMoney();
  const [pair, setPair] = useState(0),
    [differences, setDifferences] = useState(false);
  const clock = useDeliveryClock();
  const narrow = useNarrow();
  const all = items.map((item, index) => comparisonColumn(item, route.country, clock, index));
  const columns = visibleColumns(all, narrow, pair);
  const title = copy("Artikelen vergelijken"),
    close = () => selection.show(false);
  const select = (offer: DemoOffer) =>
    selection.change(
      items.map((item) => pickOffer(item.product.id === offer.productId ? offer : item.offer)),
    );
  return (
    <ShopDialog title={title} close={close} wide>
      <div className="bv-compare-content">
        <div className="bv-compare-tools">
          <div>
            <MapPin size={17} aria-hidden />
            <strong>{copy(countryNames[route.country])}</strong>
            <span>{copy("Per artikel of verpakking, apart besteld met standaardbezorging.")}</span>
          </div>
          <label>
            <input
              data-testid="compare-differences"
              type="checkbox"
              checked={differences}
              onChange={(e) => setDifferences(e.target.checked)}
            />
            {copy("Alleen verschillen")}
          </label>
        </div>
        {narrow && all.length === 3 && (
          <div className="bv-compare-pairs" role="group" aria-label={copy("Kies twee artikelen")}>
            {pairs.map(([a, b], i) => (
              <button
                type="button"
                key={i}
                aria-pressed={pair === i}
                onClick={() => setPair(i)}
                data-testid={"compare-pair-" + i}
                aria-label={
                  a +
                  1 +
                  " + " +
                  (b + 1) +
                  " · " +
                  copy(all[a].product.title) +
                  " · " +
                  copy(all[b].product.title)
                }
              >
                {[a, b].map((n) => (
                  <span key={n}>
                    {n + 1}
                    <ProductImage seed={all[n].product.id} sku={all[n].offer.skuId} title="" />
                  </span>
                ))}
              </button>
            ))}
          </div>
        )}
        <p role="status" className="sr-only" aria-atomic="true">
          {columns
            .map(({ product, offer, estimate }) =>
              [
                copy(product.title),
                copy(offer.variant),
                copy(offer.sellerName),
                estimate ? money(estimate.totalCents) : text.outOfStock,
              ].join(" · "),
            )
            .join(" / ")}
        </p>
        <table
          role="table"
          className="bv-compare"
          aria-label={title}
          data-testid="compare-table"
          data-columns={columns.length}
        >
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">
                {copy("Product")}
              </th>
              {columns.map((col) => {
                const { offer, product, estimate, index } = col;
                return (
                  <th
                    role="columnheader"
                    key={product.id}
                    scope="col"
                    data-testid={"compare-column-" + product.id}
                  >
                    <LocalLink
                      href={productLink(link, offer)}
                      onNavigate={close}
                      data-testid={"compare-link-" + product.id}
                    >
                      <div className="bv-compare-image">
                        <span aria-hidden>{index + 1}</span>
                        <ProductImage seed={product.id} sku={offer.skuId} title="" />
                      </div>
                      <span>
                        {copy(product.title)} <ArrowUpRight aria-hidden size={14} />
                      </span>
                    </LocalLink>
                    <div
                      className="bv-compare-total"
                      data-testid={"compare-total-" + product.id}
                      data-cents={estimate?.totalCents ?? ""}
                      data-shipping={estimate?.shippingCents ?? ""}
                    >
                      {estimate ? (
                        <>
                          <small>{copy("Prijs met bezorging")}</small>
                          <bdi>{money(estimate.totalCents)}</bdi>
                        </>
                      ) : (
                        text.outOfStock
                      )}
                    </div>
                    <OfferChoice column={col} select={select} />
                  </th>
                );
              })}
            </tr>
          </thead>
          <ComparedValues cols={columns} differences={differences} />
        </table>
      </div>
    </ShopDialog>
  );
}

export function ComparisonBar({ items, selection }: Props) {
  const copy = useShopCopy();
  const tray = useRef<HTMLDivElement>(null);
  function drop(id?: string) {
    const next = id ? items.filter((item) => item.product.id !== id) : [];
    const anchor = document.querySelector<HTMLElement>('[data-testid="results-count"]');
    const check = [...document.querySelectorAll<HTMLInputElement>(".bv-compare-option input")].find(
      (el) => el.dataset.testid === "compare-" + (id ?? items[0].product.id),
    );
    selection.change(next.map((item) => pickOffer(item.offer)));
    requestAnimationFrame(() => {
      const target =
        tray.current?.querySelector<HTMLElement>(".bv-compare-thumb") ?? check ?? anchor;
      target?.focus({ preventScroll: true });
      if (target) {
        const pos = target.getBoundingClientRect();
        if (pos.bottom > innerHeight || pos.top < 0) target.scrollIntoView({ block: "nearest" });
      }
    });
  }
  return (
    <>
      <div
        ref={tray}
        className="bv-compare-tray"
        data-testid="compare-tray"
        role="group"
        aria-label={copy("Artikelen vergelijken")}
      >
        <div className="bv-compare-thumbs">
          {items.map(({ product, offer }) => (
            <button
              type="button"
              className="bv-compare-thumb"
              key={product.id}
              data-testid={"compare-drop-" + product.id}
              title={copy(product.title)}
              aria-label={copy("Uit vergelijking halen") + " · " + copy(product.title)}
              onClick={() => drop(product.id)}
            >
              <ProductImage seed={product.id} sku={offer.skuId} title="" />
              <X size={15} aria-hidden />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="brv-cta"
          disabled={items.length < 2}
          onClick={() => selection.show(true)}
          data-testid="compare-open"
        >
          {items.length === 1
            ? copy("Nog één artikel kiezen")
            : copy("Vergelijk") + " (" + items.length + "/3)"}
        </button>
        {items.length > 1 && (
          <button
            type="button"
            className="bv-icon bv-compare-clear"
            data-testid="compare-reset"
            aria-label={copy("Vergelijking wissen")}
            onClick={() => drop()}
          >
            <X aria-hidden />
          </button>
        )}
        <span role="status" className="sr-only">
          {copy("Vergelijken")} · {items.length} / 3
        </span>
      </div>
      {selection.open && items.length >= 2 && <Compare items={items} selection={selection} />}
    </>
  );
}
