import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Box,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Languages,
  Menu,
  Search,
  ShieldCheck,
} from "lucide-react";
import { languages, pages, sections, guideEntry } from "./app.js";
import {
  createDesk,
  dispatch,
  command,
  saveDesk,
  restoreDesk,
  shops,
  who,
  available,
  queue,
  requested,
  statement,
  companyUsage,
  companyShops,
  companyClock,
  missingSteps,
} from "./workflows.mjs";
import {
  Desk,
  useDesk,
  Button,
  Icon,
  Logo,
  Notice,
  Badge,
  Modal,
  localize,
  initialFilter,
  searchItem,
  ProductTitle,
  Blank,
  atRisk,
} from "./ui.jsx";
import { Today } from "./today.jsx";
import { Catalogue, ProductModal } from "./products.jsx";
import { Orders, Returns, ShipmentModal } from "./fulfilment.jsx";
import { Finance, Invoices, BillingModal } from "./billing.jsx";
import { Operations, ActivityModal } from "./operations.jsx";

const prefKey = "borvat.seller.ui.1";
const journalKey = (shop) => "borvat.seller.journal.1." + shop;
function preferences() {
  let pref = {};
  try {
    pref = JSON.parse(sessionStorage.getItem(prefKey)) || {};
  } catch {
    /* ephemeral session */
  }
  const params = new URLSearchParams(location.search);
  const entry = guideEntry(location.hash);
  const desired = entry?.lang || params.get("lang") || pref.lang;
  return {
    lang:
      typeof desired === "string" && Object.hasOwn(languages, desired)
        ? desired
        : document.documentElement.lang,
    shop:
      typeof pref.shop === "string" && Object.hasOwn(shops, pref.shop)
        ? pref.shop
        : "noord",
    page: entry?.page ?? (pages.includes(pref.page) ? pref.page : "home"),
  };
}
function load(shop) {
  let raw;
  try {
    raw = sessionStorage.getItem(journalKey(shop));
  } catch {
    return { s: createDesk(shop), storage: "volatile" };
  }
  if (raw !== null) {
    try {
      return { s: restoreDesk(shop, raw), storage: "storage" };
    } catch {
      return { s: createDesk(shop), storage: "damagedSession" };
    }
  }
  return { s: createDesk(shop), storage: "storage" };
}
function persist(shop, s) {
  try {
    sessionStorage.setItem(journalKey(shop), saveDesk(s));
    return "storage";
  } catch {
    return "volatile";
  }
}
function companyShelf(shop, current = {}) {
  const next = { ...current };
  for (const key of companyShops(shop)) next[key] ??= load(key);
  return next;
}
function App() {
  const [prefs, setPrefs] = useState(preferences);
  const [lang, setLang] = useState(prefs.lang);
  const [route, setRoute] = useState({
    page: prefs.page,
    ...initialFilter,
    index: 1,
  });
  const [overlay, setOverlay] = useState(null);
  const [flash, setFlash] = useState("");
  const heading = useRef(null);
  const [shelf, setShelf] = useState(() => companyShelf(prefs.shop));
  const { s, storage } = shelf[prefs.shop];
  const clock = useRef({
    at: companyClock(prefs.shop, shelf),
    start: performance.now(),
  });
  const now = () =>
    clock.current.at +
    Math.max(0, Math.floor(performance.now() - clock.current.start));
  const [panel, setPanel] = useState(false);
  const stateRef = useRef(s);
  const l = useMemo(() => localize(lang), [lang]);
  const { t } = l;
  const shopInfo = who(s.shop);
  const setWorkspace = (next, mode) => {
    stateRef.current = next;
    setShelf((prev) => ({ ...prev, [next.shop]: { s: next, storage: mode } }));
  };
  const page = route.page;
  const go = (next, params = {}) => {
    if (!pages.includes(next)) return;
    setPanel(false);
    setOverlay(null);
    setRoute({
      page: next,
      ...initialFilter,
      ...params,
      index: route.index + 1,
    });
  };
  const open = (kind, data = {}) => {
    setFlash("");
    setOverlay({ kind, ...data });
    setPanel(false);
  };
  const close = () => setOverlay(null);
  const changeShop = (shop) => {
    if (shop === s.shop) return;
    const linked = companyShelf(shop, shelf);
    stateRef.current = linked[shop].s;
    setShelf(linked);
    clock.current = {
      at: companyClock(shop, linked),
      start: performance.now(),
    };
    setPrefs({ ...prefs, shop });
    setFlash("");
    go("home");
  };
  const restart = () => {
    const next = createDesk(s.shop);
    setWorkspace(next, persist(s.shop, next));
    clock.current = {
      at: companyClock(next.shop, { ...shelf, [next.shop]: { s: next } }),
      start: performance.now(),
    };
    go("home");
    setFlash("resetDone");
  };
  const act = (kind, payload = {}, opts = {}) => {
    if (stateRef.current !== s) throw Error("stale");
    const entry = command(s, kind, payload, Math.max(now(), s.at));
    const next = dispatch(s, entry);
    const mode =
      storage === "damagedSession" ? storage : persist(next.shop, next);
    setWorkspace(next, mode);
    if (!opts.silent) setFlash(opts.message || "saved");
    return next;
  };
  useEffect(() => {
    try {
      sessionStorage.setItem(
        prefKey,
        JSON.stringify({ lang, shop: s.shop, page }),
      );
    } catch {
      /* in-memory copy stays active */
    }
  }, [lang, s.shop, page]);
  useLayoutEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = l.rtl ? "rtl" : "ltr";
    document.title = t(page) + " · BORVAT";
  }, [lang, page, l, t]);
  useEffect(() => {
    if (route.index > 1) {
      if (guideEntry(location.hash)) {
        try {
          history.replaceState(null, "", location.href.split("#")[0]);
        } catch {
          /* Local-file policies may keep the original bookmark. */
        }
      }
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
  }, [route.index]);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(""), 3800);
    return () => clearTimeout(timer);
  }, [flash, s]);
  useEffect(() => {
    const shortcut = (e) => {
      if (
        !overlay &&
        !panel &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        open("find");
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [overlay, panel]);
  const derived = useMemo(() => {
    const active = queue(s);
    const summary = statement(s);
    const claims = summary.claims.filter(
      (c) => !["released", "credited"].includes(c.status),
    );
    const counts = {
      orders: active.length,
      returns: claims.length,
      support: s.messages.filter((m) => m.state === "waitingSeller").length,
      invoices: requested(s).length,
      products: s.products.length,
      register: missingSteps.length - s.registration.length,
    };
    return {
      summary,
      counts,
      active,
      claims,
      fees: companyUsage(s.shop, shelf),
      today: active.filter((o) => atRisk(s, o)),
    };
  }, [s, shelf]);
  const ctx = {
    ...l,
    ...derived,
    s,
    shopInfo,
    storage,
    page,
    route,
    overlay,
    go,
    open,
    close,
    act,
    now,
    restart,
    changeShop,
    setLang,
    setPanel,
  };
  const view =
    {
      home: Today,
      products: Catalogue,
      orders: Orders,
      returns: Returns,
      finance: Finance,
      invoices: Invoices,
    }[page] || Operations;
  const View = view;
  return (
    <Desk.Provider value={ctx}>
      <a className="skip" href="#main">
        {t("skip")}
      </a>
      <div className={"layout" + (s.preferences.compact ? " condensed" : "")}>
        <aside className="side">
          <Navigation />
        </aside>
        <main id="main">
          <header className="bar">
            <div className="mobile-line">
              <button
                type="button"
                className="round"
                data-testid="menu"
                aria-label={t("menu")}
                onClick={() => setPanel(true)}
              >
                <Menu size={21} />
              </button>
              <Logo />
              <ShopSelect />
            </div>
            <div className="toolbar">
              <div className="heading">
                <small>
                  BORVAT{" "}
                  <ChevronRight className="point" aria-hidden size={12} />
                  {t(page)}
                </small>
                <h1 tabIndex={-1} ref={heading}>
                  {t(page === "products" ? "catalogue" : page)}
                </h1>
              </div>
              <div className="tools">
                <Badge tone="blue">{t("demo")}</Badge>
                <button
                  type="button"
                  aria-label={t("search")}
                  data-testid="global"
                  className="search-launch"
                  onClick={() => open("find")}
                >
                  <Search size={17} aria-hidden />
                  <span>{t("global")}</span>
                  <kbd>Ctrl K</kbd>
                </button>
                <label className="lang">
                  <Languages size={17} aria-hidden />
                  <span className="sr">{t("language")}</span>
                  <select
                    value={lang}
                    data-testid="language"
                    onChange={(e) => setLang(e.target.value)}
                  >
                    {Object.entries(languages).map(([id, name]) => (
                      <option lang={id} key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="round"
                  type="button"
                  aria-label={t("notices")}
                  data-testid="notices"
                  onClick={() => open("notices")}
                >
                  <Bell size={18} />
                  {derived.counts.support + derived.today.length > 0 && (
                    <span className="dot" />
                  )}
                </button>
                <button
                  className="round"
                  type="button"
                  data-testid="help"
                  aria-label={t("help")}
                  onClick={() => open("help")}
                >
                  <CircleHelp size={18} />
                </button>
              </div>
            </div>
          </header>
          {storage !== "storage" && <Notice alert>{t(storage)}</Notice>}
          <div className="page stack" key={s.shop + route.index}>
            <View />
          </div>
          <footer>
            <span>
              <ShieldCheck size={16} aria-hidden />
              {t("disclaimer")}
            </span>
            <Button variant="link" onClick={() => open("licenses")}>
              {t("licenses")}
            </Button>
          </footer>
        </main>
        <nav className="mobile-nav" aria-label={t("daily")}>
          {["home", "orders", "products", "invoices"].map((id) => (
            <NavLink key={id} id={id} mini />
          ))}
          <button
            type="button"
            data-testid="more"
            onClick={() => setPanel(true)}
          >
            <Menu size={18} />
            {t("more")}
          </button>
        </nav>
        {panel && (
          <Modal
            title={t("menu")}
            close={() => setPanel(false)}
            test="nav-dialog"
          >
            <Navigation mobile />
          </Modal>
        )}
        {overlay && (
          <Overlay
            key={s.shop + ":" + overlay.kind + ":" + (overlay.id || "")}
          />
        )}
        <div
          role="status"
          aria-live="polite"
          className={flash ? "flash" : "sr"}
        >
          {flash && (
            <>
              <Icon name="success" />
              {t(flash)}
            </>
          )}
        </div>
      </div>
    </Desk.Provider>
  );
}
function ShopSelect() {
  const { s, t, changeShop } = useDesk();
  return (
    <label className="shop-pick">
      <span className="sr">{t("allShops")}</span>
      <select
        aria-label={t("allShops")}
        value={s.shop}
        onChange={(e) => changeShop(e.target.value)}
      >
        {Object.entries(shops).map(([k, v]) => (
          <option key={k} value={k}>
            {v.name}
          </option>
        ))}
      </select>
      <ChevronDown size={16} aria-hidden />
    </label>
  );
}
function NavLink({ id, mini = false }) {
  const { go, page, counts, t } = useDesk();
  return (
    <button
      data-nav={id}
      type="button"
      aria-current={page === id ? "page" : undefined}
      onClick={() => go(id)}
    >
      <Icon name={id} size={mini ? 20 : 17} />
      {mini
        ? t(
            {
              home: "navHome",
              orders: "navOrders",
              products: "navProducts",
              invoices: "navInvoices",
            }[id],
          )
        : t(id)}
      {counts[id] > 0 && (!mini || ["orders", "invoices"].includes(id)) && (
        <span className="nav-count">{counts[id]}</span>
      )}
    </button>
  );
}
function Navigation({ mobile = false }) {
  const { go, t, s, shopInfo, counts } = useDesk();
  return (
    <>
      {!mobile && (
        <button className="side-logo" onClick={() => go("home")}>
          <span className="symbol">
            <Box size={22} aria-hidden />
          </span>
          <span>
            <Logo />
            <small>{t("sellerDesk")}</small>
          </span>
        </button>
      )}
      <div className="store">
        <div className="shop-line">
          <span className="avatar">{shopInfo.tag}</span>
          <div>
            <ShopSelect />
            <small>{shopInfo.entity}</small>
          </div>
        </div>
        <div className="store-stats">
          <span>
            <strong>
              {
                s.products.filter(
                  (p) => p.state === "live" && available(s, p) > 0,
                ).length
              }
            </strong>
            {t("live")}
          </span>
          <span>
            <strong>{counts.orders}</strong>
            {t("orders")}
          </span>
          <span>
            <strong>{counts.returns}</strong>
            {t("returns")}
          </span>
        </div>
      </div>
      <nav className="side-nav" aria-label={t("menu")}>
        {Object.entries(sections).map(([section, items]) => (
          <div key={section}>
            <p>{t(section)}</p>
            {items.map((id) => (
              <NavLink id={id} key={id} />
            ))}
          </div>
        ))}
      </nav>
      <div className="owner">
        <span>{t("user")}</span>
        <small>
          {t("owner")} · {t("local")}
        </small>
      </div>
    </>
  );
}

function Finder() {
  const { s, t, title, open, go, close } = useDesk();
  const [q, set] = useState("");
  const input = useRef();
  const text = q.trim().toLowerCase();
  const matches = (...keys) =>
    keys.some((key) =>
      String(key || "")
        .toLowerCase()
        .includes(text),
    );
  useEffect(() => {
    input.current?.focus();
  }, []);
  const rows = [
    ...pages
      .filter((id) => matches(t(id)))
      .map((id) => [id, t(id), () => go(id)]),
    ...s.products
      .filter((p) => searchItem(p, title, q))
      .map((p) => [
        p.sku,
        <ProductTitle p={p} />,
        () => open("offer", { id: p.sku }),
      ]),
    ...s.orders
      .filter((o) => matches(o.id, o.tracking))
      .map((o) => [
        o.id,
        t("order") + " · " + o.id,
        () => open("order", { id: o.id }),
      ]),
    ...s.returns
      .filter((r) => matches(r.id, r.tracking, r.order))
      .map((r) => [
        r.id,
        t("return") + " · " + r.id,
        () => open("ticket", { id: r.id }),
      ]),
    ...[...s.invoices, ...s.credits]
      .filter((i) => matches(i.id, i.order))
      .map((i) => [i.id, i.id, () => open("document", { id: i.id })]),
  ];
  return (
    <Modal title={t("searchAll")} close={close} test="finder">
      <input
        type="search"
        data-testid="global-search"
        ref={input}
        value={q}
        maxLength={70}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.nativeEvent.isComposing &&
            rows.length === 1
          ) {
            // The new dialog focuses its close button. Consume the key here so
            // that the browser does not also activate that newly focused button.
            e.preventDefault();
            rows[0][2]();
          }
        }}
        aria-label={t("search")}
        placeholder={t("global")}
      />
      <div className="links">
        {rows.map(([key, label, click]) => (
          <button type="button" key={key} onClick={click}>
            {label}
            <Icon name="forward" />
          </button>
        ))}
      </div>
      {!rows.length && <Blank />}
    </Modal>
  );
}
function Overlay() {
  const {
    overlay: { kind },
    t,
    go,
    close,
    counts,
    storage,
    restart,
    open,
  } = useDesk();
  if (kind === "find") return <Finder />;
  if (["offer", "create", "import", "submitDraft"].includes(kind))
    return <ProductModal />;
  if (
    [
      "order",
      "pickList",
      "label",
      "ticket",
      "openReturn",
      "reviewPack",
    ].includes(kind)
  )
    return <ShipmentModal />;
  if (["issue", "document"].includes(kind)) return <BillingModal />;
  if (["message", "question", "registration"].includes(kind))
    return <ActivityModal />;
  return (
    <Modal title={t(kind)} close={close} test={kind + "-dialog"}>
      {kind === "licenses" && (
        <pre dir="ltr" lang="en">
          {document.querySelector("#licenses")?.content.textContent}
        </pre>
      )}
      {kind === "notices" && (
        <div className="links">
          {["orders", "support", "returns", "invoices", "register"].map((k) => (
            <button key={k} type="button" onClick={() => go(k)}>
              {t(k)} <Badge tone="blue">{counts[k]}</Badge>
            </button>
          ))}
        </div>
      )}
      {kind === "help" && (
        <>
          <Notice>{t("disclaimer")}</Notice>
          <p>{t("privacy")}</p>
          <p>{t(storage)}</p>
          <div className="links">
            {[
              "products",
              "orders",
              "returns",
              "invoices",
              "finance",
              "register",
            ].map((id) => (
              <button type="button" key={id} onClick={() => go(id)}>
                <Icon name={id} />
                {t(id)}
                <Icon name="forward" />
              </button>
            ))}
          </div>
          <Button onClick={() => open("reset")}>{t("reset")}</Button>
        </>
      )}
      {kind === "reset" && (
        <>
          <p>{t("resetNote")}</p>
          <div className="actions">
            <Button onClick={close}>{t("cancel")}</Button>
            <Button
              onClick={restart}
              data-testid="reset-confirm"
              variant="danger"
            >
              {t("reset")}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

createRoot(document.getElementById("root")).render(<App />);
