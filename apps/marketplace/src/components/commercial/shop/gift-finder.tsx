import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  ChefHat,
  Coffee,
  Gamepad2,
  Gift,
  Headphones,
  Luggage,
  Sparkles,
} from "lucide-react";
import {
  budgetAmount,
  giftBudget,
  giftDate,
  giftEstimates,
  interests,
  type GiftFilters,
  type GiftInterest,
} from "../../../lib/commercial/gift-selection";
import type { DemoOffer } from "../../../lib/commercial/demo-adapter";
import { listProducts, type ProductQuery } from "../../../lib/commercial/product-listing";
import { cleanSearch, useShop } from "./shop-context";
import { useShopCopy, useShopMoney, useShopText } from "./i18n";
import { formattedRange, useDeliveryClock } from "./delivery-date";
import { giftImage } from "./demo-media";
import { LocalLink } from "./local-link";
import { secondaryButton } from "./shop-parts";

import { names } from "./gift-copy";
const icons = {
  music: Headphones,
  play: Gamepad2,
  away: Luggage,
  relax: Sparkles,
  home: Coffee,
  kitchen: ChefHat,
  all: Gift,
} as const;

export function GiftFinder({ filters }: { filters: GiftFilters }) {
  const { link, route, navigate } = useShop(),
    copy = useShopCopy();
  const separator = route.language === "en" ? "." : route.language === "ar" ? "٫" : ",";
  const [interest, setInterest] = useState<GiftInterest | "all">(filters.interest ?? "all");
  const [budget, setBudget] = useState(
    filters.budgetCents ? budgetAmount(filters.budgetCents, separator) : "",
  );
  const [until, setUntil] = useState(filters.until ?? "");
  const [error, setError] = useState("");
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entered = budget.trim(),
      limit = giftBudget(entered);
    if (entered && !limit)
      return setError("Vul een bedrag boven nul in met maximaal twee decimalen.");
    if (until && !giftDate(until)) return setError("Kies een geldige datum.");
    setError("");
    navigate(
      link("/discover", {
        view: "gifts",
        interest: interest === "all" ? null : interest,
        budget: limit ? budgetAmount(limit) : null,
        until: until || null,
        page: null,
      }),
    );
    const result = document.getElementById("results-head");
    result?.focus({ preventScroll: true });
    result?.scrollIntoView({ block: "start" });
  }
  return (
    <form
      className="bv-gift-finder"
      data-testid="gift-finder"
      aria-labelledby="listing-title"
      onSubmit={apply}
    >
      <div className="bv-gift-content">
        <h1 id="listing-title" tabIndex={-1}>
          {copy("Cadeauvinder")}
        </h1>
        <p>
          {copy(
            "Alle bedragen zijn inclusief standaardbezorging voor één verpakking. De bezorgdatum is een schatting.",
          )}
        </p>
        <fieldset>
          <legend>{copy("Wat vindt diegene leuk?")}</legend>
          <div className="bv-gift-interests">
            {(["all", ...interests] as const).map((key) => {
              const label = names[key],
                Icon = icons[key];
              return (
                <label key={key} className={interest === key ? "bv-active" : ""}>
                  <input
                    type="radio"
                    name="interest"
                    value={key}
                    checked={interest === key}
                    onChange={() => setInterest(key)}
                    data-testid={"gift-interest-" + key}
                  />
                  <Icon size={16} aria-hidden="true" />
                  {copy(label)}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="bv-gift-inputs">
          <label>
            {copy("Jouw budget")}
            <span>
              <span aria-hidden="true">€</span>
              <input
                type="text"
                inputMode="decimal"
                maxLength={10}
                placeholder={copy("Geen limiet")}
                value={budget}
                onChange={(event) => {
                  setBudget(event.target.value);
                  setError("");
                }}
                data-testid="gift-budget"
              />
            </span>
          </label>
          <label>
            {copy("Uiterlijk in huis")}
            <input
              type="date"
              min="1000-01-01"
              max="9999-12-31"
              data-testid="gift-until"
              value={until}
              onChange={(event) => {
                setUntil(event.target.value);
                setError("");
              }}
            />
          </label>
          <button type="submit" className="brv-cta" data-testid="gift-apply">
            {copy("Vind cadeaus")}
            <ArrowRight size={18} className="bv-forward" aria-hidden="true" />
          </button>
        </div>
        <small>{copy("Budget en datum zijn optioneel.")}</small>
        {(error || filters.invalid) && (
          <p role="alert" data-testid="gift-error">
            {copy(error || "Controleer je cadeaukeuze. Deze link bevat een ongeldige selectie.")}
          </p>
        )}
      </div>
      <div className="bv-gift-picture">
        <img src={giftImage} alt="" width="1536" height="1024" />
      </div>
    </form>
  );
}

export function GiftAlternatives({ options, at }: { options: ProductQuery; at: number | null }) {
  const { link, route, catalog } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    filters = route.gift;
  if (!filters) return null;
  const alternatives = (change: Partial<GiftFilters>) => {
    const delivered = giftEstimates(catalog.offers, route.country, { ...filters, ...change }, at);
    return { delivered, rows: listProducts(catalog, { ...options, delivered, sort: "price" }) };
  };
  const cheapest = filters.budgetCents
    ? alternatives({ budgetCents: null }).rows[0]?.delivered?.totalCents
    : null;
  const byTime = filters.until && at !== null ? alternatives({ until: null }) : null;
  const earliest = byTime?.rows
    .flatMap((row) => row.offers.map((o) => byTime.delivered.get(o.id)?.arrival?.to))
    .filter((value): value is string => !!value)
    .sort()[0];
  return (
    <>
      <p>{copy("Pas één keuze aan of bekijk alle cadeaus.")}</p>
      {cheapest != null && filters.budgetCents != null && cheapest > filters.budgetCents && (
        <LocalLink
          data-testid="gift-raise"
          className="bv-link"
          href={link("/discover", { budget: budgetAmount(cheapest) })}
        >
          {copy("Budget verhogen tot")} <bdi>{money(cheapest)}</bdi>
        </LocalLink>
      )}
      {earliest && filters.until && earliest > filters.until && (
        <LocalLink
          data-testid="gift-later"
          className="bv-link"
          href={link("/discover", { until: earliest })}
        >
          {copy("Bezorging toestaan tot")}{" "}
          <bdi>
            {formattedRange({ from: earliest, to: earliest }, route.language, route.country, true)}
          </bdi>
        </LocalLink>
      )}
      <LocalLink
        data-testid="no-results-clear"
        className={secondaryButton}
        href={link("/discover", { ...cleanSearch, view: "gifts" })}
      >
        {copy("Alle cadeaus bekijken")}
      </LocalLink>
    </>
  );
}

export function GiftProduct({ offer, filters }: { offer: DemoOffer; filters: GiftFilters }) {
  const { route, link } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    now = useDeliveryClock(),
    t = useShopText();
  const selected = giftEstimates([offer], route.country, filters, now).get(offer.id);
  if (now === null) return null;
  return (
    <div
      data-testid="gift-product"
      className={"bv-gift-product" + (selected ? "" : " is-different")}
      data-matches={!!selected}
    >
      <Gift size={19} aria-hidden="true" />
      <div>
        <strong>
          {copy(
            selected
              ? "Binnen je cadeaukeuze"
              : "Buiten je cadeaukeuze. Controleer het bedrag en de bezorgdatum.",
          )}
        </strong>
        {selected && (
          <p>
            {copy("Totaal voor één verpakking")}{" "}
            <bdi data-testid="gift-product-total" data-cents={selected.totalCents}>
              {money(selected.totalCents)}
            </bdi>{" "}
            · {t.standard}{" "}
            {selected.shippingCents ? <bdi>{money(selected.shippingCents)}</bdi> : t.free}
          </p>
        )}
        <LocalLink className="bv-link" href={link("/discover")} data-testid="gift-back">
          {copy("Terug naar je cadeaus")}
        </LocalLink>
      </div>
    </div>
  );
}
