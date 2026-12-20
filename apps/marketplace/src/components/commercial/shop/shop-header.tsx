import { LocalLink } from "./local-link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Compass,
  Globe2,
  Headphones,
  Heart,
  Menu,
  Search,
  ShoppingCart,
  Store,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import {
  COUNTRIES,
  LANGUAGES,
  type BuyerCountry,
} from "../../../../../../packages/markets/index.mjs";
import { packEstimates } from "../../../lib/commercial/one-pack";
import { listProducts } from "../../../lib/commercial/product-listing";
import { isReferenceQuery } from "../../../lib/commercial/offer-reference";
import { OfferCheck } from "./offer-check";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";
import { SHIPPING_METHODS, marketPayments } from "../../../lib/commercial/shop-pricing";
import { cleanSearch, productLink, useShop } from "./shop-context";
import {
  countryNames,
  languageNames,
  useShopMoney,
  useShopCopy,
  useShopText,
  usePaymentCopy,
} from "./i18n";
import { ProductImage } from "./shop-parts";
import { visibleDepartments } from "./demo-media";

import { PreferenceControls } from "./preference-controls";
import { BorvatMark } from "./brand";
declare const __BORVAT_IDENTITY_LAB__: boolean;
export function Wordmark() {
  const { link } = useShop(),
    copy = useShopCopy();
  return (
    <LocalLink
      href={link("/")}
      className="bv-logo"
      data-testid="header-logo"
      aria-label={copy("BORVAT – naar de startpagina")}
    >
      <BorvatMark />
    </LocalLink>
  );
}

function SearchBar() {
  const { catalog, route, navigate, link } = useShop(),
    t = useShopText(),
    copy = useShopCopy(),
    money = useShopMoney();
  const [value, setValue] = useState(route.query);
  const [reference, setReference] = useState<string | null>(null);
  const [opened, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setValue(route.query);
    setReference(null);
    setOpen(false);
    setActive(-1);
  }, [route.query, route.path]);
  const suggestions =
    opened && value.trim() && !isReferenceQuery(value)
      ? listProducts(catalog, {
          query: value,
          delivered: route.withDelivery
            ? packEstimates(catalog.offers, route.country, null)
            : undefined,
          category: "Alles",
          country: route.country,
          language: route.language,
          sort: "title",
        }).slice(0, 5)
      : [];
  const expand = suggestions.length > 0;
  function submit(e: FormEvent) {
    e.preventDefault();
    const suggestion = suggestions[active];
    setOpen(false);
    if (isReferenceQuery(value)) {
      setReference(value);
      setActive(-1);
      return;
    }
    input.current?.blur();
    navigate(
      suggestion
        ? productLink(link, suggestion.offer)
        : link("/discover", {
            ...cleanSearch,
            price: route.withDelivery ? "delivered" : null,
            q: value.trim() || null,
          }),
    );
  }
  return (
    <>
      <form
        className="bv-search"
        role="search"
        action="/discover"
        method="get"
        data-testid="header-search-form"
        onSubmit={submit}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setOpen(false);
            setActive(-1);
          }
        }}
      >
        <input type="hidden" name="country" value={route.country} />
        <input type="hidden" name="lang" value={route.language} />
        <div className="bv-search-field">
          <input
            type="search"
            name="q"
            role="combobox"
            aria-label={t.searchLabel}
            autoComplete="off"
            ref={input}
            maxLength={200}
            value={value}
            data-testid="search-input"
            placeholder={t.searchPlaceholder}
            aria-autocomplete="list"
            aria-expanded={expand}
            aria-controls={expand ? "bv-options" : undefined}
            aria-activedescendant={suggestions[active] ? "bv-option-" + active : undefined}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setValue(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setOpen(false);
                setActive(-1);
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setOpen(true);
                if (expand)
                  setActive((i) =>
                    e.key === "ArrowDown"
                      ? (i + 1) % suggestions.length
                      : i <= 0
                        ? suggestions.length - 1
                        : i - 1,
                  );
              }
            }}
          />
          {value && (
            <button
              className="bv-clear"
              type="button"
              aria-label={copy("Wis zoekopdracht")}
              onClick={() => {
                setValue("");
                setActive(-1);
                input.current?.focus();
              }}
            >
              <X size={18} />
            </button>
          )}
          <button type="submit" data-testid="search-submit" aria-label={t.searchButton}>
            <Search size={23} />
          </button>
        </div>
        {expand && (
          <ul
            className="bv-options"
            id="bv-options"
            role="listbox"
            aria-label={t.suggestions}
            data-testid="search-suggestions"
          >
            {suggestions.map(({ product, offer, delivered }, i) => (
              <li
                key={product.id}
                id={"bv-option-" + i}
                role="option"
                aria-selected={i === active}
                data-testid={"search-suggestion-" + product.id}
                className={delivered ? "bv-priced-option" : undefined}
                data-total={delivered?.totalCents}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  setActive(-1);
                  input.current?.blur();
                  navigate(productLink(link, offer));
                }}
              >
                <ProductImage seed={product.id} sku={offer.skuId} title="" />
                <span>
                  {copy(product.title)}
                  <small>{copy(delivered ? "Prijs met bezorging" : product.category)}</small>
                </span>
                <bdi>{money(delivered?.totalCents ?? offer.priceCents)}</bdi>
              </li>
            ))}
          </ul>
        )}
      </form>
      {reference !== null && (
        <ShopDialog title={copy("Aanbodcode")} close={() => setReference(null)}>
          <OfferCheck input={reference} close={() => setReference(null)} />
        </ShopDialog>
      )}
    </>
  );
}

export function MarketControls() {
  const { route, link, navigate } = useShop(),
    copy = useShopCopy();
  return (
    <div className="bv-market">
      <label title={copy(countryNames[route.country])}>
        <span aria-hidden className={"bv-flag " + route.country} />
        <span className="sr-only">{copy("Land")}</span>
        <select
          aria-label={copy("Land")}
          id="buyer-country"
          data-testid="country-select"
          value={route.country}
          onChange={(event) =>
            navigate(link(route.path, { country: event.target.value as BuyerCountry }))
          }
        >
          {COUNTRIES.map((key) => (
            <option key={key} value={key}>
              {copy(countryNames[key])}
            </option>
          ))}
        </select>
        <span aria-hidden>{route.country}</span>
        <ChevronDown aria-hidden size={14} />
      </label>
      <label title={languageNames[route.language]}>
        <Globe2 aria-hidden size={15} />
        <span className="sr-only">{copy("Taal")}</span>
        <select
          id="buyer-language"
          aria-label={copy("Taal")}
          data-testid="language-select"
          value={route.language}
          onChange={(event) => navigate(link(route.path, { lang: event.target.value }))}
        >
          {LANGUAGES.map((key) => (
            <option lang={key} key={key} value={key}>
              {languageNames[key]}
            </option>
          ))}
        </select>
        <span aria-hidden>{route.language.toUpperCase()}</span>
        <ChevronDown aria-hidden size={14} />
      </label>
    </div>
  );
}

export function ShopDialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    copy = useShopCopy();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = before;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={"bv-dialog" + (wide ? " bv-wide" : "")}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="bv-dialog-inner">
        <header>
          <h2>{title}</h2>
          <button className="bv-icon" type="button" onClick={close} aria-label={copy("Sluiten")}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function CategoryMenu({ close }: { close: () => void }) {
  const { link, route, catalog, showCampaign, stories } = useShop(),
    copy = useShopCopy();
  const visible = visibleDepartments(
    listProducts(catalog, {
      country: route.country,
      category: "Alles",
      sort: "title",
      query: "",
    }),
  );
  return (
    <ShopDialog title={copy("Categorieën")} close={close} wide>
      <div className="bv-category-menu">
        {visible.map(([category, id]) => (
          <LocalLink
            href={link("/discover", { ...cleanSearch, category })}
            data-testid={"nav-category-" + category.toLowerCase()}
            key={category}
            className="bv-menu-item"
            onNavigate={close}
          >
            {showCampaign && <ProductImage seed={id} title="" />}
            <span>{copy(category)}</span>
            <ChevronRight size={17} className="bv-forward" />
          </LocalLink>
        ))}
      </div>
      <div className="bv-menu-links">
        <LocalLink
          href={link("/discover", { ...cleanSearch, view: "assistant" })}
          onNavigate={close}
        >
          BORVAT Kompas
        </LocalLink>
        <LocalLink href={link("/discover", cleanSearch)} onNavigate={close}>
          {copy("Alle producten")}
        </LocalLink>
        {showCampaign && (
          <LocalLink href={link("/discover", { ...cleanSearch, view: "gifts" })} onNavigate={close}>
            {copy("Cadeaus & inspiratie")}
          </LocalLink>
        )}
        {stories.length > 0 && (
          <LocalLink
            href={link("/discover", { ...cleanSearch, view: "studio" })}
            onNavigate={close}
          >
            BORVAT Studio
          </LocalLink>
        )}
        <LocalLink href={link("/discover", { ...cleanSearch, max: "50" })} onNavigate={close}>
          {copy("Tot en met € 50")}
        </LocalLink>
        <LocalLink href={link("/workbench")} onNavigate={close}>
          {copy("Verkopen")}
        </LocalLink>
      </div>
    </ShopDialog>
  );
}

export function HelpPanel({ close, topic }: { close: () => void; topic: string }) {
  const { link, route, snapshot } = useShop(),
    copy = useShopCopy(),
    t = useShopText(),
    money = useShopMoney(),
    paymentCopy = usePaymentCopy();
  const standard = SHIPPING_METHODS.standaard,
    express = SHIPPING_METHODS.express;
  const sections: Record<string, ReactNode> = {
    "Over deze winkel": (
      <>
        <p>
          {copy(
            "Bestellingen plaatsen, verzenden en betalen doe je hier met testgegevens. Gebruik alleen verzonnen contactgegevens.",
          )}
        </p>
        <p>
          {copy(
            "De foto’s zijn gegenereerde sfeerbeelden. Kleuren en accessoires kunnen afwijken van de gekozen variant.",
          )}
        </p>
        <p>{t.footerNote}</p>
      </>
    ),
    "Winkels vergelijken": copy(
      "Vergelijk prijzen van verschillende winkels voor dezelfde uitvoering. Je kiest zelf de verkoper.",
    ),
    Bezorging: snapshot.offers.some((o) => o.rates?.[route.country]) ? (
      <>
        <p>
          {copy(
            "De bezorgkosten en levertijd hangen af van de winkel en het bezorgland. Bekijk de voorwaarden bij het artikel.",
          )}
        </p>
        <p data-testid="delivery-scope">{copy("Je rekent per winkel af.")}</p>
        <p>{copy("Indicatieve testlevertijden; er wordt geen zending aangemaakt.")}</p>
      </>
    ) : (
      <>
        {snapshot.checkoutPolicy === "separate" ? (
          <p data-testid="delivery-scope">
            {copy("Je rekent per winkel af.")}{" "}
            {copy(
              "De grens voor gratis bezorging geldt per winkel. Bedragen van verschillende winkels tellen niet bij elkaar op.",
            )}
          </p>
        ) : (
          <p>{copy("Verzending per bestelling")}</p>
        )}
        <p>
          {t.standard} · {money(standard.priceCents)} · {t.freeFrom} {money(standard.freeFromCents)}{" "}
          · {copy(standard.deliveryDays)}
        </p>
        <p>
          {t.express} · {money(express.priceCents)} · {copy(express.deliveryDays)}
        </p>
        <p>{copy("Indicatieve testlevertijden; er wordt geen zending aangemaakt.")}</p>
      </>
    ),
    Betalen: (
      <>
        {marketPayments(route.country).map((k) => (
          <p key={k}>{paymentCopy[k].join(" · ")}</p>
        ))}
      </>
    ),
    "Annuleren en retourneren": (
      <>
        <div data-testid="help-returns">
          {CONNECTED_TEST_COMMERCE ? (
            <>
              <p>
                {copy(
                  "Open je testbestelling. Zolang je nog niet hebt betaald, kun je de bestelling annuleren.",
                )}
              </p>
              <h3 className="mt-3 font-bold">{copy("Overeenkomst herroepen")}</h3>
              <p>
                {copy(
                  "Kies bij de verkoper in je bestelling welke artikelen je wilt herroepen. Je krijgt meteen een bevestiging en kunt die als e-mailbestand bewaren.",
                )}
              </p>
              <p>{copy("De retourzending en eventuele terugbetaling worden apart verwerkt.")}</p>
              <h3 className="mt-3 font-bold">{copy("Retour aanmelden")}</h3>
              <p>
                {copy(
                  "Na de testbetaling kun je per retour één artikel en het aantal kiezen. Je bestelling toont of je na de terugbetaling nog andere stuks kunt aanmelden.",
                )}
              </p>
            </>
          ) : (
            <p>
              {copy(
                "Open je testbestelling. Annuleren kan tot de verkoper begint met voorbereiden. Daarna kun je per verkoper één artikel voor retour aanmelden.",
              )}
            </p>
          )}
          <p>{copy("De melding zelf verandert de voorraad niet en start geen terugbetaling.")}</p>
        </div>
      </>
    ),
    "Je gegevens": (
      <>
        <p>
          {copy(
            CONNECTED_TEST_COMMERCE
              ? "Testbestellingen staan op de testserver. Dit apparaat bewaart je mandje en favorieten."
              : "Je mandje, favorieten en testbestellingen staan in deze browser. Je kijkgeschiedenis blijft in dit tabblad.",
          )}
        </p>
        <PreferenceControls />
      </>
    ),
  };
  return (
    <ShopDialog title={copy("Klantenservice")} close={close}>
      <div className="bv-help">
        {Object.entries(sections).map(([key, body]) => (
          <details key={key} open={topic === key}>
            <summary>{copy(key)}</summary>
            <div>{body}</div>
          </details>
        ))}
      </div>
      <LocalLink className="bv-link" href={link("/requests")} onNavigate={close}>
        {copy("Bestelstatus")}
        <ArrowRight size={17} className="bv-forward" />
      </LocalLink>
      {CONNECTED_TEST_COMMERCE && !snapshot.operator && (
        <LocalLink
          className="bv-link mt-2"
          href={link("/requests", { view: "questions" })}
          onNavigate={close}
          data-testid="help-questions"
        >
          {copy("Mijn vragen aan BORVAT")}
          <ArrowRight size={17} className="bv-forward" />
        </LocalLink>
      )}
    </ShopDialog>
  );
}

function DeliveryLabel() {
  const { route, snapshot } = useShop(),
    copy = useShopCopy();
  return copy(
    snapshot.checkoutPolicy === "separate" || snapshot.offers.some((o) => o.rates?.[route.country])
      ? "Verzendkosten per winkel"
      : "Standaard gratis vanaf € 50",
  );
}
export function ShopHeader() {
  const { link, route, snapshot, preferences, showCampaign, stories, answers } = useShop(),
    copy = useShopCopy(),
    t = useShopText();
  const [panel, setPanel] = useState("");
  const close = () => setPanel("");
  const qty = snapshot.cart.reduce((n, line) => n + line.quantity, 0);
  const test = CONNECTED_TEST_COMMERCE ? copy("TESTSERVER") : copy("TESTOMGEVING");
  return (
    <header className="bv-header">
      <div className="bv-shell bv-utility">
        <button onClick={() => setPanel("Bezorging")}>
          <Check size={15} />
          <DeliveryLabel />
        </button>
        <button onClick={() => setPanel("Winkels vergelijken")}>
          <Check size={15} />
          {copy("Prijs en voorraad per verkoper")}
        </button>
        <span className="bv-utility-note">{copy("Geen betaling of levering")}</span>
        <button
          className="bv-test-label"
          data-testid="test-environment-banner"
          onClick={() => setPanel("Over deze winkel")}
        >
          {test}
          <span className="bv-extra">
            {!CONNECTED_TEST_COMMERCE && " · " + copy("Hoe werkt het?")}
          </span>
        </button>
      </div>
      <div className="bv-brandbar">
        <div className="bv-shell bv-bar">
          <button
            className="bv-icon bv-mobile-menu"
            aria-label={copy("Menu")}
            onClick={() => setPanel("categories")}
          >
            <Menu />
          </button>
          <Wordmark />
          <SearchBar />
          <nav className="bv-quick" aria-label={copy("Mijn BORVAT")}>
            <LocalLink
              className="bv-icon bv-orders"
              data-testid="nav-orders"
              href={link("/requests")}
              aria-label={
                answers.total
                  ? copy("Bestellingen") +
                    " · " +
                    copy("BORVAT heeft geantwoord") +
                    " · " +
                    answers.total
                  : copy("Bestellingen")
              }
              title={answers.total ? copy("BORVAT heeft geantwoord") : t.orders}
            >
              <UserRound />
              <span>{copy("Mijn BORVAT")}</span>
              {answers.total > 0 && (
                <b aria-hidden data-testid="buyer-answers">
                  {answers.total > 99 ? "99+" : answers.total}
                </b>
              )}
            </LocalLink>
            <LocalLink
              className="bv-icon"
              data-testid="nav-saved"
              href={link("/discover", { ...cleanSearch, view: "saved" })}
              aria-label={copy("Favorieten")}
              title={copy("Favorieten")}
            >
              <Heart />
              {preferences.saved.length > 0 && <b>{preferences.saved.length}</b>}
            </LocalLink>
            <LocalLink
              className="bv-icon"
              data-testid="nav-cart"
              href={link("/cart")}
              aria-label={t.cart + " (" + qty + ")"}
              title={t.cart}
            >
              <ShoppingCart />
              {qty > 0 && <b data-testid="cart-count">{qty}</b>}
            </LocalLink>
          </nav>
        </div>
      </div>
      <div className="bv-nav-band">
        <nav className="bv-shell bv-nav" aria-label={copy("Hoofdnavigatie")}>
          <button
            className="bv-categories"
            aria-haspopup="dialog"
            aria-expanded={panel === "categories"}
            onClick={() => setPanel("categories")}
          >
            {copy("Categorieën")}
            <ChevronDown size={20} />
          </button>
          {showCampaign && (
            <LocalLink
              className="bv-extra"
              href={link("/discover", { ...cleanSearch, view: "gifts" })}
            >
              {copy("Cadeaus & inspiratie")}
            </LocalLink>
          )}
          <LocalLink className="bv-extra" href={link("/discover", { ...cleanSearch, max: "50" })}>
            {copy("Tot en met € 50")}
          </LocalLink>
          {stories.length > 0 && (
            <LocalLink
              className="bv-extra bv-studio-nav"
              data-testid="studio-nav"
              href={link("/discover", { ...cleanSearch, view: "studio" })}
            >
              BORVAT Studio
            </LocalLink>
          )}
          <LocalLink
            href={link("/discover", { ...cleanSearch, view: "assistant" })}
            className="bv-extra bv-compass-nav"
            aria-current={route.assistant ? "page" : undefined}
            data-testid="compass-nav"
          >
            <Compass size={17} aria-hidden /> Kompas
          </LocalLink>
          <span className="bv-spacer" />
          <LocalLink href={link("/workbench")} className="bv-aux bv-extra bv-sell">
            {copy("Verkopen")}
          </LocalLink>
          <LocalLink href={link("/requests")} className="bv-aux bv-extra">
            {copy("Bestelstatus")}
          </LocalLink>
          <button
            className="bv-aux bv-help-nav"
            aria-label={copy("Klantenservice")}
            onClick={() => setPanel("Over deze winkel")}
          >
            <CircleHelp size={18} />
            <span>{copy("Klantenservice")}</span>
          </button>
          <MarketControls />
        </nav>
      </div>
      {typeof __BORVAT_IDENTITY_LAB__ !== "undefined" && __BORVAT_IDENTITY_LAB__ && (
        <div className="bv-shell" style={{ paddingBlock: 5, textAlign: "end" }}>
          <a
            data-testid="account-trial"
            className="bv-link"
            style={{ minHeight: 40, fontSize: 14 }}
            href={
              "/borvat-identity/account?" +
              new URLSearchParams({
                country: route.country,
                lang: route.language,
                ...(route.productId && route.offerId && route.skuId
                  ? { offer: route.offerId, sku: route.skuId, product: route.productId }
                  : {}),
              }).toString()
            }
          >
            <UserRound size={17} aria-hidden />
            {copy("Mijn BORVAT")} · {copy("Inloggen")} · {test}
          </a>
        </div>
      )}
      {panel === "categories" ? (
        <CategoryMenu close={close} />
      ) : panel ? (
        <HelpPanel close={close} topic={panel} />
      ) : null}
    </header>
  );
}

export function ShopFooter() {
  const { link, showCampaign, snapshot } = useShop(),
    copy = useShopCopy(),
    t = useShopText(),
    [topic, setTopic] = useState("");
  const menu: Record<string, string[]> = {
    Klantenservice: ["Over deze winkel", "Winkels vergelijken", "Je gegevens"],
    "Verzending en betaling": ["Bezorging", "Betalen", "Annuleren en retourneren"],
  };
  return (
    <footer className="bv-footer">
      <div className="bv-service">
        <div className="bv-shell">
          <button data-testid="footer-delivery" onClick={() => setTopic("Bezorging")}>
            <Truck />
            <DeliveryLabel />
          </button>
          <button onClick={() => setTopic("Winkels vergelijken")}>
            <Store />
            {copy("Je kiest zelf je verkoper")}
          </button>
          <button onClick={() => setTopic("Over deze winkel")}>
            <Headphones />
            {copy("Klantenservice")}
          </button>
        </div>
      </div>
      <div className="bv-shell">
        <div className="bv-footer-columns">
          <section>
            <h2>{copy("Winkelen")}</h2>
            <LocalLink href={link("/discover", cleanSearch)}>{copy("Alle producten")}</LocalLink>
            {showCampaign && (
              <LocalLink href={link("/discover", { ...cleanSearch, view: "gifts" })}>
                {copy("Cadeautips")}
              </LocalLink>
            )}
            <LocalLink href={link("/discover", { ...cleanSearch, max: "50" })}>
              {copy("Tot en met € 50")}
            </LocalLink>
          </section>
          <section>
            <h2>{copy("Mijn BORVAT")}</h2>
            <LocalLink href={link("/requests")}>{copy("Bestellingen")}</LocalLink>
            <LocalLink href={link("/discover", { ...cleanSearch, view: "saved" })}>
              {copy("Favorieten")}
            </LocalLink>
            <LocalLink
              href={link("/discover", { ...cleanSearch, view: "lists" })}
              data-testid="footer-lists"
            >
              {copy("Mijn lijstjes")}
            </LocalLink>
            <LocalLink href={link("/discover", { ...cleanSearch, view: "assistant" })}>
              BORVAT Kompas
            </LocalLink>
            <LocalLink href={link("/cart")}>{t.cart}</LocalLink>
          </section>
          {Object.entries(menu).map(([title, items]) => (
            <section key={title}>
              <h2>{copy(title)}</h2>
              {title === "Klantenservice" && CONNECTED_TEST_COMMERCE && !snapshot.operator && (
                <LocalLink
                  href={link("/requests", { view: "questions" })}
                  data-testid="footer-questions"
                >
                  {copy("Mijn vragen aan BORVAT")}
                </LocalLink>
              )}
              {title === "Verzending en betaling" &&
                CONNECTED_TEST_COMMERCE &&
                !snapshot.operator && (
                  <LocalLink href={link("/requests")} data-testid="footer-withdrawal">
                    {copy("Overeenkomst herroepen")}
                  </LocalLink>
                )}
              {items.map((k) => (
                <button
                  key={k}
                  data-testid={
                    k === "Je gegevens"
                      ? "footer-privacy"
                      : k === "Annuleren en retourneren"
                        ? "footer-returns"
                        : undefined
                  }
                  onClick={() => setTopic(k)}
                >
                  {copy(k)}
                </button>
              ))}
            </section>
          ))}
          <section>
            <h2>{copy("Verkopen")}</h2>
            <LocalLink href={link("/workbench")} data-testid="footer-workbench">
              {t.workbench}
            </LocalLink>
          </section>
        </div>
        <div className="bv-legal">
          <b>BORVAT</b>
          <span>{t.footer}</span>
          <button onClick={() => setTopic("Over deze winkel")}>
            {copy("Fictieve producten en gegenereerde beelden")}
          </button>
        </div>
      </div>
      {topic && <HelpPanel topic={topic} close={() => setTopic("")} />}
    </footer>
  );
}
