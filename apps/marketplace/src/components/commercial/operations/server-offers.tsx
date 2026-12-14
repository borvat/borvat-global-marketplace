import { useRef, useState } from "react";
import { CatalogMatching, type MatchCard } from "./catalog-matching";
import { issues } from "../shop/product-messages";
import { Search } from "lucide-react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { parseDemoPrice } from "../../../lib/commercial/demo-adapter";
import { normalizeSearch } from "../../../lib/commercial/product-listing";
import { useShopCopy, useShopMoney, useShopText, useShopLanguage } from "../shop/i18n";

export type OperatorOffer = {
  id: string;
  sku: string;
  gtin?: string | null;
  seller: string;
  seller_name: string;
  price: number;
  pack: number;
  version: number;
  supported: boolean;
  productIssue: keyof typeof issues | null;
  seller_state: string;
  state: "review" | "draft" | "published";
  info: { title: string; variant: string };
};
type Props = {
  admin: boolean;
  busy: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
};
const status = { review: "Ter beoordeling", published: "Zichtbaar", draft: "Concept" };

function OfferEditor({
  offer: o,
  admin,
  busy,
  run,
  reload,
  held,
}: Props & { offer: OperatorOffer; held: boolean }) {
  const copy = useShopCopy(),
    money = useShopMoney(),
    t = useShopText(),
    language = useShopLanguage();
  const numeric = (o.price / 100).toFixed(2);
  const initial = ["nl", "de", "fr"].includes(language) ? numeric.replace(".", ",") : numeric;
  const [price, setPrice] = useState(initial);
  const canEdit = o.seller_state === "approved" && !o.productIssue;
  const decide = (method: "price" | "submit" | "publish" | "return") =>
    void run(async () => {
      const link = method === "publish" || method === "return" ? "review" : method;
      const action =
        link === "price"
          ? { price: parseDemoPrice(price.trim()) }
          : link === "review"
            ? { decision: method }
            : {};
      await commerceApi("offers/" + link, { offerId: o.id, version: o.version, ...action });
      await reload();
    });
  return (
    <div className="op-offer" data-testid={"server-offer-" + o.id}>
      <div className="op-row">
        <h3>
          {copy(o.info.title)} · {money(o.price)}
        </h3>
        <b className={"op-state " + o.state} data-testid={"server-offer-state-" + o.id}>
          {copy(status[o.state])}
        </b>
      </div>
      <small>
        {copy(o.seller_name)} · <bdi>{o.sku}</bdi> ·{" "}
        {o.info.variant !== "Voorbeeldvariant" && copy(o.info.variant) + " · "}
        {t.perPack(o.pack)} · v{o.version}
      </small>
      {o.productIssue && (
        <p className="my-2 text-sm text-destructive">{copy(issues[o.productIssue])}</p>
      )}
      {o.seller_state !== "approved" && (
        <p className="my-2 text-sm text-destructive">
          {copy(
            o.seller_state === "review"
              ? "Deze winkel is nog niet goedgekeurd."
              : "Dit verkopersaccount is opgeschort.",
          )}
        </p>
      )}
      {!o.supported && (
        <p className="my-2 text-sm text-destructive">
          {copy(
            "De voorraadkoppeling ondersteunt dit artikel, deze prijs of deze verpakking nog niet.",
          )}
        </p>
      )}
      {held && !admin ? (
        <p role="status" className="mt-2 font-semibold text-primary">
          {copy("Prijsvoorstel in behandeling")}
        </p>
      ) : admin ? (
        <div className="op-tools">
          <button
            type="button"
            className="brv-cta-quiet"
            data-testid={"server-return-" + o.id}
            disabled={busy}
            onClick={() => decide("return")}
          >
            {copy("Terug naar concept")}
          </button>
          <button
            type="button"
            className="brv-cta"
            data-testid={"server-publish-" + o.id}
            disabled={busy || !o.supported || !canEdit}
            onClick={() => decide("publish")}
          >
            {copy("Publiceer in demo")}
          </button>
        </div>
      ) : (
        <form
          className="op-tools"
          onSubmit={(e) => {
            e.preventDefault();
            decide("price");
          }}
        >
          <label className="op-price">
            <span aria-hidden>€</span>
            <input
              aria-label={copy("Voorbeeldprijs in euro") + " · " + o.sku}
              data-testid={"server-price-" + o.id}
              disabled={busy || !canEdit}
              dir="ltr"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="brv-cta-quiet"
            data-testid={"server-draft-" + o.id}
            disabled={busy || !canEdit || price === initial}
          >
            {copy(o.state === "published" ? "Offline als concept" : "Bewaar concept")}
          </button>
          {o.state === "draft" && (
            <button
              type="button"
              className="brv-cta"
              data-testid={"server-submit-" + o.id}
              disabled={busy || !canEdit || price !== initial}
              onClick={() => decide("submit")}
            >
              {copy("Vraag beoordeling")}
            </button>
          )}
        </form>
      )}
    </div>
  );
}

export function ServerOffers({
  offers,
  pending,
  matches,
  ...props
}: Props & { matches: MatchCard[]; offers: OperatorOffer[]; pending: string[] }) {
  const copy = useShopCopy(),
    t = useShopText(),
    language = useShopLanguage();
  const section = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState(""),
    [size, setSize] = useState(6);
  const rows = offers.filter(
    (o) =>
      (!props.admin || o.state === "review") &&
      normalizeSearch([o.id, o.sku, copy(o.info.title), copy(o.seller_name)].join(" ")).includes(
        normalizeSearch(query),
      ),
  );
  return (
    <>
      <CatalogMatching
        admin={props.admin}
        cards={matches}
        offers={offers}
        send={(body) =>
          void props.run(async () => {
            try {
              await commerceApi("offers/match", body);
            } finally {
              await props.reload();
            }
          })
        }
        show={(id) => {
          setQuery(id);
          setSize(6);
          requestAnimationFrame(() => {
            section.current?.focus();
            section.current?.scrollIntoView({ block: "center" });
          });
        }}
      />
      <section className="op-panel" data-testid="server-offers">
        <header className="op-section">
          <h2 ref={section} tabIndex={-1}>
            {copy(props.admin ? "Aanbodbeoordeling" : "Mijn aanbiedingen")}
          </h2>
          <b>{t.results(rows.length)}</b>
        </header>
        {!props.admin && (
          <p className="op-panel-info mt-2">
            {copy(
              "Bewaar je een zichtbaar aanbod als concept? Dan gaat het direct offline tot de volgende goedkeuring. Gebruik een prijsvoorstel om zichtbaar te blijven.",
            )}
          </p>
        )}
        {(offers.length > 6 || !!query) && (
          <div className="op-filters">
            <label>
              <Search size={18} aria-hidden />
              <input
                type="search"
                value={query}
                placeholder={copy("Zoek op product of SKU")}
                aria-label={copy("Zoek op product of SKU")}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSize(6);
                }}
              />
            </label>
          </div>
        )}
        {rows.slice(0, size).map((o) => (
          <OfferEditor
            key={[o.id, o.version, language].join("/")}
            offer={o}
            held={pending.includes(o.id)}
            {...props}
          />
        ))}
        {!rows.length && (
          <p className="op-empty">
            {props.admin && !query ? copy("Geen aanbiedingen in de wachtrij.") : t.noResults}
          </p>
        )}
        {rows.length > size && (
          <button type="button" className="bv-link op-more" onClick={() => setSize((s) => s + 6)}>
            {copy("Meer tonen")} ({rows.length - size})
          </button>
        )}
      </section>
    </>
  );
}
