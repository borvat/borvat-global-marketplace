import { ShoppingCart, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { listReview } from "../../../lib/commercial/list-pricing";
import type { ListItem } from "../../../lib/commercial/shopping-lists";
import { studioStories, type Scene } from "../../../lib/commercial/studio";
import { useShop } from "./shop-context";
import { ShopDialog } from "./shop-header";
import { countryNames, useShopCopy, useShopMoney, useShopText } from "./i18n";
import { LocalLink } from "./local-link";
import { ProductImage } from "./shop-parts";

type Review = NonNullable<ReturnType<typeof listReview>>;
function Charges({ cost, title }: { cost: Review["standalone"]; title: string }) {
  const t = useShopText(),
    copy = useShopCopy(),
    money = useShopMoney();
  return (
    <dl className="bv-studio-charges">
      <div>
        <dt>{t.subtotal}</dt>
        <dd>
          <bdi>{money(cost.items)}</bdi>
        </dd>
      </div>
      {cost.separate ? (
        cost.groups.map((g) => (
          <div key={g.sellerId}>
            <dt>
              {t.shipping} · {copy(g.name)}
            </dt>
            <dd>{g.totals.shippingCents ? <bdi>{money(g.totals.shippingCents)}</bdi> : t.free}</dd>
          </div>
        ))
      ) : (
        <div>
          <dt>{t.shipping}</dt>
          <dd>{cost.shipping ? <bdi>{money(cost.shipping)}</bdi> : t.free}</dd>
        </div>
      )}
      <div>
        <dt>{title}</dt>
        <dd data-cents={cost.total}>
          <bdi>{money(cost.total)}</bdi>
        </dd>
      </div>
    </dl>
  );
}

export function StudioReview({
  scene,
  entries,
  locked,
  close,
  added,
}: {
  scene: Scene;
  entries: ListItem[];
  locked: Review;
  close: () => void;
  added: () => void;
}) {
  const { adapter, snapshot, route, link } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const review = listReview(snapshot, route.country, entries);
  const changed = !locked.key || !review?.key || locked.key !== review.key;
  // Compare like-for-like contents only. If a line vanished, presenting the
  // remaining, cheaper set as a price drop would mislead the buyer.
  const delta =
    changed &&
    locked.after &&
    review?.after &&
    locked.after.total !== review.after.total &&
    JSON.stringify(locked.projected) === JSON.stringify(review.projected)
      ? { before: locked.after.total, after: review.after.total }
      : null;
  async function add() {
    if (busy || changed || !locked.key) return;
    setBusy(true);
    setError("");
    try {
      await adapter.refresh?.();
      if (!active.current) return;
      // Check the unselected pieces of the photograph too. They can be withdrawn
      // during the refresh even if the buyer's price agreement still matches.
      const fresh = adapter.getSnapshot();
      const current = studioStories(fresh, route.country).find((s) => s.id === scene);
      if (
        !current ||
        !entries.every((e) =>
          current.articles.some((a) => a.offers.some((o) => o.id === e.offerId)),
        )
      )
        throw Error("Controleer de prijzen en voorraad opnieuw.");
      adapter.addShoppingList(route.country, entries, locked.key);
      added();
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : "Actie mislukt");
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <ShopDialog title={copy("Controleer je selectie")} close={close}>
      <div className="bv-studio-review" data-testid="studio-review-panel">
        {changed || error ? (
          <>
            <p role="alert" data-testid="studio-changed">
              {copy(
                changed
                  ? "Er is niets toegevoegd. Controleer de nieuwe prijzen en je mandje."
                  : error,
              )}
            </p>
            {delta && (
              <section
                data-testid="studio-price-delta"
                data-before={delta.before}
                data-after={delta.after}
              >
                <h3>
                  {copy(snapshot.cart.length ? "Samen met je huidige mandje" : "Je selectie")} ·{" "}
                  {copy("Incl. standaardbezorging")}
                </h3>
                <dl className="bv-studio-charges">
                  <div>
                    <dt>{copy("Eerder getoond")}</dt>
                    <dd>
                      <s>
                        <bdi>{money(delta.before)}</bdi>
                      </s>
                    </dd>
                  </div>
                  <div>
                    <dt>{copy("Nieuw totaal")}</dt>
                    <dd>
                      <bdi>{money(delta.after)}</bdi>
                    </dd>
                  </div>
                </dl>
              </section>
            )}
            <button type="button" className="brv-cta-quiet" onClick={close}>
              {copy("Terug naar de selectie")}
            </button>
          </>
        ) : (
          <>
            <p>
              {copy(countryNames[route.country])} · {copy("Incl. standaardbezorging")}
            </p>
            <ul>
              {review.standalone.groups.flatMap((g) =>
                g.items.map((l) => (
                  <li key={l.offerId}>
                    <ProductImage seed={l.product!.id} sku={l.offer!.skuId} title="" />
                    <div>
                      <strong>
                        {l.quantity} × {copy(l.product!.title)}
                      </strong>
                      <p>
                        {l.offer!.variant !== "Voorbeeldvariant" && copy(l.offer!.variant) + " · "}
                        {copy(g.name)}
                      </p>
                    </div>
                    <bdi>{money(l.lineTotal)}</bdi>
                  </li>
                )),
              )}
            </ul>
            <Charges cost={review.standalone} title={copy("Je selectie")} />
            {snapshot.cart.length > 0 && review.after && (
              <section data-testid="studio-merged" data-cents={review.after.total}>
                <h3>{copy("Samen met je huidige mandje")}</h3>
                <Charges cost={review.after} title={t.total} />
              </section>
            )}
            <small>
              {copy("De prijzen gelden nu. We controleren ze opnieuw bij het afrekenen.")}
            </small>
            <div className="bv-studio-approve">
              <button
                className="brv-cta"
                data-testid="studio-add"
                type="button"
                onClick={() => void add()}
                disabled={busy}
              >
                <ShoppingCart size={20} aria-hidden />
                {t.addToCart}
              </button>
              {snapshot.cart.length > 0 && (
                <LocalLink href={link("/cart")} className="bv-link">
                  {t.viewCart}
                  <ArrowRight size={16} aria-hidden className="bv-forward" />
                </LocalLink>
              )}
            </div>
          </>
        )}
      </div>
    </ShopDialog>
  );
}
