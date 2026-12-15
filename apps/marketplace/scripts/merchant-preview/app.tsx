import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Globe2, ShoppingBag, Store, X } from "lucide-react";
import { BorvatMark } from "../../src/components/commercial/shop/brand";
import {
  CountryContext,
  ShopLanguageContext,
  type ShopLanguage,
  useShopCopy,
} from "../../src/components/commercial/shop/i18n";
import type { BuyerCountry } from "../../src/lib/commercial/buyer-discovery";
import type { ShopSection } from "../../src/lib/commercial/merchant-desk";
import {
  MerchantNav,
  MerchantFinance,
  MerchantToday,
} from "../../src/components/commercial/operations/merchant/desk";
import { Inventory, Picking } from "../../src/components/commercial/operations/merchant/stock";
import {
  InvoiceRegister,
  DocumentReceipt,
  type RouteChoice,
} from "../../src/components/commercial/operations/merchant/invoices";
import { useMerchant } from "../../src/components/commercial/operations/merchant/format";
import { exercise, type Example } from "./model";
import { defaults, shops } from "../../src/lib/commercial/payout-example";
import { Calculator } from "../../src/components/commercial/operations/merchant/example/calculator";
import { words } from "../../src/components/commercial/operations/merchant/example/words";

const modes = [
  ["nl", "NL", "Nederlands · NL"],
  ["nl", "BE", "Nederlands · BE"],
  ["fr", "BE", "Français · BE"],
  ["de", "DE", "Deutsch · DE"],
  ["fr", "FR", "Français · FR"],
  ["en", "NL", "English"],
  ["ar", "NL", "العربية"],
] as const satisfies readonly (readonly [ShopLanguage, BuyerCountry, string])[];
type Detail = NonNullable<ReturnType<Example["detail"]>>;

function OrderDialog({ detail, onDismiss }: { detail: Detail; onDismiss: () => void }) {
  const { language, money, t, time, date } = useMerchant(),
    w = words(language),
    copy = useShopCopy();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  const { item, order, document: paper, claim, delivery } = detail;
  return (
    <dialog
      aria-labelledby="pv-order"
      ref={ref}
      className="pv-dialog"
      onClose={onDismiss}
      data-testid="order-dialog"
    >
      <div className="md-layout">
        <div className="md-paper">
          <div className="md-spread">
            <h2 className="md-heading" id="pv-order">
              <ShoppingBag size={18} aria-hidden />
              <bdi>#{item.order}</bdi>
            </h2>
            <button
              type="button"
              className="md-link"
              data-testid="close-order"
              onClick={() => ref.current?.close()}
            >
              {w("close")}
              <X size={17} aria-hidden />
            </button>
          </div>
          <p className="md-muted">
            {paper.shop} · <bdi>{delivery.parcel}</bdi>
          </p>
          <dl className="md-totals">
            <div>
              <dt>
                {order.lines[0].quantity} × {copy(order.lines[0].title)}
              </dt>
              <dd>
                <bdi>{money(item.grossCents)}</bdi>
              </dd>
            </div>
            <div>
              <dt>{w("ordered")}</dt>
              <dd>{time(item.createdAt)}</dd>
            </div>
            <div>
              <dt>{t("recent")}</dt>
              <dd>{delivery.receivedAt === null ? t("waiting") : time(delivery.receivedAt)}</dd>
            </div>
            {delivery.reportedAt !== undefined && (
              <div>
                <dt>{t("reportedLate")}</dt>
                <dd>{time(delivery.reportedAt)}</dd>
              </div>
            )}
            {claim && (
              <div>
                <dt>{t(claim.status)}</dt>
                <dd>
                  <bdi>{money(claim.amountCents)}</bdi>
                </dd>
              </div>
            )}
            <div>
              <dt>{w("original")}</dt>
              <dd>{delivery.due ? date(delivery.due, true) : "—"}</dd>
            </div>
          </dl>
          <p className="md-muted">{delivery.due ? w("saleInfo") : t("notDue")}</p>
          <DocumentReceipt seller={item.seller} view={paper} order={order} />
        </div>
      </div>
    </dialog>
  );
}
function Orders({ example, open }: { example: Example; open: (id: string) => void }) {
  const { language, money, t, date } = useMerchant(),
    w = words(language);
  const [search, filter] = useState("");
  const items = example.data.summary.deliveries.filter((r) =>
    r.order.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div className="md-layout">
      <section className="md-paper pv-orders">
        <div className="md-spread">
          <h2 className="md-heading">
            <ShoppingBag aria-hidden size={19} />
            {t("orders")}
            <span>{items.length}</span>
          </h2>
          <input
            data-testid="order-search"
            className="md-field"
            type="search"
            value={search}
            onChange={(e) => filter(e.target.value)}
            aria-label={w("search")}
            placeholder={w("search")}
          />
        </div>
        <div className="md-entries">
          {items.map((row) => (
            <button
              type="button"
              key={row.order}
              onClick={() => open(row.order)}
              data-testid="order-row"
            >
              <span>
                <bdi>#{row.order}</bdi>
                <small>
                  {row.receivedAt === null
                    ? t("waiting")
                    : t("recent") + " · " + date(row.receivedAt)}
                </small>
              </span>
              <bdi>{money(row.grossCents)}</bdi>
              <ChevronRight size={17} aria-hidden />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

// A local guide may link directly to the invoice review. Accept only the
// exact country and language pairs offered in the portable file. Unknown
// fragments cannot preselect a merchant, an issuer or any other setting.
function entryMode(invoices: boolean) {
  const suffix = invoices ? "/invoices" : "";
  return modes.findIndex(([lang, region]) => location.hash === "#" + lang + "-" + region + suffix);
}
function Preview({ mode, select }: { mode: number; select: (n: number) => void }) {
  const { language, t } = useMerchant(),
    w = words(language);
  const [index, shop] = useState(0);
  const [page, go] = useState<ShopSection>(() =>
    entryMode(true) >= 0
      ? "invoices"
      : document.body.hasAttribute("data-payments")
        ? "payments"
        : "simulator",
  );
  const [ticket, openOrder] = useState("");
  const [revision, reset] = useState(0);
  const [settings, config] = useState(() => shops.map((_, i) => defaults(i)));
  const [choices, save] = useState<(RouteChoice | undefined)[]>([]);
  const model = useMemo(() => exercise(index, settings[index]), [index, settings]);
  const detail = model.detail(ticket);
  const header = useRef<HTMLHeadingElement>(null);
  const choice = choices[index];
  const register = {
    ...model.register,
    ...(choice ? { route: choice.route, version: choice.version + 1 } : {}),
  };
  const change = (next: ShopSection) => {
    go(next);
    requestAnimationFrame(() => {
      header.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    });
  };
  const saveChoice = (value: RouteChoice) => {
    if (
      value.seller === register.seller &&
      register.version === value.version &&
      value.acknowledged
    )
      save((existing) => shops.map((_, i) => (i === index ? value : existing[i])));
  };
  const update = (v: (typeof settings)[number]) =>
    config((old) => old.map((x, i) => (index === i ? v : x)));
  return (
    <div className="bv pv">
      <a className="pv-skip" href="#main">
        {w("skip")}
      </a>
      <header className="pv-top">
        <div className="pv-wrap">
          <div className="pv-brand">
            <span aria-label="BORVAT" role="img">
              <BorvatMark />
            </span>
            <span>{w("test")}</span>
          </div>
          <div className="pv-tools">
            {language !== "ar" && (
              <button
                type="button"
                className="pv-ar"
                lang="ar"
                data-testid="to-ar"
                onClick={() => select(6)}
              >
                العربية
              </button>
            )}
            <label className="pv-control">
              <Globe2 aria-hidden size={17} />
              <select
                dir="auto"
                aria-label={w("language")}
                data-testid="market"
                value={mode}
                onChange={(e) => select(Number(e.target.value))}
              >
                {modes.map(([ln, c, name], i) => (
                  <option key={ln + c} lang={ln} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </header>
      <main id="main" className="pv-wrap" tabIndex={-1}>
        <div className="pv-route">
          <div>
            <h1 tabIndex={-1} ref={header}>
              {t("title")}
            </h1>
            <p className="pv-safe">{t("test")}</p>
          </div>
          <label className="pv-control pv-shop">
            <Store size={19} aria-hidden />
            <select
              data-testid="shop"
              dir="ltr"
              aria-label={w("shop")}
              value={index}
              onChange={(e) => {
                openOrder("");
                shop(Number(e.target.value));
              }}
            >
              {shops.map((s, i) => (
                <option key={s} value={i}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
        <MerchantNav
          current={page}
          select={change}
          sections={[
            "simulator",
            "overview",
            "orders",
            "picking",
            "products",
            "payments",
            "invoices",
          ]}
        />
        <div key={index} className="pv-view">
          {page === "simulator" && (
            <Calculator
              key={revision}
              model={model}
              config={settings[index]}
              change={update}
              details={() => change("payments")}
              reset={() => {
                update(defaults(index));
                reset((n) => n + 1);
              }}
            />
          )}
          {page === "overview" && (
            <MerchantToday
              data={model.data}
              showOrder={openOrder}
              details={() => change("payments")}
            />
          )}
          {page === "orders" && <Orders example={model} open={openOrder} />}
          {page === "picking" && (
            <Picking offers={model.offers} stock={model.stock} showOrder={openOrder} />
          )}
          {page === "products" && (
            <div className="md-layout">
              <Inventory offers={model.offers} stock={model.stock} />
            </div>
          )}
          {page === "payments" && (
            <MerchantFinance
              s={model.data.summary}
              showOrder={openOrder}
              comparison={model.comparison}
            />
          )}
          {page === "invoices" && (
            <InvoiceRegister
              key={register.version}
              data={register}
              save={saveChoice}
              saved={!!choice}
              showOrder={openOrder}
            />
          )}
        </div>
        {detail && <OrderDialog detail={detail} onDismiss={() => openOrder("")} />}
        <p className="pv-foot">{w("note")}</p>
      </main>
    </div>
  );
}
export function App() {
  const [mode, select] = useState(() => {
    // A local guide can select a supported language and country on first load.
    // Unknown fragments (including the skip link) preserve the file default.
    const index = Math.max(entryMode(false), entryMode(true));
    return index < 0 ? (document.documentElement.lang === "ar" ? 6 : 0) : index;
  });
  const [language, country] = modes[mode];
  // Keep the first visible result and the document locale in the same commit.
  useLayoutEffect(() => {
    document.documentElement.lang = language === "ar" ? "ar" : language + "-" + country;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.title = "BORVAT · " + words(language)("try");
  }, [country, language]);
  return (
    <CountryContext.Provider value={country}>
      <ShopLanguageContext.Provider value={language}>
        <Preview mode={mode} select={select} />
      </ShopLanguageContext.Provider>
    </CountryContext.Provider>
  );
}
