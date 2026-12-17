import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Compass,
  Copy,
  Search,
  Sparkles,
  Truck,
} from "lucide-react";
import { shoppingReference as reference } from "./use-site-tools";
import { giftBudget } from "../../../lib/commercial/gift-selection";
import { isReferenceQuery } from "../../../lib/commercial/offer-reference";
import { OfferCheck } from "./offer-check";
import {
  groundShoppingCatalogue,
  shoppingDesk,
  shoppingInputs,
  type ShoppingDesk,
  type ShoppingInput,
  type ShoppingItem,
} from "../../../lib/commercial/shopping-assistant";
import { useShop } from "./shop-context";
import { formattedRange, useDeliveryClock } from "./delivery-date";
import { countryNames, useShopCopy, useShopMoney, useShopText } from "./i18n";
import { ProductImage } from "./shop-parts";
import { LocalLink } from "./local-link";
import { ShopDialog } from "./shop-header";
import { useInventorySnapshots } from "../../inventory/use-inventory";

type SearchRequest = ShoppingInput<"search_borvat">;
type Details = NonNullable<ReturnType<ShoppingDesk["product"]>["selected"]>;
const examples = [
  ["Koptelefoon", "75"],
  ["Thermosfles", "25"],
  ["Plantenpot", "40"],
] as const;

function fits(row: ShoppingItem, q: SearchRequest | null) {
  return (
    (!q?.maxDeliveredCents || row.deliveredCents <= q.maxDeliveredCents) &&
    (!q?.arriveBy || (row.estimatedArrival !== null && row.estimatedArrival.to <= q.arriveBy))
  );
}

/** Deliberately reconstruct the note from public fields. Anything typed into
 * the search box and everything in the current URL stays out of the note. */
function Handoff({
  selected,
  others,
  close,
}: {
  selected: Details;
  others: ShoppingItem[];
  close: () => void;
}) {
  const { route } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const [include, setInclude] = useState(true);
  const [message, setMessage] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const note = [
    copy(
      "Dit zijn testaanbiedingen van BORVAT. Beoordeel mijn keuze op basis van prijs, kenmerken en geschatte bezorging.",
    ),
    copy(
      "Vergelijk alleen dezelfde uitvoering en verpakking. Benoem ontbrekende informatie en bestel niets.",
    ),
    "",
    [
      selected.title,
      selected.variant,
      t.perPack(selected.packQuantity),
      copy(countryNames[route.country]),
    ]
      .filter(Boolean)
      .join(" · "),
    selected.specifications.map(({ name, value }) => name + " " + value).join(" · "),
    "",
    ...[selected, ...(include ? others : [])].map((o, i) =>
      [
        i === 0 ? copy("Je keuze") : null,
        o.seller,
        o.offerId,
        o.shopCode && copy("Aanbodcode") + " " + o.shopCode,
        copy("Per verpakking") + " " + money(o.packCents),
        copy("Bezorging") + " " + money(o.deliveryCents),
        copy("Totaal bezorgd") + " " + money(o.deliveredCents),
        o.estimatedArrival &&
          copy("Verwacht") +
            " " +
            formattedRange(o.estimatedArrival, route.language, route.country, true),
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  ].join("\n");
  async function copyAll() {
    try {
      await navigator.clipboard.writeText(note);
      setMessage(copy("Gekopieerd. Plak de vraag in je assistent."));
    } catch {
      ref.current?.focus();
      ref.current?.select();
      setMessage(copy("De tekst is geselecteerd. Kopieer hem op je apparaat."));
    }
  }
  return (
    <ShopDialog title={copy("Vraag voor je AI-assistent")} close={close} wide>
      <div className="bv-kompas-note">
        <p>
          {copy(
            "Selecteer de tekst die je wilt gebruiken of kopieer alles. Plak je vraag daarna zelf in je assistent.",
          )}
        </p>
        {others.length > 0 && (
          <label>
            <input
              type="checkbox"
              checked={include}
              data-testid="compass-include"
              onChange={(event) => {
                setInclude(event.target.checked);
                setMessage("");
              }}
            />
            {copy("Verkopers van hetzelfde artikel")}
          </label>
        )}
        <textarea
          data-testid="compass-note"
          aria-label={copy("Vraag voor je AI-assistent")}
          readOnly
          value={note}
          ref={ref}
        />
        <button className="brv-cta" data-testid="compass-copy" onClick={copyAll}>
          <Copy size={18} aria-hidden />
          {copy("Kopieer alles")}
        </button>
        <p role="status">{message}</p>
      </div>
    </ShopDialog>
  );
}

function SellerOptions({
  rows,
  onChoose,
}: {
  rows: ShoppingItem[];
  onChoose: (id: string) => void;
}) {
  const copy = useShopCopy(),
    money = useShopMoney();
  const { route } = useShop();
  if (rows.length < 2) return null;
  return (
    <section className="bv-kompas-sellers">
      <h3>{copy("Vergelijk aanbieders")}</h3>
      {rows.map((item, i) => (
        <div key={item.offerId}>
          <span>
            <bdi>{item.seller}</bdi>
            {item.estimatedArrival && (
              <small>{formattedRange(item.estimatedArrival, route.language, route.country)}</small>
            )}
          </span>
          <bdi>{money(item.deliveredCents)}</bdi>
          {i === 0 ? (
            <strong>
              <Check size={16} aria-hidden />
              {copy("Je keuze")}
            </strong>
          ) : (
            <button
              type="button"
              className="bv-link"
              data-testid={"compass-choose-" + item.offerId}
              aria-label={copy("Kies deze verkoper") + " · " + item.seller}
              onClick={() => onChoose(item.offerId)}
            >
              {copy("Kies")}
              <ChevronRight className="bv-forward" size={16} aria-hidden />
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

function Selection({
  selected,
  desk,
  others,
  query,
  onChoose,
}: {
  selected: Details;
  desk: ShoppingDesk;
  others: ShoppingItem[];
  query: SearchRequest | null;
  onChoose: (id: string) => void;
}) {
  const { route } = useShop(),
    money = useShopMoney(),
    copy = useShopCopy(),
    t = useShopText();
  const [showNote, setShowNote] = useState(false);
  const { country, language } = route;
  const pairs = desk
    .pairings({
      country,
      language,
      offerId: selected.offerId,
      maxPairCents: query?.maxDeliveredCents,
    })
    .combinations.filter(
      ({ companion }) =>
        !query?.arriveBy ||
        (!!companion.estimatedArrival && companion.estimatedArrival.to <= query.arriveBy),
    )
    .slice(0, 3);
  const sameSku = others.filter((o) => fits(o, query));
  const options = sameSku.length
    ? desk
        .compare({
          country,
          language,
          offerIds: [selected.offerId, ...sameSku.slice(0, 3).map((o) => o.offerId)],
        })
        .results.filter((row): row is Details => row !== null)
    : [selected];
  return (
    <>
      <div className="bv-kompas-columns">
        <div>
          <article
            className="bv-kompas-match"
            data-testid="compass-result"
            data-offer={selected.offerId}
          >
            <div className="bv-kompas-image">
              <ProductImage
                seed={selected.productId}
                title={selected.title}
                sku={selected.skuId}
                priority
              />
            </div>
            <div className="bv-kompas-info">
              <h2>{selected.title}</h2>
              <p>
                {[selected.variant, t.perPack(selected.packQuantity), selected.seller]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <dl>
                <div>
                  <dt>{copy("Per verpakking")}</dt>
                  <dd>
                    <bdi>{money(selected.packCents)}</bdi>
                  </dd>
                </div>
                <div>
                  <dt>{copy("Bezorging")}</dt>
                  <dd>
                    <bdi>{money(selected.deliveryCents)}</bdi>
                  </dd>
                </div>
                <div>
                  <dt>{copy("Totaal bezorgd")}</dt>
                  <dd>
                    <bdi data-testid="compass-total">{money(selected.deliveredCents)}</bdi>
                  </dd>
                </div>
              </dl>
              {selected.estimatedArrival && (
                <p className="bv-kompas-range">
                  <Truck size={18} aria-hidden />
                  {copy("Verwacht")} {formattedRange(selected.estimatedArrival, language, country)}
                </p>
              )}
              <LocalLink
                href={selected.productPath}
                className="brv-cta"
                data-testid="compass-product"
              >
                {copy("Bekijk product")}
                <ArrowRight size={18} aria-hidden className="bv-forward" />
              </LocalLink>
            </div>
          </article>
          <SellerOptions rows={options} onChoose={onChoose} />
        </div>
        <aside className="bv-kompas-handoff">
          <Sparkles size={27} aria-hidden />
          <h2>{copy("Neem mee naar je AI-assistent")}</h2>
          <p>
            {copy(
              "Vergelijk prijs, bezorging en kenmerken. Jij bepaalt welke gegevens je kopieert.",
            )}
          </p>
          <button
            type="button"
            className="brv-cta-quiet"
            data-testid="compass-preview"
            onClick={() => setShowNote(true)}
          >
            <Copy size={18} aria-hidden />
            {copy("Bekijk de vraag")}
          </button>
          <small>
            {copy(
              "Alleen jij kunt deze vraag kopiëren en delen. Je hoeft geen AI-account te koppelen.",
            )}
          </small>
        </aside>
      </div>
      {!!pairs.length && (
        <section className="bv-kompas-pairings">
          <h2>{copy("Wat past erbij?")}</h2>
          <p>
            {copy(
              "Eén verpakking van elk, inclusief standaardbezorging. Je winkelwagen telt hier niet mee.",
            )}
          </p>
          <div>
            {pairs.map(({ companion, reason, pairDeliveredCents, orders }) => (
              <LocalLink
                key={companion.offerId}
                className="bv-kompas-plus"
                href={companion.productPath}
              >
                <ProductImage seed={companion.productId} title="" sku={companion.skuId} />
                <span>
                  <small>{reason}</small>
                  <strong>{companion.title}</strong>
                  <small>
                    {companion.seller} · {t.perPack(companion.packQuantity)}
                  </small>
                  <b>
                    {copy("Totaal voor beide")} <bdi>{money(pairDeliveredCents)}</bdi>
                  </b>
                  {orders > 1 && <small>{copy("Twee aparte bestellingen")}</small>}
                </span>
              </LocalLink>
            ))}
          </div>
        </section>
      )}
      {showNote && (
        <Handoff selected={selected} others={sameSku} close={() => setShowNote(false)} />
      )}
    </>
  );
}

type Filters = { query: string; budget: string; day: string };
export function AssistantView() {
  const { route, catalog, snapshot, retry, siteTools } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText();
  const at = useDeliveryClock();
  const { country, language, assistantOffer } = route;
  const [form, setForm] = useState<Filters>(() =>
    assistantOffer !== null
      ? { query: "", budget: "", day: "" }
      : { query: copy(examples[0][0]), budget: examples[0][1], day: "" },
  );
  const [applied, setApplied] = useState<SearchRequest | null>(() =>
    assistantOffer === null
      ? { country, language, query: form.query, maxDeliveredCents: 7500 }
      : null,
  );
  const [picked, setPicked] = useState<string | null>(assistantOffer);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [inventoryRetry, setInventoryRetry] = useState(0);
  const inventory = useInventorySnapshots(
    catalog.offers.map((offer) => offer.id),
    inventoryRetry,
  );
  const desk = useMemo(
    () =>
      inventory.status === "loaded"
        ? shoppingDesk(
            reference,
            groundShoppingCatalogue(
              {
                products: catalog.products,
                offers: catalog.offers,
                productSheets: snapshot.productSheets,
                checkoutPolicy: snapshot.checkoutPolicy,
              },
              inventory,
            ),
            at,
          )
        : null,
    [catalog, snapshot.productSheets, snapshot.checkoutPolicy, at, inventory],
  );
  if (snapshot.connectionError)
    return (
      <section className="bv-empty" role="alert">
        <h1>{t.loadError}</h1>
        <button className="brv-cta-quiet" onClick={retry}>
          {t.retry}
        </button>
      </section>
    );
  if (!desk)
    return (
      <section className="bv-empty" role="status" data-testid="compass-inventory">
        <h1>{copy("Wat past bij je budget?")}</h1>
        <p>
          {inventory.status === "loading"
            ? copy("Aanbod controleren…")
            : copy("Het aanbod kon niet worden gecontroleerd. Probeer het opnieuw.")}
        </p>
        {inventory.status === "unavailable" && (
          <button className="brv-cta-quiet" onClick={() => setInventoryRetry((n) => n + 1)}>
            {t.retry}
          </button>
        )}
      </section>
    );
  const results = applied ? desk.search(applied) : null;
  const id = picked ?? results?.results[0]?.offerId;
  const details = id ? desk.product({ country, language, offerId: id }) : null;
  const active = details?.selected && fits(details.selected, applied) ? details.selected : null;
  function submit(fields: Filters) {
    if (!desk) return;
    const parsed = shoppingInputs.search_borvat.safeParse({
      country,
      language,
      query: fields.query.trim(),
      maxDeliveredCents: fields.budget.trim() ? giftBudget(fields.budget) : undefined,
      arriveBy: fields.day || undefined,
    });
    setError(!parsed.success);
    if (!parsed.success) return;
    const input = parsed.data;
    const response = desk.search(input);
    setApplied(input);
    setPicked(response.results[0]?.offerId ?? null);
    setDirty(false);
  }
  function apply(event: FormEvent) {
    event.preventDefault();
    if (isReferenceQuery(form.query)) {
      setCode(form.query);
      setError(false);
      return;
    }
    submit(form);
  }
  function change(patch: Partial<Filters>) {
    setError(false);
    setDirty(true);
    setForm({ ...form, ...patch });
  }
  function example(q: string, budget: string) {
    const fields = { query: copy(q), budget, day: "" };
    setForm(fields);
    submit(fields);
  }
  const list = results?.results.filter((o) => o.productId !== active?.productId) ?? [];
  return (
    <section className="bv-kompas" data-testid="compass">
      <header>
        <div className="bv-kompas-head">
          <div>
            <strong>
              <Compass size={21} aria-hidden />
              BORVAT Kompas
            </strong>
            <h1>{copy("Wat past bij je budget?")}</h1>
          </div>
          <p>
            <Truck size={21} aria-hidden />
            <span>
              {copy("We rekenen de standaardbezorging mee voor")}{" "}
              <b>{copy(countryNames[country])}</b>
            </span>
          </p>
        </div>
        <form onSubmit={apply} autoComplete="off">
          <label>
            {copy("Product, kenmerk of aanbodcode")}
            <input
              required
              data-testid="compass-query"
              maxLength={80}
              type="search"
              dir="auto"
              value={form.query}
              onChange={(e) => change({ query: e.target.value })}
              placeholder={t.searchPlaceholder}
            />
          </label>
          <label>
            {copy("Budget incl. bezorging (€)")}
            <input
              type="text"
              inputMode="decimal"
              maxLength={10}
              value={form.budget}
              placeholder={copy("Vrij te kiezen")}
              data-testid="compass-budget"
              onChange={(e) => change({ budget: e.target.value })}
            />
          </label>
          <label>
            {copy("Uiterlijk in huis")}
            <input
              type="date"
              value={form.day}
              data-testid="compass-date"
              onChange={(e) => change({ day: e.target.value })}
            />
          </label>
          <button data-testid="compass-submit" type="submit">
            <Search size={20} aria-hidden />
            {t.searchButton}
          </button>
        </form>
        {error && (
          <p role="alert">
            {copy("Gebruik een korte productnaam en een bedrag met maximaal twee decimalen.")}
          </p>
        )}
        <div className="bv-kompas-examples">
          <b>{copy("Voorbeelden")}</b>
          {examples.map(([q, budget], i) => (
            <button
              type="button"
              key={q}
              data-testid={"compass-example-" + i}
              onClick={() => example(q, budget)}
            >
              {copy(q)} · <bdi>{money(Number(budget) * 100)}</bdi>
            </button>
          ))}
        </div>
      </header>
      {code !== null && (
        <ShopDialog title={copy("Aanbodcode")} close={() => setCode(null)}>
          <OfferCheck input={code} close={() => setCode(null)} />
        </ShopDialog>
      )}
      {siteTools.status !== "unavailable" && (
        <div className="bv-site-tools" data-testid="site-tools" data-state={siteTools.status}>
          <div>
            <strong role="status">
              {siteTools.status === "active"
                ? copy("AI-producttools beschikbaar")
                : siteTools.status === "off"
                  ? copy("AI-producttools uit")
                  : copy("Je browser kon de producttools niet openen")}
            </strong>
            <details>
              <summary>{copy("Wat kan mijn assistent zien?")}</summary>
              <p>
                {copy(
                  "Deze tools tonen alleen openbare testproducten. Ze hebben geen toegang tot je account, mandje of bestellingen.",
                )}
              </p>
            </details>
          </div>
          {siteTools.status === "blocked" ? (
            <button
              type="button"
              className="brv-cta-quiet"
              data-testid="site-toggle"
              onClick={siteTools.toggle}
            >
              {t.retry}
            </button>
          ) : (
            <button
              type="button"
              className="bv-site-switch"
              role="switch"
              aria-label={copy("Producttools voor AI")}
              aria-checked={siteTools.status === "active"}
              data-testid="site-toggle"
              onClick={siteTools.toggle}
            >
              <span aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {dirty || error ? null : !active || !details ? (
        <div role="status" className="bv-empty" data-testid="compass-empty">
          <h2>
            {picked !== null
              ? copy(
                  "Deze aanbieding is niet meer beschikbaar. Zoek opnieuw om zelf een andere te kiezen.",
                )
              : t.noResults}
          </h2>
          <p>{t.noResultsHint}</p>
        </div>
      ) : (
        <>
          <div role="status" className="bv-kompas-status">
            <span>
              {results ? t.results(results.matchCount) : copy("Je keuze")} ·{" "}
              <bdi>{active.seller}</bdi>
            </span>
            {applied?.maxDeliveredCents !== undefined && (
              <strong>
                <Check size={16} aria-hidden />
                {copy("Over van je budget")}{" "}
                <bdi>{money(applied.maxDeliveredCents - active.deliveredCents)}</bdi>
              </strong>
            )}
          </div>
          <Selection
            key={active.offerId}
            desk={desk}
            selected={active}
            query={applied}
            others={details.otherSellers}
            onChoose={setPicked}
          />
          {!!list.length && (
            <section className="bv-kompas-more">
              <h2>{copy("Andere resultaten")}</h2>
              {list.map((row) => (
                <button type="button" key={row.offerId} onClick={() => setPicked(row.offerId)}>
                  <ProductImage seed={row.productId} title="" sku={row.skuId} />
                  <span>
                    {row.title} · {row.seller}
                  </span>{" "}
                  <bdi>{money(row.deliveredCents)}</bdi>
                  <ChevronRight className="bv-forward" size={18} aria-hidden />
                </button>
              ))}
            </section>
          )}
          <p className="bv-kompas-estimate">
            {copy(
              "Termijn en prijs zijn schattingen voor één verpakking. Controleer ze in de winkel.",
            )}
          </p>
        </>
      )}
    </section>
  );
}
