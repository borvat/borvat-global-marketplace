import { useEffect, useRef, useState } from "react";
import {
  Check,
  ArrowRight,
  BookmarkPlus,
  Plus,
  MapPin,
  CheckCheck,
  ArrowUpRight,
} from "lucide-react";
import { LocalLink } from "./local-link";
import { useShop, cleanSearch, productLink } from "./shop-context";
import { useShopCopy, useShopMoney, useShopText, countryNames } from "./i18n";
import { studioImages } from "./demo-media";
import { ListEditor } from "./list-editor";
import { StudioReview } from "./studio-review";
import { ProductImage } from "./shop-parts";
import { LoadError } from "./discovery-view";
import {
  pickOffer,
  studioSelection,
  type StudioDraft,
  type StudioStory,
} from "../../../lib/commercial/studio";
import { listReview } from "../../../lib/commercial/list-pricing";
import type { CommercialDemoAdapter, DemoOffer } from "../../../lib/commercial/demo-adapter";
import type { ShoppingList } from "../../../lib/commercial/shopping-lists";

// Only explicit choices in this tab. Retain them across a product visit or a
// language switch. The route, local storage and other destinations get no draft.
const drafts = new WeakMap<CommercialDemoAdapter, Map<string, StudioDraft>>();
type Modal =
  | { kind: "review"; locked: NonNullable<ReturnType<typeof listReview>> }
  | { kind: "save"; collection: Pick<ShoppingList, "name" | "lines"> };

function ShopPicture({ story, draftKey }: { story: StudioStory; draftKey: string }) {
  const { adapter, snapshot, route, link } = useShop(),
    t = useShopText(),
    copy = useShopCopy(),
    money = useShopMoney();
  const [draft, setDraft] = useState<StudioDraft>(() => drafts.get(adapter)?.get(draftKey) ?? {});
  const [modal, setModal] = useState<Modal | null>(null);
  const [notice, showNotice] = useState<"added" | "saved" | null>(null);
  const [noImage, setNoImage] = useState(false);
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) done.current?.focus();
  }, [notice]);
  const { rows, entries, stale } = studioSelection(story, draft);
  const all = entries.length === rows.length;
  const review = !stale && entries.length ? listReview(snapshot, route.country, entries) : null;
  const cost = review?.standalone;
  function update(next: StudioDraft) {
    const map = drafts.get(adapter) ?? new Map();
    if (Object.keys(next).length) map.set(draftKey, next);
    else map.delete(draftKey);
    drafts.set(adapter, map);
    setDraft(next);
    showNotice(null);
  }
  const change = (o: DemoOffer, picked: boolean) =>
    update({ ...draft, [o.skuId]: pickOffer(o, picked) });
  const toggleAll = () =>
    update(Object.fromEntries(rows.map(({ offer }) => [offer.skuId, pickOffer(offer, !all)])));
  const label = (o: DemoOffer, title: string) =>
    copy(title) + (o.variant === "Voorbeeldvariant" ? "" : " · " + copy(o.variant));
  const count = entries.length + " / " + rows.length;
  const close = () => setModal(null);
  return (
    <>
      <div className="bv-studio-grid" data-testid="studio-story" data-scene={story.id}>
        <figure className="bv-studio-photo">
          {noImage ? (
            <div className="bv-studio-missing">{copy("Geen productfoto")}</div>
          ) : (
            <div className="bv-studio-image">
              <img
                src={studioImages[story.id]}
                alt={copy(story.description)}
                width="1536"
                height="1024"
                fetchPriority="high"
                onError={() => setNoImage(true)}
              />
              {rows.map(({ article: a, offer: o, picked }, i) => (
                <button
                  key={a.skuId}
                  className="bv-studio-pin"
                  type="button"
                  style={{ left: a.x + "%", top: a.y + "%" }}
                  data-testid={"studio-pin-" + a.productId}
                  aria-label={
                    i +
                    1 +
                    " · " +
                    label(o, a.product.title) +
                    " · " +
                    money(o.priceCents) +
                    " · " +
                    copy(o.sellerName)
                  }
                  aria-pressed={picked}
                  onClick={() => change(o, !picked)}
                >
                  <span aria-hidden>{picked ? <Check strokeWidth={3.5} size={19} /> : i + 1}</span>
                  <bdi aria-hidden>{money(o.priceCents)}</bdi>
                </button>
              ))}
            </div>
          )}
          <figcaption>
            <span>{copy("AI-illustratie. Kies uit de genummerde producten.")}</span>
            {review?.key && (
              <button
                type="button"
                className="bv-studio-quick"
                data-testid="studio-quick"
                onClick={() => setModal({ kind: "review", locked: review })}
              >
                <span>
                  {copy("Bekijk je selectie")} <bdi>({entries.length})</bdi>
                  <small>
                    {copy(countryNames[route.country])} · {copy("Incl. standaardbezorging")}
                  </small>
                </span>
                <strong>
                  <bdi>{money(review.standalone.total)}</bdi>
                </strong>
                <ArrowRight className="bv-forward" size={17} aria-hidden />
              </button>
            )}
          </figcaption>
        </figure>
        <section className="bv-studio-panel" aria-labelledby="studio-items">
          <header>
            <h2 id="studio-items">{copy("Op de foto")}</h2>
            <button className="bv-link" type="button" data-testid="studio-all" onClick={toggleAll}>
              {copy(all ? "Selectie wissen" : "Alles kiezen")}
            </button>
          </header>
          <ol>
            {rows.map(({ article: a, offer: o, picked, stale: old }, i) => {
              const title = label(o, a.product.title);
              return (
                <li key={a.skuId} data-picked={picked} data-testid={"studio-row-" + a.productId}>
                  <div className="bv-studio-pick" aria-hidden>
                    <ProductImage seed={a.productId} sku={o.skuId} title="" />
                    <span aria-hidden>{i + 1}</span>
                  </div>
                  <div className="bv-studio-line">
                    <LocalLink
                      href={productLink(link, o)}
                      className="bv-studio-detail"
                      data-testid={"studio-detail-" + a.productId}
                    >
                      {title} <ArrowUpRight size={13} aria-hidden className="bv-forward" />
                    </LocalLink>
                    {a.offers.length > 1 ? (
                      <select
                        value={o.id}
                        data-testid={"studio-offer-" + a.productId}
                        aria-label={t.soldBy + " · " + title}
                        onChange={(e) => {
                          const next = a.offers.find((offer) => offer.id === e.target.value);
                          if (next) change(next, picked);
                        }}
                      >
                        {a.offers.map((offer) => (
                          <option key={offer.id} value={offer.id}>
                            {copy(offer.sellerName)} · {money(offer.priceCents)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p>{copy(o.sellerName)}</p>
                    )}
                    {old && (
                      <p role="alert">
                        {copy(
                          "Je verkoper is niet meer beschikbaar. Kies dit artikel opnieuw of wis je keuze.",
                        )}{" "}
                        <button type="button" className="bv-link" onClick={() => change(o, false)}>
                          {t.remove}
                        </button>
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid={"studio-pick-" + a.productId}
                    className="bv-studio-price"
                    onClick={() => change(o, !picked)}
                    aria-pressed={picked}
                    aria-label={i + 1 + " · " + title + " · " + money(o.priceCents)}
                  >
                    <bdi>{money(o.priceCents)}</bdi>
                    <span aria-hidden>
                      {picked ? (
                        <Check size={17} strokeWidth={3} />
                      ) : (
                        <Plus size={17} strokeWidth={2.6} />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="bv-studio-actions">
            {notice && (
              <div
                className="bv-studio-done"
                role="status"
                tabIndex={-1}
                ref={done}
                data-testid={"studio-" + notice}
              >
                <CheckCheck size={20} aria-hidden />
                {notice === "added" ? (
                  <>
                    <span>{t.added}</span>{" "}
                    <LocalLink href={link("/cart")} className="bv-link">
                      {t.viewCart}
                      <ArrowRight className="bv-forward" size={14} aria-hidden />
                    </LocalLink>
                  </>
                ) : (
                  <>
                    <span>{copy("Lijstje bewaard.")}</span>
                    <LocalLink
                      className="bv-link"
                      href={link("/discover", { ...cleanSearch, view: "lists" })}
                    >
                      {copy("Mijn lijstjes")}
                      <ArrowRight aria-hidden size={15} className="bv-forward" />
                    </LocalLink>
                  </>
                )}
              </div>
            )}
            <div className="bv-studio-summary" role="status" aria-live="polite" aria-atomic="true">
              <div>
                <strong>
                  {copy("Je selectie")} <bdi>{count}</bdi>
                </strong>
                <small>
                  <MapPin size={14} aria-hidden />
                  {copy(countryNames[route.country])} · {copy("Incl. standaardbezorging")}
                </small>
              </div>
              <bdi data-testid="studio-total" data-cents={cost?.total}>
                {cost ? money(cost.total) : entries.length || stale ? "–" : money(0)}
              </bdi>
            </div>
            {entries.length > 0 && !review?.key && !stale && (
              <p role="alert">
                {copy(
                  "Je kunt niet alles toevoegen. Controleer je mandje en de beschikbare aantallen.",
                )}{" "}
                <LocalLink className="bv-link" href={link("/cart")}>
                  {t.viewCart}
                </LocalLink>
              </p>
            )}
            <div className="bv-studio-buttons">
              <button
                className="brv-cta"
                data-testid="studio-review"
                type="button"
                disabled={!review?.key}
                onClick={() => review?.key && setModal({ kind: "review", locked: review })}
              >
                {copy("Bekijk je selectie")}{" "}
                <ArrowRight aria-hidden className="bv-forward" size={18} />
              </button>
              <button
                className="brv-cta-quiet"
                data-testid="studio-save"
                type="button"
                disabled={!entries.length || stale}
                onClick={() =>
                  setModal({
                    kind: "save",
                    collection: { name: copy(story.title), lines: entries },
                  })
                }
              >
                <BookmarkPlus aria-hidden size={18} />
                {copy("Bewaren")}
              </button>
            </div>
          </div>
        </section>
      </div>
      {modal?.kind === "review" && (
        <StudioReview
          scene={story.id}
          entries={entries}
          locked={modal.locked}
          close={close}
          added={() => {
            close();
            update({});
            showNotice("added");
          }}
        />
      )}
      {modal?.kind === "save" && (
        <ListEditor
          close={close}
          collection={modal.collection}
          saved={() => {
            close();
            showNotice("saved");
          }}
        />
      )}
    </>
  );
}

export function StudioView() {
  const { stories, route, load, link } = useShop(),
    copy = useShopCopy(),
    t = useShopText();
  if (load.status === "error") return <LoadError />;
  if (load.status !== "ready") return <p role="status">{t.loading}</p>;
  const active = route.scene === null ? stories[0] : stories.find((s) => s.id === route.scene);
  const draftKey = route.country + "-" + active?.id;
  return (
    <div className="bv-studio">
      <div className="bv-studio-intro">
        <div>
          <span className="bv-studio-byline" dir="ltr">
            <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden>
              <path d="M8 0 12 6 20 8 14 12 12 20 8 14 0 12 6 8Z" fill="currentColor" />
            </svg>
            BORVAT Studio
          </span>
          <h1 tabIndex={-1} aria-live="polite" data-testid="studio-title">
            {copy(active?.title ?? "Deze foto is niet beschikbaar")}
          </h1>
          {active && <p>{copy("Tik op de nummers om je favorieten te kiezen.")}</p>}
        </div>
        {stories.length > 0 && (
          <nav aria-label={copy("Kies een stad")} className="bv-studio-cities">
            {stories.map((s) => (
              <LocalLink
                key={s.id}
                className="bv-studio-city"
                data-testid={"studio-scene-" + s.id}
                aria-current={active?.id === s.id ? "page" : undefined}
                href={link("/discover", { ...cleanSearch, view: "studio", scene: s.id })}
              >
                <img src={studioImages[s.id]} alt="" width={56} height={40} decoding="async" />
                <span>{copy(s.city)}</span>
              </LocalLink>
            ))}
          </nav>
        )}
      </div>
      {active ? (
        <ShopPicture key={draftKey} story={active} draftKey={draftKey} />
      ) : (
        <div className="bv-studio-unavailable" data-testid="studio-unavailable">
          <p>{copy("Kies een andere foto of bekijk het aanbod voor je land.")}</p>
          <LocalLink className="brv-cta" href={link("/discover", cleanSearch)}>
            {copy("Alle producten")} <ArrowRight size={16} aria-hidden className="bv-forward" />
          </LocalLink>
        </div>
      )}
    </div>
  );
}
