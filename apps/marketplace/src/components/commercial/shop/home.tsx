import { LocalLink } from "./local-link";
import { useEffect, useRef, useState, useId, Children, type ReactNode } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import {
  orderedItems,
  listProducts,
  type ProductListing,
} from "../../../lib/commercial/product-listing";
import { cleanSearch, productLink, useShop } from "./shop-context";
import { useShopCopy, useShopMoney } from "./i18n";
import { ProductCard, ProductImage } from "./shop-parts";
import { categoryProducts, giftImage, studioImages, visibleDepartments } from "./demo-media";
import type { CollectionKey } from "../../../lib/commercial/catalog-locale";

export function ProductRail({
  title,
  items,
  action,
  note,
}: {
  title: ReactNode;
  items: ProductListing[];
  action?: ReactNode;
  note?: string;
}) {
  if (!items.length) return null;
  return (
    <section className="bv-section">
      <div className="bv-row-heading">
        <h2>{title}</h2>
        {action}
      </div>
      {note && (
        <p className="bv-pair-note" data-testid="pair-note">
          {note}
        </p>
      )}
      <Rail label={typeof title === "string" ? title : "BORVAT"} type="products">
        {items.map((item) => (
          <ProductCard key={item.product.id} item={item} />
        ))}
      </Rail>
    </section>
  );
}

/** Native horizontal scrolling plus keyboard-accessible controls. No moving content on a timer. */
function Rail({
  type,
  label,
  children,
}: {
  type: "promo" | "feature" | "category" | "products";
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLUListElement>(null),
    copy = useShopCopy(),
    id = useId();
  const { route } = useShop();
  const [buttons, setButtons] = useState({ prev: false, next: false });
  const rtl = route.language === "ar";
  useEffect(() => {
    const row = ref.current!;
    function update() {
      const x = Math.abs(row.scrollLeft);
      const prev = x > 2,
        next = x + row.clientWidth + 2 < row.scrollWidth;
      setButtons((old) => (old.prev === prev && old.next === next ? old : { prev, next }));
    }
    const resize = new ResizeObserver(update);
    resize.observe(row);
    row.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      resize.disconnect();
      row.removeEventListener("scroll", update);
    };
  }, [children, rtl]);
  function move(direction: number) {
    const el = ref.current!;
    const gap = parseFloat(getComputedStyle(el).columnGap);
    const item = (el.firstElementChild?.getBoundingClientRect().width ?? el.clientWidth) + gap;
    const count = Math.max(1, Math.floor((el.clientWidth + gap + 1) / item));
    el.scrollBy({
      left: (rtl ? -1 : 1) * direction * item * count,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  return (
    <div className={"bv-rail-wrap bv-row-" + type}>
      <a className="bv-skip" href={"#" + id + "-end"}>
        {copy("Sla deze rij over")}
      </a>
      <ul id={id} ref={ref} className="bv-rail" aria-label={label}>
        {Children.toArray(children).map((child, i) => (
          <li key={i}>{child}</li>
        ))}
      </ul>
      {buttons.prev && (
        <button
          type="button"
          className="bv-arrow bv-prev"
          aria-controls={id}
          aria-label={copy("Vorige") + " · " + label}
          onClick={() => move(-1)}
        >
          <ChevronLeft className="bv-forward" />
        </button>
      )}
      {buttons.next && (
        <button
          type="button"
          className="bv-arrow bv-next"
          aria-controls={id}
          aria-label={copy("Volgende") + " · " + label}
          onClick={() => move(1)}
        >
          <ChevronRight className="bv-forward" />
        </button>
      )}
      <span id={id + "-end"} tabIndex={-1} />
    </div>
  );
}

function GiftHero() {
  const copy = useShopCopy(),
    { link } = useShop();
  return (
    <section className="bv-campaign" aria-labelledby="bv-campaign-title">
      <LocalLink
        href={link("/discover", { ...cleanSearch, view: "gifts" })}
        className="bv-hero"
        data-testid="gift-campaign"
      >
        <div className="bv-hero-copy">
          <h1 id="bv-campaign-title" tabIndex={-1}>
            <strong>{copy("Verras iemand")}</strong> <span>{copy("met iets bijzonders")}</span>
          </h1>
          <span className="bv-shop-now">
            {copy("Vind een cadeau")}
            <ArrowRight className="bv-forward" />
          </span>
        </div>
        <div className="bv-hero-photo">
          <img fetchPriority="high" src={giftImage} alt="" width="1536" height="1024" />
        </div>
      </LocalLink>
    </section>
  );
}

type Promotion = {
  bold: string;
  sub: string;
  photos: string[];
  color: string;
  category?: CollectionKey;
  budget?: boolean;
};
const promos: Promotion[] = [
  {
    bold: "Voor iedereen",
    sub: "tot € 50",
    photos: ["prd_019", "prd_025", "prd_012"],
    color: "pink",
    budget: true,
  },
  {
    bold: "Draadloos",
    sub: "geluid",
    photos: ["prd_015", "prd_017"],
    color: "blue",
    category: "Elektronica",
  },
  {
    bold: "Speelplezier",
    sub: "voor thuis",
    photos: ["prd_022", "prd_021"],
    color: "aqua",
    category: "Speelgoed",
  },
  {
    bold: "Blijf in",
    sub: "beweging",
    photos: ["prd_023", "prd_024"],
    color: "pink",
    category: "Sport",
  },
  {
    bold: "Beauty",
    sub: "voor jou",
    photos: ["prd_020", "prd_019"],
    color: "blue",
    category: "Beauty",
  },
  {
    bold: "Alles voor",
    sub: "je keuken",
    photos: ["prd_028", "prd_030"],
    color: "peach",
    category: "Huishouden",
  },
  {
    bold: "Klaar voor",
    sub: "vertrek",
    photos: ["prd_027", "prd_026"],
    color: "blue",
    category: "Reizen",
  },
];
const features = [
  ["Leg je mooiste", "momenten vast", "prd_018"],
  ["Koffie zoals", "jij hem wilt", "prd_028"],
  ["Klein formaat,", "groots geluid", "prd_017"],
  ["Altijd iets", "te drinken", "prd_025"],
  ["Een frisse", "start", "prd_030"],
  ["Werk aan", "je balans", "prd_024"],
];

function Promotions({ items }: { items: ProductListing[] }) {
  const { link, stories } = useShop(),
    copy = useShopCopy(),
    money = useShopMoney();
  const lead = stories[0];
  const byId = new Map(items.map((item) => [item.product.id, item]));
  return (
    <>
      <Rail label={copy("Cadeautips")} type="promo">
        {lead && (
          <LocalLink
            className="bv-promo bv-studio-promo"
            data-testid="studio-promo"
            href={link("/discover", { ...cleanSearch, view: "studio" })}
          >
            <span>
              <strong dir="ltr">BORVAT Studio</strong>
              <br />
              {copy("Shop de foto")}
            </span>
            <img
              className="bv-promo-photo"
              src={studioImages[lead.id]}
              alt=""
              width={1536}
              height={1024}
            />
            <i aria-hidden="true">
              <ArrowRight size={18} className="bv-forward" />
            </i>
          </LocalLink>
        )}
        {promos
          .filter((p) => p.photos.every((id) => byId.has(id)))
          .map((p) => (
            <LocalLink
              key={p.bold}
              href={link("/discover", {
                ...cleanSearch,
                ...(p.category
                  ? { category: p.category }
                  : p.budget
                    ? { view: "gifts", budget: "50" }
                    : {}),
              })}
              className={"bv-promo bv-" + p.color}
            >
              <span>
                <strong>{copy(p.bold)}</strong> {copy(p.sub)}
              </span>
              <span className={"bv-composition bv-set-" + p.photos.length}>
                {p.photos.map((id) => (
                  <ProductImage key={id} seed={id} title="" />
                ))}
              </span>
            </LocalLink>
          ))}
      </Rail>
      <Rail label={copy("Uitgelicht")} type="feature">
        {features.flatMap(([title, subtitle, id]) => {
          const item = byId.get(id);
          if (!item || !item.offer.availabilityExample) return [];
          return [
            <LocalLink key={id} className="bv-feature" href={productLink(link, item.offer)}>
              <span>
                <strong>{copy(title)}</strong> {copy(subtitle)}
              </span>
              <ProductImage seed={id} title={copy(item.product.title)} />
              <span className="bv-feature-price">
                <bdi>{money(item.offer.priceCents)}</bdi>
              </span>
              <span className="bv-feature-go">
                <ChevronRight className="bv-forward" size={18} />
              </span>
            </LocalLink>,
          ];
        })}
      </Rail>
    </>
  );
}

export function Categories({ items }: { items: ProductListing[] }) {
  const { link } = useShop(),
    copy = useShopCopy();
  const categories = visibleDepartments(items);
  if (!categories.length) return null;
  return (
    <section className="bv-section">
      <div className="bv-row-heading">
        <h2>
          {copy("Onze favoriete")} <span>{copy("categorieën")}</span>
        </h2>
        <LocalLink className="bv-link" href={link("/discover", cleanSearch)}>
          {copy("Alles bekijken")}
        </LocalLink>
      </div>
      <Rail label={copy("Categorieën")} type="category">
        {categories.map(([category, id]) => (
          <LocalLink
            className="bv-category"
            key={category}
            href={link("/discover", { ...cleanSearch, category })}
            data-testid={"category-tile-" + category.toLowerCase()}
          >
            <span>
              <ProductImage seed={id} title="" />
            </span>
            {copy(category)}
          </LocalLink>
        ))}
      </Rail>
    </section>
  );
}

export function MarketplaceHome() {
  const { catalog, route, link, preferences } = useShop(),
    copy = useShopCopy();
  const items = listProducts(catalog, {
    query: "",
    category: "Alles",
    sort: "price",
    country: route.country,
    language: route.language,
  });
  const available = items.filter((item) => item.offer.availabilityExample > 0);
  const directory = Object.entries(categoryProducts)
    .map(([category]) => ({
      category,
      items: items.filter((i) => i.product.category === category),
    }))
    .filter((c) => c.items.length);
  return (
    <div className="bv-home">
      <GiftHero />
      <Promotions items={available} />
      <Categories items={items} />
      <ProductRail
        title={copy("Onze selectie")}
        items={orderedItems(available, [
          "prd_015",
          "prd_007",
          "prd_023",
          "prd_028",
          "prd_016",
          "prd_019",
          "prd_006",
          "prd_027",
          "prd_002",
          "prd_012",
          "prd_017",
          "prd_018",
        ])}
        action={
          <LocalLink className="bv-link" href={link("/discover", cleanSearch)}>
            {copy("Alles bekijken")}
          </LocalLink>
        }
      />
      <ProductRail
        title={copy("Net bekeken")}
        items={orderedItems(items, preferences.recent)}
        action={
          <button className="bv-link" onClick={preferences.clearHistory}>
            {copy("Geschiedenis wissen")}
          </button>
        }
      />
      <ProductRail
        title={copy("Tot en met € 50")}
        items={available.filter((item) => item.offer.priceCents <= 5000)}
        action={
          <LocalLink className="bv-link" href={link("/discover", { ...cleanSearch, max: "50" })}>
            {copy("Alles bekijken")}
          </LocalLink>
        }
      />
      <ProductRail
        title={copy("Wonen en tuin")}
        items={available.filter((item) =>
          ["Wonen", "Tuin", "Verlichting", "Textiel"].includes(item.product.category),
        )}
      />
      <section className="bv-section bv-directory">
        <div className="bv-row-heading">
          <h2>{copy("Ontdek alles bij BORVAT")}</h2>
        </div>
        <div className="bv-directory-columns">
          {directory.map(({ category, items }) => (
            <div key={category}>
              <h3>
                <LocalLink
                  href={link("/discover", { ...cleanSearch, category })}
                  className="bv-category-link"
                >
                  {copy(category)}
                </LocalLink>
              </h3>
              {items.slice(0, 4).map(({ product, offer }) => (
                <LocalLink
                  key={product.id}
                  className="bv-directory-item"
                  href={productLink(link, offer)}
                >
                  {copy(product.title)}
                </LocalLink>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
