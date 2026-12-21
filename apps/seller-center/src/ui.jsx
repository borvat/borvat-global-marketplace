import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Boxes,
  Building2,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Download,
  FileText,
  Gift,
  LayoutDashboard,
  LineChart,
  Megaphone,
  MessagesSquare,
  Package,
  ReceiptText,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Tags,
  Truck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { assortment } from "../../marketplace/src/lib/commercial/assortment";
import { catalogText } from "../../marketplace/src/lib/commercial/catalog-locale";
import { translator } from "./app.js";
import { shopDay } from "../../../packages/markets/settlement.mjs";
import { available, serial } from "./catalog.mjs";
export const Desk = createContext(null);
export const useDesk = () => useContext(Desk);
export const iconMap = {
  home: LayoutDashboard,
  products: Boxes,
  orders: ShoppingCart,
  returns: RotateCcw,
  support: MessagesSquare,
  invoices: ReceiptText,
  finance: Wallet,
  promos: Tags,
  ads: Megaphone,
  analytics: BarChart3,
  perf: ShieldCheck,
  rewards: Gift,
  team: Users,
  register: Building2,
  settings: Settings2,
  overview: LineChart,
  invoice: FileText,
  pick: Package,
  waiting: Clock3,
  shipping: Truck,
  success: CircleCheck,
  warning: AlertCircle,
  check: Check,
  arrow: ArrowRight,
  forward: ChevronRight,
  download: Download,
};
export const initialFilter = Object.freeze({
  q: "",
  key: "all",
  tab: null,
  country: "all",
});
export function Icon({ name, size = 18 }) {
  const Glyph = iconMap[name] || Package;
  return (
    <Glyph
      aria-hidden
      size={size}
      className={["arrow", "forward"].includes(name) ? "point" : ""}
    />
  );
}
export function localize(lang) {
  const locale = {
    nl: "nl-NL",
    de: "de-DE",
    fr: "fr-FR",
    en: "en-IE",
    ar: "ar-SY-u-nu-latn",
  }[lang];
  const eur = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
  });
  const fmt = (opts) =>
    new Intl.DateTimeFormat(locale, { timeZone: "Europe/Amsterdam", ...opts });
  const short = fmt({ day: "numeric", month: "short" });
  const long = fmt({
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const hour = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const parse = (v) => (typeof v === "string" ? Date.parse(v + "T12:00Z") : v);
  const title = (p) =>
    p.title ||
    catalogText(assortment.find((a) => a.id === "prd_0" + p.image).title, lang);
  const number = new Intl.NumberFormat(locale);
  const names = new Intl.DisplayNames(locale, { type: "region" });
  return {
    t: translator(lang),
    lang,
    rtl: lang === "ar",
    title,
    market: (code) => names.of(code),
    num: (n) => number.format(n),
    amount: (n) => (Number.isSafeInteger(n) ? eur.format(n / 100) : "—"),
    short: (v) => short.format(parse(v)),
    date: (v) => long.format(parse(v)),
    time: (v) => hour.format(parse(v)),
    when: (v) => short.format(parse(v)) + " · " + hour.format(parse(v)),
  };
}
export function download(name, contents, type = "text/csv;charset=utf-8") {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(new Blob([contents], { type }));
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
export function productOf(s, sku) {
  return s.products.find((p) => p.sku === sku);
}
export function statusOf(s, p) {
  return p.state === "live" && available(s, p) === 0 ? "soldOut" : p.state;
}
export function Logo() {
  return (
    <span className="brand" dir="ltr">
      BOR<span>V</span>AT
    </span>
  );
}
export function TextMoney({ n }) {
  return <bdi dir="ltr">{useDesk().amount(n)}</bdi>;
}
export function Card({
  title,
  icon,
  action,
  children,
  className = "",
  ...props
}) {
  return (
    <section className={"card " + className} {...props}>
      {(title || action) && (
        <div className="head">
          <h2>
            {icon && <Icon name={icon} size={20} />}
            {title}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Button({ children, variant = "base", icon, tail, ...props }) {
  return (
    <button type="button" className={"btn " + variant} {...props}>
      {icon && <Icon name={icon} size={17} />}
      {children}
      {tail && <Icon name="forward" size={16} />}
    </button>
  );
}
export function Badge({ children, tone = "neutral" }) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function State({ name }) {
  const { t } = useDesk();
  const tone = [
    "delivered",
    "live",
    "complete",
    "released",
    "credited",
    "checked",
    "verified",
    "enabled",
    "readyAll",
  ].includes(name)
    ? "green"
    : [
          "soldOut",
          "dispute",
          "late",
          "paused",
          "incomplete",
          "decline",
          "damage",
        ].includes(name)
      ? "red"
      : [
            "open",
            "new",
            "review",
            "waitingSeller",
            "received",
            "needsAttention",
            "lowStock",
            "ready",
          ].includes(name)
        ? "amber"
        : "blue";
  return <Badge tone={tone}>{t(name === "open" ? "returnOpen" : name)}</Badge>;
}
export function Metric({
  name,
  value,
  icon,
  meta,
  tone = "blue",
  onClick,
  active,
  test,
}) {
  const Item = onClick ? "button" : "div";
  return (
    <Item
      data-testid={test}
      className={"metric " + (active ? "chosen" : "")}
      {...(onClick ? { type: "button", onClick } : {})}
    >
      <span className="metric-name">
        {name}
        <span className={"mark " + tone}>
          <Icon name={icon} />
        </span>
      </span>
      <strong>{value}</strong>
      {meta && <span className="metric-note">{meta}</span>}
    </Item>
  );
}
export function NavChoices({ items, selected, change, name, mode = "pills" }) {
  return (
    <div className={mode} role="group" aria-label={name}>
      {items.map(([id, text, count]) => (
        <button
          type="button"
          key={id}
          data-choice={id}
          aria-pressed={selected === id}
          onClick={() => change(id)}
        >
          {text}
          {count != null && <span className="count">{count}</span>}
        </button>
      ))}
    </div>
  );
}
export function Row({ label, children, bold = false }) {
  return (
    <div className={"kv" + (bold ? " emphasis" : "")}>
      <span>{label}</span>
      <div>{children}</div>
    </div>
  );
}
export function Notice({ children, alert = false, kind = "", test }) {
  return (
    <div
      data-testid={test}
      className={"notice " + (alert ? "danger" : kind)}
      role={alert ? "alert" : undefined}
    >
      <Icon name={alert ? "warning" : kind === "good" ? "success" : "perf"} />
      <div>{children}</div>
    </div>
  );
}
export function Query({ value, set, placeholder, children, test }) {
  const { t } = useDesk();
  return (
    <div className="filters">
      <label className="query">
        <Search size={18} aria-hidden />
        <input
          data-testid={test}
          type="search"
          autoComplete="off"
          maxLength={70}
          value={value}
          onChange={(e) => set(e.target.value)}
          aria-label={placeholder || t("search")}
          placeholder={placeholder || t("search")}
        />
      </label>
      {children}
    </div>
  );
}
export function Field({ label, hint, children }) {
  return (
    <label className="field">
      {label}
      <span>{children}</span>
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Picture({ p }) {
  return p?.image ? (
    <span className={"photo img" + p.image} aria-hidden />
  ) : (
    <span className="photo" aria-hidden>
      <Package size={23} />
    </span>
  );
}
export function ProductTitle({ p, caption }) {
  const { title } = useDesk();
  return (
    <span className="product-title">
      <Picture p={p} />
      <span>
        <b>{title(p)}</b>
        <small>{caption ?? <bdi>{p.sku}</bdi>}</small>
      </span>
    </span>
  );
}
export function Blank({ reset, text }) {
  const { t } = useDesk();
  return (
    <div className="blank">
      <Icon name="overview" size={26} />
      <b>{text || t("none")}</b>
      {reset && <Button onClick={reset}>{t("resetFilters")}</Button>}
    </div>
  );
}
export function Modal({ title, children, close, wide = false, footer, test }) {
  const { t } = useDesk(),
    id = useId(),
    ref = useRef();
  useEffect(() => {
    const dialog = ref.current,
      returnTo = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      data-testid={test}
      aria-labelledby={id}
      ref={ref}
      className={wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="dialog-top">
        <h2 id={id}>{title}</h2>
        <button
          className="round"
          type="button"
          data-testid="modal-close"
          aria-label={t("close")}
          onClick={close}
        >
          <X size={21} />
        </button>
      </header>
      <div className="dialog-content stack">{children}</div>
      {footer && <div className="dialog-footer">{footer}</div>}
    </dialog>
  );
}
export function searchItem(p, title, query) {
  const text = query.toLocaleLowerCase().trim();
  return (
    !text ||
    [title(p), p.sku, p.gtin, serial(p.gtin)].some((part) =>
      part?.toLowerCase().includes(text),
    )
  );
}
export function atRisk(s, o) {
  return shopDay(o.cutoff) <= shopDay(s.at);
}
export function formatInput(n) {
  return (n / 100).toFixed(2).replace(".", ",");
}
export function useErrors() {
  const { t } = useDesk();
  const [error, setError] = useState(null);
  const attempt = (fn) => {
    try {
      fn();
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };
  return {
    error: error && (
      <Notice alert test="form-error">
        {t("error")} · {t(error)}
      </Notice>
    ),
    attempt,
    setError,
  };
}
