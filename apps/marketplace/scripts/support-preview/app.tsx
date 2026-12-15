import { useLayoutEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleCheck,
  Globe2,
  Headphones,
  Inbox,
  LockKeyhole,
  MessagesSquare,
  PackageCheck,
  RotateCcw,
  ShieldCheck,
  Store,
  UserRound,
} from "lucide-react";
import { BorvatMark } from "../../src/components/commercial/shop/brand";
import { modes, copy, type Language, type Word } from "./words";
import "../merchant-preview/preview.css";
import "./style.css";

const paths = {
  direct: ["first", "solution", "done"],
  consult: ["first", "refer", "back", "solution", "done"],
  vendor: ["asks", "response", "resolved"],
} as const;
const icons = { buyer: UserRound, admin: Headphones, seller: Store, other: Store };
const routes = { direct: PackageCheck, consult: MessagesSquare, vendor: Store };
type Path = keyof typeof paths;
type Role = keyof typeof icons;
type Example = {
  log: { role: Role; action: string; message: string | null }[];
  views: Record<Role, number[]>[];
};
declare const __BORVAT_VIEWS__: Record<Language, Record<Path, Example>>;
export function Demo() {
  const [market, select] = useState(() => {
    const linked = modes.findIndex(([l, r]) => location.hash === "#" + l + "-" + r);
    return linked >= 0 ? linked : document.documentElement.dir === "rtl" ? 6 : 0;
  });
  const [language, country] = modes[market];
  const t = copy(language);
  const title = t("title");
  const [path, choose] = useState<Path>("consult");
  const [n, setStep] = useState(1);
  const [role, view] = useState<Role>("seller");
  const story = __BORVAT_VIEWS__[language][path];
  const steps = paths[path],
    current = steps[n];
  const note = (current + "Note") as Word;
  const visible = story.views[n][role];
  const last = n === steps.length - 1;
  const RoleIcon = icons[role];
  const backwards = language === "ar";
  const Forward = backwards ? ArrowLeft : ArrowRight,
    Back = backwards ? ArrowRight : ArrowLeft;
  const statusId = "cv-message-count";
  useLayoutEffect(() => {
    document.documentElement.lang = language === "ar" ? "ar" : language + "-" + country;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.title = "BORVAT · " + title;
  }, [country, language, title]);
  function change(key: Path) {
    choose(key);
    setStep(0);
    view(key === "vendor" ? "seller" : "buyer");
  }
  return (
    <>
      <header className="pv-top">
        <div className="pv-wrap">
          <div className="pv-brand">
            <span role="img" aria-label="BORVAT">
              <BorvatMark />
            </span>
            <span>{t("preview")}</span>
          </div>
          <label className="pv-control pv-shop">
            <Globe2 size={17} aria-hidden />
            <select
              data-testid="market"
              value={market}
              aria-label={t("language")}
              onChange={(e) => select(Number(e.target.value))}
            >
              {modes.map(([code, , name], i) => (
                <option key={i} lang={code} value={i}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>
      <main className="pv-wrap cv-main" data-testid="conversation-preview">
        <div className="cv-title">
          <div>
            <h1>{t("title")}</h1>
            <p>{t("intro")}</p>
          </div>
          <div className="cv-options" role="group" aria-label={t("scenario")}>
            {(Object.keys(paths) as Path[]).map((key) => {
              const Icon = routes[key];
              return (
                <button
                  type="button"
                  key={key}
                  aria-pressed={path === key}
                  onClick={() => change(key)}
                  data-testid={"path-" + key}
                >
                  <Icon size={18} aria-hidden />
                  {t(key)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="cv-grid">
          <section className="cv-stage" aria-label={t(path)} data-step={n + 1}>
            <div className="cv-progress">
              <span className="cv-code">
                <span className="cv-light" />
                {t("step")}{" "}
                <bdi>
                  {n + 1} / {steps.length}
                </bdi>
              </span>
              <span className="cv-dots" aria-hidden>
                {steps.map((s, i) => (
                  <i key={s} className={i <= n ? "cv-on" : ""} />
                ))}
              </span>
            </div>
            <div className="cv-story" role="status" aria-atomic="true">
              <h2>{t(current)}</h2>
              <p>{t(note)}</p>
            </div>
            <ol className="cv-milestones">
              {steps.map((s, i) => (
                <li key={s}>
                  <button
                    type="button"
                    data-testid={"jump-" + i}
                    onClick={() => setStep(i)}
                    aria-current={i === n ? "step" : undefined}
                  >
                    <span>{i < n ? <Check size={15} aria-hidden /> : i + 1}</span> {t(s)}
                    {i === n && <ChevronRight size={17} aria-hidden />}
                  </button>
                </li>
              ))}
            </ol>
            <div className="cv-actions">
              <button
                type="button"
                aria-label={t("previous")}
                onClick={() => setStep(n - 1)}
                data-testid="before"
                disabled={n === 0}
              >
                <Back aria-hidden size={20} />
              </button>
              <button type="button" onClick={() => setStep(last ? 0 : n + 1)} data-testid="after">
                {last ? t("reset") : t("next")}{" "}
                {last ? <RotateCcw aria-hidden size={18} /> : <Forward size={18} aria-hidden />}
              </button>
            </div>
          </section>
          <section className="cv-panel" aria-label={t("choose")}>
            <div className="cv-toolbar">
              <h2>{t("choose")}</h2>
              <div className="cv-roles" role="group" aria-label={t("choose")}>
                {(Object.keys(icons) as Role[]).map((r) => {
                  const Icon = icons[r];
                  return (
                    <button
                      type="button"
                      onClick={() => view(r)}
                      aria-pressed={role === r}
                      key={r}
                      data-testid={"role-" + r}
                    >
                      <Icon aria-hidden size={17} />
                      {t(r)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="cv-view" data-testid="role-view" data-role={role}>
              <div className="cv-details">
                <div className="cv-avatar">
                  <RoleIcon size={20} aria-hidden />
                </div>
                <div>
                  <h3>{t(role)}</h3>
                  <span id={statusId} role="status" aria-atomic="true">
                    {t("visible")} · <b data-testid="visible-count">{visible.length}</b>
                  </span>
                </div>
                {last && visible.length > 0 && (
                  <b className="cv-done">
                    <CircleCheck size={15} aria-hidden />
                    {t("closed")}
                  </b>
                )}
              </div>
              {visible.length ? (
                <ol className="cv-exchange" aria-describedby={statusId}>
                  {visible.map((idx) => {
                    const item = story.log[idx];
                    const to: Role =
                      item.role === "admin"
                        ? path === "vendor" || item.action === "consult"
                          ? "seller"
                          : "buyer"
                        : "admin";
                    return (
                      <li
                        key={idx}
                        className={item.role === role ? "cv-mine" : "cv-theirs"}
                        data-testid="exchange"
                        data-event={idx}
                      >
                        <span>
                          {t(item.role)}{" "}
                          {item.message && (
                            <>
                              <Forward size={14} aria-hidden />
                              {t(to)}
                            </>
                          )}
                        </span>
                        <p>
                          {language === "fr"
                            ? (item.message?.replace(/ ([?!])/gu, "\u202f$1") ?? t("closed"))
                            : (item.message ?? t("closed"))}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <div className="cv-empty" data-testid="nothing-shared">
                  <Inbox size={29} aria-hidden />
                  <strong>{t("empty")}</strong>
                  <p>{t(path === "vendor" ? "emptyBuyer" : "emptyShop")}</p>
                </div>
              )}
            </div>
            <div className="cv-shield">
              <ShieldCheck size={24} aria-hidden />
              <p data-testid="data-visibility">{t(path === "vendor" ? "shopShield" : "shield")}</p>
            </div>
          </section>
        </div>
        <footer>
          <LockKeyhole size={15} aria-hidden />
          {t("local")}
        </footer>
      </main>
    </>
  );
}
