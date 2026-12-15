import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  LifeBuoy,
  LockKeyhole,
  Plus,
  RefreshCw,
  Send,
} from "lucide-react";
import { LANGUAGES, type MarketLanguage } from "../../../../../../../packages/markets/index.mjs";
import { caseMessage } from "../../../../../../../packages/markets/support.mjs";
import { gtinKey } from "../../../../../../../packages/markets/gtin.mjs";
import { commerceApi, CommerceApiError } from "../../../../lib/commercial/server-adapter";
import { useShopCopy, languageNames } from "../../shop/i18n";
import { useMerchant, type MerchantWord } from "./format";

const subject = {
  account: "helpAccount",
  catalog: "helpCatalog",
  stock: "helpStock",
  shipping: "helpShipping",
  returns: "helpReturns",
  settlement: "helpSettlement",
  other: "helpOther",
} as const;
const stateWords = {
  waitingPlatform: "helpWaitPlatform",
  waitingSeller: "helpWaitSeller",
  closed: "helpResolved",
} as const;
type Topic = keyof typeof subject;
type Status = keyof typeof stateWords;
type Role = "seller" | "admin";
type Message = {
  role: Role;
  action: "open" | "reply" | "close";
  language: MarketLanguage | null;
  message: string | null;
  at: number;
};
type Row = {
  thread: string;
  shopName: string;
  seller: string;
  topic: Topic;
  version: number;
  updatedAt: number;
  state: Status;
};
type Thread = Row & { accountOnly: boolean; events: Message[]; gtin?: string };
type Counts = { pending: number; total: number };
type Inbox = Counts & { page: number; pages: number; accountOnly: boolean; rows: Row[] };
type Screen = "none" | "list" | "new" | "detail";
type LoadTarget = { screen: "none" | "list"; page?: number } | { screen: "detail"; thread: string };
type Draft = { message: string; language: MarketLanguage };
type Command =
  | ({ action: "open"; ref: string; topic: Topic; version: 0; gtin?: string } & Draft)
  | ({ action: "reply"; thread: string; version: number } & Draft)
  | { action: "close"; thread: string; version: number };
const endpoint = "merchant-support";
const quiet =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-blue-900 hover:bg-blue-50 disabled:opacity-60";
const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-800 px-4 py-2 text-sm font-bold text-white hover:bg-blue-900 disabled:bg-slate-500";
const control =
  "mt-1 block w-full min-w-0 rounded-lg border border-slate-400 bg-white p-2 text-base font-normal text-slate-950";

export function MerchantSupport({ role }: { role: Role }) {
  const { t, time, language } = useMerchant();
  const copy = useShopCopy();
  const id = useId();
  const merchant = role === "seller";
  const [screen, setScreen] = useState<Screen>("none");
  const [counts, setCounts] = useState<Counts | null>(null);
  const [list, setList] = useState<Inbox | null>(null);
  const [detail, setDetail] = useState<Thread | null>(null);
  const [topic, chooseTopic] = useState<Topic>("account");
  const [code, scan] = useState("");
  const allowCode = screen === "new" && (topic === "catalog" || topic === "stock");
  const [body, edit] = useState("");
  const [lang, chooseLanguage] = useState<MarketLanguage>(language);
  const [busy, working] = useState(false);
  const [error, warn] = useState<MerchantWord | null>(null);
  const [retry, setRetry] = useState<Command | null>(null);
  const [feedback, announce] = useState<MerchantWord | null>(null);
  const [leaving, leave] = useState<LoadTarget | null>(null);
  const sequence = useRef(0);
  const submitting = useRef(false);
  const nonce = useRef("");
  const expand = screen !== "none";
  const restricted = !!(detail?.accountOnly ?? list?.accountOnly);
  const writable = !restricted || detail?.topic === "account";
  const mine = (row: Row) =>
    merchant ? row.state === "waitingSeller" : row.state === "waitingPlatform";
  const reply = !!detail && writable && mine(detail) && detail.version < 40;
  const composing = screen === "new" || reply;
  const guarded = busy || !!retry || !!leaving;
  const page = list?.page ?? 1;
  const heading = useRef<HTMLHeadingElement>(null);
  const history = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const scroll = history.current;
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }, [detail?.thread, detail?.version]);
  const focusHeading = () =>
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  const refreshCount = useCallback(async () => {
    if (submitting.current) return;
    const epoch = sequence.current;
    try {
      const next = await commerceApi<Counts>(endpoint + "?summary=1");
      if (sequence.current === epoch) setCounts(next);
    } catch {
      if (sequence.current === epoch) setCounts(null);
    }
  }, []);
  const invalidate = useCallback(() => {
    ++sequence.current;
  }, []);
  useEffect(() => {
    void refreshCount();
    return invalidate;
  }, [refreshCount, invalidate]);

  // Only a scoped count leaves a closed inbox. Names and text stay out of app
  // caches, URLs, browser storage and the workspace-wide operational reports.
  const load = async (target: LoadTarget) => {
    const ticket = ++sequence.current;
    leave(null);
    working(true);
    warn(null);
    announce(null);
    try {
      if (target.screen === "list") {
        const next = await commerceApi<Inbox>(endpoint + "?page=" + (target.page ?? 1));
        if (ticket !== sequence.current) return;
        setList(next);
        setCounts({ total: next.total, pending: next.pending });
        setDetail(null);
      } else if (target.screen === "detail") {
        const next = await commerceApi<Thread>(endpoint + "?thread=" + target.thread);
        if (ticket !== sequence.current) return;
        setDetail(next);
        const last = next.events.at(-1);
        chooseLanguage(!merchant ? (last?.language ?? language) : language);
        void refreshCount();
      } else {
        setDetail(null);
        setList(null);
        void refreshCount();
      }
      setRetry(null);
      edit("");
      setScreen(target.screen);
      if (target.screen !== "none") focusHeading();
    } catch {
      if (ticket === sequence.current) warn("helpFailure");
    } finally {
      if (ticket === sequence.current) working(false);
    }
  };
  const go = (target: LoadTarget) => {
    if (guarded) return;
    if (body.trim() || (allowCode && code)) {
      leave(target);
      return;
    }
    void load(target);
  };
  const openNew = () => {
    ++sequence.current;
    chooseTopic(list?.accountOnly ? "account" : "catalog");
    scan("");
    chooseLanguage(language);
    edit("");
    setRetry(null);
    nonce.current = crypto.randomUUID();
    setScreen("new");
    warn(null);
    announce(null);
    focusHeading();
  };
  const send = async (input: Command) => {
    if (submitting.current) return;
    if (input.action !== "close" && !caseMessage(input.message)) {
      warn("helpGuard");
      return;
    }
    submitting.current = true;
    const ticket = ++sequence.current;
    working(true);
    warn(null);
    announce(null);
    try {
      const next = await commerceApi<Thread>(endpoint, input);
      if (ticket !== sequence.current) return;
      setDetail(next);
      setScreen("detail");
      setRetry(null);
      edit("");
      announce(input.action === "close" ? "helpResolved" : "helpSent");
    } catch (cause) {
      if (ticket !== sequence.current) return;
      const code = cause instanceof CommerceApiError ? cause.code : "NO_RESPONSE";
      const uncertain = code === "NO_RESPONSE" || code === "SERVICE_UNAVAILABLE";
      setRetry(uncertain ? input : null);
      warn(
        uncertain
          ? "helpLost"
          : code === "INVALID_MERCHANT_MESSAGE"
            ? "helpGuard"
            : code === "MERCHANT_THREAD_CHANGED"
              ? "helpStale"
              : "helpFailure",
      );
    } finally {
      submitting.current = false;
      if (ticket === sequence.current) {
        working(false);
        void refreshCount();
      }
    }
  };
  // Keep the same thread nonce and revision across a dropped HTTP response.
  // A different message needs a fresh action by the operator.
  const post = () => {
    if (guarded || !composing) return;
    if (allowCode && code && !gtinKey(code)) {
      warn("helpCheckCode");
      return;
    }
    const draft = { message: body, language: lang };
    if (detail)
      void send({ ...draft, thread: detail.thread, version: detail.version, action: "reply" });
    else
      void send({
        ...draft,
        ref: nonce.current,
        topic,
        version: 0,
        action: "open",
        ...(allowCode && code && { gtin: code }),
      });
  };
  const currentId = detail?.thread,
    version = detail?.version;
  useEffect(() => {
    const fresh = async () => {
      if (document.visibilityState !== "visible" || busy || retry || leaving || submitting.current)
        return;
      // Never replace a draft, clear an error, or submit a form on refresh.
      const epoch = sequence.current;
      void refreshCount();
      try {
        if (screen === "list") {
          const next = await commerceApi<Inbox>(endpoint + "?page=" + page);
          if (sequence.current === epoch) setList(next);
        } else if (screen === "detail" && currentId) {
          const next = await commerceApi<Thread>(endpoint + "?thread=" + currentId);
          if (
            sequence.current === epoch &&
            (version !== next.version || restricted !== next.accountOnly)
          ) {
            if (body.trim()) warn("helpStale");
            else {
              setDetail(next);
              announce(null);
              if (!merchant) chooseLanguage(next.events.at(-1)?.language ?? language);
            }
          }
        }
      } catch {
        if (sequence.current === epoch && screen !== "none") warn("helpFailure");
      }
    };
    const update = () => void fresh();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    const timer = window.setInterval(update, expand ? 30000 : 60000);
    return () => {
      if (timer !== null) window.clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [
    body,
    busy,
    currentId,
    expand,
    language,
    leaving,
    merchant,
    page,
    refreshCount,
    restricted,
    retry,
    screen,
    version,
  ]);

  const title = t(merchant ? "helpSeller" : "helpAdmin");
  const inbox: LoadTarget = { screen: "list", page };
  const active: LoadTarget = detail ? { screen: "detail", thread: detail.thread } : inbox;
  return (
    <section
      className="min-w-0 overflow-hidden rounded-xl border border-blue-200 bg-white text-sm text-slate-900 [overflow-wrap:anywhere]"
      aria-label={title}
      aria-busy={busy}
      data-testid="shop-help"
    >
      <button
        type="button"
        className="flex min-h-12 w-full items-center gap-3 bg-blue-50 px-4 py-3 text-start font-bold text-blue-950 hover:bg-blue-100"
        aria-expanded={expand}
        aria-controls={id}
        disabled={guarded}
        data-testid="shop-help-toggle"
        onClick={() => go(expand ? { screen: "none" } : inbox)}
      >
        <LifeBuoy aria-hidden size={21} className="shrink-0 text-blue-800" />
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
          {title}
          {counts && (
            <span
              data-testid="shop-help-pending"
              data-count={counts.pending}
              aria-live="polite"
              className={
                "rounded-full px-3 py-1 text-xs " +
                (counts.pending ? "bg-blue-800 text-white" : "bg-white text-slate-700")
              }
            >
              {t("helpPending")} · {counts.pending}
            </span>
          )}
        </span>
        <ChevronDown aria-hidden size={18} className={"shrink-0 " + (expand ? "rotate-180" : "")} />
      </button>
      <div id={id} hidden={!expand} className="mx-auto max-w-3xl space-y-4 p-3 sm:p-5">
        {expand && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {screen !== "list" && (
                <button
                  className={quiet}
                  type="button"
                  onClick={() => go(inbox)}
                  disabled={guarded}
                  data-testid="shop-help-back"
                >
                  <ArrowLeft size={17} aria-hidden className="rtl:rotate-180" />
                  {t("helpHistory")}
                </button>
              )}
              <h2 tabIndex={-1} ref={heading} className="text-base font-bold text-blue-950">
                {detail
                  ? t(subject[detail.topic])
                  : t(screen === "new" ? "helpNew" : "helpHistory")}
              </h2>
              {screen !== "new" && (
                <button
                  className={quiet}
                  type="button"
                  data-testid="shop-help-refresh"
                  disabled={guarded}
                  onClick={() => go(active)}
                >
                  <RefreshCw size={16} aria-hidden />
                  {copy("Vernieuwen")}
                </button>
              )}
            </div>
            <p className="flex items-start gap-2 text-slate-600">
              <LockKeyhole className="mt-0.5 shrink-0" size={16} aria-hidden />
              {t("helpPrivate")}
            </p>
            {restricted && (
              <p className="rounded-lg bg-amber-50 p-3 text-amber-950">{t("helpRestricted")}</p>
            )}
            {screen === "list" && list && (
              <>
                {merchant && (
                  <button
                    type="button"
                    className={primary}
                    onClick={openNew}
                    data-testid="shop-help-new"
                    disabled={guarded}
                  >
                    <Plus size={18} aria-hidden />
                    {t("helpNew")}
                  </button>
                )}
                {!list.total ? (
                  <p
                    className="rounded-lg border border-dashed p-6 text-center text-slate-600"
                    data-testid="shop-help-empty"
                  >
                    {t("helpNone")}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {list.rows.map((row) => (
                      <li key={row.thread}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-3 py-4 text-start hover:bg-blue-50"
                          onClick={() => go({ screen: "detail", thread: row.thread })}
                          disabled={guarded}
                          data-testid="shop-help-row"
                        >
                          <span className="min-w-0 flex-1">
                            <strong className="block text-blue-950">{t(subject[row.topic])}</strong>
                            <span className="text-xs text-slate-600">
                              {!merchant && (
                                <>
                                  <bdi>{copy(row.shopName)}</bdi> ·{" "}
                                </>
                              )}
                              {time(row.updatedAt)}
                            </span>
                            <span
                              className={
                                "mt-1 block text-xs font-semibold " +
                                (mine(row) ? "text-blue-800" : "text-slate-600")
                              }
                            >
                              {t(
                                mine(row) && (!restricted || row.topic === "account")
                                  ? "helpPending"
                                  : stateWords[row.state],
                              )}
                            </span>
                          </span>
                          <ChevronRight className="rtl:rotate-180" size={19} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {list.pages > 1 && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      className={quiet}
                      disabled={guarded || page <= 1}
                      onClick={() => go({ screen: "list", page: page - 1 })}
                    >
                      {t("helpPrev")}
                    </button>
                    <bdi>
                      {page} / {list.pages}
                    </bdi>
                    <button
                      type="button"
                      className={quiet}
                      disabled={guarded || page >= list.pages}
                      onClick={() => go({ screen: "list", page: page + 1 })}
                    >
                      {t("helpNext")}
                    </button>
                  </div>
                )}
              </>
            )}
            {detail && (
              <div className="space-y-3" data-testid="shop-help-thread" data-state={detail.state}>
                <p className="flex flex-wrap justify-between gap-2 font-semibold text-slate-700">
                  <bdi>{copy(detail.shopName)}</bdi>
                  <span>{t(stateWords[detail.state])}</span>
                </p>
                {detail.gtin && (
                  <p className="rounded-lg bg-blue-50 p-3 text-blue-950">
                    {t("helpContext")} ·{" "}
                    <bdi dir="ltr" data-testid="shop-help-gtin" className="font-bold tabular-nums">
                      {detail.gtin}
                    </bdi>
                  </p>
                )}
                <ol
                  className="max-h-80 space-y-3 overflow-y-auto pe-1"
                  tabIndex={0}
                  aria-label={t(subject[detail.topic])}
                  ref={history}
                >
                  {detail.events.map((event, i) => (
                    <li
                      data-testid="shop-help-event"
                      className={
                        (event.role === role ? "ms-4 bg-blue-50" : "me-4 bg-slate-100") +
                        " space-y-1 rounded-xl p-3"
                      }
                      key={i}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs text-slate-600">
                        <strong>
                          <bdi>{event.role === "admin" ? "BORVAT" : copy(detail.shopName)}</bdi>
                        </strong>
                        <time dateTime={new Date(event.at).toISOString()}>{time(event.at)}</time>
                      </div>
                      <p lang={event.language ?? undefined} dir="auto">
                        {event.message ?? t("helpResolved")}
                      </p>
                    </li>
                  ))}
                </ol>
                {merchant && detail.version === 40 && <p>{t("helpLimit")}</p>}
              </div>
            )}
            {feedback && (
              <p
                role="status"
                data-testid="shop-help-sent"
                className="flex items-center gap-2 text-sm font-bold text-emerald-800"
              >
                <CircleCheck size={17} aria-hidden />
                {t(feedback)}
              </p>
            )}
            {composing && (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  post();
                }}
              >
                {!detail && (
                  <label className="block font-bold">
                    {t("helpTopic")}
                    <select
                      data-testid="shop-help-topic"
                      className={control}
                      disabled={guarded || restricted}
                      value={topic}
                      onChange={(e) => {
                        chooseTopic(e.target.value as Topic);
                        scan("");
                        if (error === "helpCheckCode") warn(null);
                      }}
                    >
                      {(Object.keys(subject) as Topic[]).map((k) => (
                        <option key={k} value={k}>
                          {t(subject[k])}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {allowCode && (
                  <label className="block font-bold">
                    {t("helpCode")}
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      data-testid="shop-help-code"
                      className={control}
                      disabled={guarded}
                      autoComplete="off"
                      value={code}
                      aria-invalid={error === "helpCheckCode"}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.preventDefault();
                      }}
                      onChange={(e) => {
                        scan(e.target.value.trim());
                        if (error === "helpCheckCode") warn(null);
                      }}
                    />
                  </label>
                )}
                <label className="block font-bold">
                  {copy("Taal van het bericht")}
                  <select
                    data-testid="shop-help-language"
                    className={control}
                    value={lang}
                    disabled={guarded}
                    onChange={(e) => chooseLanguage(e.target.value as MarketLanguage)}
                  >
                    {LANGUAGES.map((code) => (
                      <option key={code} value={code} lang={code}>
                        {languageNames[code]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block font-bold">
                  {merchant ? (
                    t("helpToBORVAT")
                  ) : (
                    <>
                      {t("helpToSeller")} <bdi>{copy(detail!.shopName)}</bdi>
                    </>
                  )}
                  <textarea
                    data-testid="shop-help-message"
                    dir="auto"
                    lang={lang}
                    className={control}
                    value={body}
                    aria-describedby={id + "-hint"}
                    minLength={10}
                    maxLength={750}
                    required
                    rows={3}
                    disabled={guarded}
                    autoComplete="off"
                    onChange={(e) => {
                      edit(e.target.value);
                      if (error === "helpGuard") warn(null);
                    }}
                  />
                </label>
                <p className="text-xs text-slate-600" id={id + "-hint"}>
                  {t("helpGuard")}
                </p>
                <button
                  type="submit"
                  className={primary}
                  data-testid="shop-help-send"
                  disabled={guarded || body.trim().length < 10 || error === "helpStale"}
                >
                  <Send size={17} aria-hidden />
                  {t("helpSend")}
                </button>
              </form>
            )}
            {writable && merchant && detail && detail.state !== "closed" && (
              <button
                type="button"
                data-testid="shop-help-close"
                className={quiet}
                disabled={guarded || !!body.trim() || error === "helpStale"}
                onClick={() =>
                  void send({ thread: detail.thread, version: detail.version, action: "close" })
                }
              >
                <CircleCheck size={17} aria-hidden />
                {t("helpClose")}
              </button>
            )}
            {leaving && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-amber-950"
              >
                <strong>{t("helpDiscard")}</strong>
                <button type="button" className={quiet} onClick={() => leave(null)}>
                  {t("helpStay")}
                </button>
                <button
                  type="button"
                  className={quiet}
                  data-testid="shop-help-discard"
                  onClick={() => void load(leaving)}
                >
                  {t("helpDiscardYes")}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      {error && (
        <div
          role="alert"
          data-testid="shop-help-error"
          className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 p-4 text-sm font-bold text-red-800"
        >
          {t(error)}
          {retry && (
            <button
              type="button"
              className={quiet}
              data-testid="shop-help-retry"
              disabled={busy}
              onClick={() => void send(retry)}
            >
              {t("helpContinue")}
            </button>
          )}
          {error === "helpStale" && (
            <button type="button" className={quiet} disabled={guarded} onClick={() => go(active)}>
              {copy("Vernieuwen")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
