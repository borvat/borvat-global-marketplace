import { useEffect, useRef } from "react";
import { Check, PackageCheck, ShoppingCart, ArrowRight, RefreshCw, Sparkles } from "lucide-react";
import { useShop } from "./shop-context";
import { useShopCopy, useShopMoney, useShopText, countryNames } from "./i18n";
import { LocalLink } from "./local-link";
import { budgetStatus, type listReview } from "../../../lib/commercial/list-pricing";
import type { listSaving } from "../../../lib/commercial/list-saving";
import type { ShoppingList } from "../../../lib/commercial/shopping-lists";

type Review = ReturnType<typeof listReview>;
export function ListCost({
  list,
  review,
  saving,
  add,
  change,
  check,
  added,
  busy,
}: {
  list: ShoppingList;
  review: Review;
  saving: ReturnType<typeof listSaving>;
  add: () => void;
  change: () => void;
  check: () => void;
  added: boolean;
  busy: boolean;
}) {
  const { snapshot, link } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (added) done.current?.focus();
  }, [added]);
  const difference = budgetStatus(list, review);
  const cost = review?.standalone;
  const target = list.budgetCents;
  const over = difference !== null && difference < 0;
  return (
    <section
      className="bv-list-cost"
      data-testid="list-cost"
      aria-label={copy("Totaal van dit lijstje")}
    >
      <header className={over ? "is-over" : ""}>
        <p>{copy("Totaal van dit lijstje")}</p>
        <div className="bv-list-sum" aria-live="polite">
          <strong data-testid="list-total" data-cents={cost?.total}>
            {cost ? <bdi>{money(cost.total)}</bdi> : "–"}
          </strong>
          {target !== null && (
            <span>
              {copy("Jouw budget")} <bdi>{money(target)}</bdi>
            </span>
          )}
        </div>
        {target !== null && difference !== null && cost && (
          <>
            <div className="bv-list-meter" aria-hidden>
              <span style={{ width: Math.min(100, (cost.total / target) * 100) + "%" }} />
            </div>
            <p className="bv-list-balance" data-testid="list-balance" data-cents={difference}>
              {!over && <Check size={17} aria-hidden />}
              {copy(
                over
                  ? "Boven je budget"
                  : difference === 0
                    ? "Precies binnen je budget"
                    : "Nog over",
              )}{" "}
              {difference !== 0 && <bdi>{money(Math.abs(difference))}</bdi>}
            </p>
          </>
        )}
        {target === null && (
          <small>{copy("Stel een budget in om te zien wat je overhoudt.")}</small>
        )}
      </header>
      <div className="bv-list-cost-body">
        {cost ? (
          <dl>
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
                  <dd>
                    {g.totals.shippingCents ? <bdi>{money(g.totals.shippingCents)}</bdi> : t.free}
                  </dd>
                </div>
              ))
            ) : (
              <div>
                <dt>{t.shipping}</dt>
                <dd>{cost.shipping ? <bdi>{money(cost.shipping)}</bdi> : t.free}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p role="status">
            {copy("We kunnen het totaal pas berekenen als alle artikelen beschikbaar zijn.")}
          </p>
        )}
        <p className="bv-list-caption">
          <PackageCheck size={18} aria-hidden />
          {copy("Incl. standaardbezorging")} · {copy(countryNames[list.country])}
        </p>
        {snapshot.mode === "connected-test" && (
          <button
            type="button"
            className="bv-link"
            disabled={busy}
            onClick={check}
            data-testid="list-refresh"
          >
            <RefreshCw size={15} aria-hidden />
            {copy("Prijs en voorraad controleren")}
          </button>
        )}
        {saving && (
          <section className="bv-list-better" data-testid="list-suggestion">
            <h3>
              <Sparkles size={17} aria-hidden />
              {copy("Je bespaart")}{" "}
              <bdi>{money(saving.plan.before.total - saving.plan.after.total)}</bdi>
            </h3>
            <p>
              {copy("Dezelfde artikelen bij andere verkopers. Nieuw totaal")}{" "}
              <bdi>{money(saving.plan.after.total)}</bdi>
            </p>
            <button
              type="button"
              className="bv-link"
              aria-haspopup="dialog"
              disabled={busy}
              onClick={change}
              data-testid="list-alternatives"
            >
              {copy("Bekijk de verkopers")}
              <ArrowRight size={16} aria-hidden className="bv-forward" />
            </button>
          </section>
        )}
        {added ? (
          <div tabIndex={-1} ref={done} role="status" data-testid="list-added">
            <p>{t.added}</p>
            <LocalLink href={link("/cart")} className="bv-link">
              {t.viewCart}
              <ArrowRight size={16} className="bv-forward" aria-hidden />
            </LocalLink>
          </div>
        ) : (
          review && (
            <>
              {!!snapshot.cart.length && review.after && (
                <p data-testid="list-merged" data-cents={review.after.total}>
                  {copy("Samen met je huidige mandje")}{" "}
                  <bdi>
                    <strong>{money(review.after.total)}</strong>
                  </bdi>
                </p>
              )}
              {review.key ? (
                <button
                  type="button"
                  data-testid="list-add"
                  className="brv-cta"
                  disabled={busy}
                  onClick={add}
                >
                  <ShoppingCart size={18} aria-hidden />
                  {copy("Lijstje in je mandje")}
                </button>
              ) : (
                <p>
                  {copy(
                    "Je kunt niet alles toevoegen. Controleer je mandje en de beschikbare aantallen.",
                  )}{" "}
                  <LocalLink className="bv-link" href={link("/cart")}>
                    {t.viewCart}
                  </LocalLink>
                </p>
              )}
            </>
          )
        )}
        <small>{copy("De prijzen gelden nu. We controleren ze opnieuw bij het afrekenen.")}</small>
      </div>
    </section>
  );
}

export function ListComparison({
  list,
  saving,
}: {
  list: ShoppingList;
  saving: NonNullable<ReturnType<typeof listSaving>>;
}) {
  const copy = useShopCopy(),
    money = useShopMoney();
  const { plan } = saving;
  const t = useShopText();
  return (
    <div className="bv-list-comparison">
      <p>
        <bdi>{list.name}</bdi> · {copy(countryNames[list.country])}
      </p>
      <ol>
        {plan.changes.map((c) => (
          <li key={c.source.id}>
            <strong>
              {c.quantity} × {copy(c.title)}
            </strong>
            <p>
              {copy(c.source.sellerName)} · <bdi>{money(c.quantity * c.source.priceCents)}</bdi>
            </p>
            <p>
              <ArrowRight size={15} aria-hidden className="bv-forward" />
              {copy(c.target.sellerName)} · <bdi>{money(c.quantity * c.target.priceCents)}</bdi>
            </p>
          </li>
        ))}
      </ol>
      <p>{copy("Incl. standaardbezorging")}</p>
      {plan.before.shipping !== plan.after.shipping && (
        <p>
          {t.shipping}{" "}
          <s>
            <bdi>{money(plan.before.shipping)}</bdi>
          </s>{" "}
          <ArrowRight size={14} className="bv-forward inline" aria-hidden />{" "}
          <bdi>{money(plan.after.shipping)}</bdi>
        </p>
      )}
      <div>
        <s>
          <bdi>{money(plan.before.total)}</bdi>
        </s>{" "}
        <ArrowRight size={16} aria-hidden className="bv-forward" />{" "}
        <bdi>
          <strong>{money(plan.after.total)}</strong>
        </bdi>
      </div>
      <small>
        {copy("Alleen de verkopers op dit lijstje wijzigen. Je mandje blijft zoals het is.")}
      </small>
    </div>
  );
}
