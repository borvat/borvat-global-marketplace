import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  MessagesSquare,
  Package,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type {
  CaseInput,
  Conversation,
  Participant,
} from "../../../../../../packages/markets/support.mjs";
import type { BuyerCountry } from "../../../../../../packages/markets/index.mjs";
import type { DemoOffer } from "../../../lib/commercial/demo-adapter";
import { commerceApi, CommerceApiError } from "../../../lib/commercial/server-adapter";
import { useShopCopy, useShopDate, useShopLanguage, useShopText } from "./i18n";
import { useShop } from "./shop-context";
import { LocalLink } from "./local-link";
import { CaseForm, CaseMessages, CasePrivacy, CaseStatus } from "./support";

type Listing = Pick<DemoOffer, "id" | "productId" | "sellerId" | "skuId" | "packQuantity">;
type Offer = Listing & { title: string; sellerName: string; variant: string | null };
type Entry = Pick<Conversation, "state" | "dueAt" | "sellerUnavailable"> & {
  thread: string;
  offer: Offer | null;
  country: BuyerCountry;
  pending: boolean;
  version: number;
  updatedAt: string;
};
type Question = Entry & Conversation & { kind: "question"; overdue: boolean };
type Counts = { total: number; pending: number };
type Page = Counts & { rows: Entry[]; page: number; pages: number };
type Command = Omit<CaseInput, "topic"> &
  ({ thread: string } | { ref: string; country: BuyerCountry; offer?: Listing });
const endpoint = "questions";
const quiet =
  "inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-blue-900 hover:bg-blue-50 disabled:opacity-60";
const primary =
  "inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-800 px-4 py-2 text-sm font-bold text-white hover:bg-blue-900 disabled:bg-slate-500";
const lost = "Geen bevestiging ontvangen. Probeer hetzelfde bericht opnieuw.";
const failed = "De vragen konden niet worden geladen. Probeer het opnieuw.";
const changed = "Dit gesprek is gewijzigd. Lees het laatste bericht voordat je antwoordt.";
const thanks = "Bedankt, mijn vraag is beantwoord.";
const general = "Algemene vraag";
function listing({ id, productId, sellerId, skuId, packQuantity }: Listing): Listing {
  return { id, productId, sellerId, skuId, packQuantity };
}
function Subject({ offer, country }: { offer: Offer | null; country: BuyerCountry }) {
  const copy = useShopCopy(),
    t = useShopText();
  return (
    <span className="block min-w-0 text-start [overflow-wrap:anywhere]">
      <strong className="block">{offer ? copy(offer.title) : copy(general)}</strong>
      <span className="block text-xs font-medium leading-relaxed text-slate-700">
        <bdi>{country}</bdi>
        {offer && (
          <>
            {" "}
            · <bdi>{copy(offer.sellerName)}</bdi>
            {offer.variant && offer.variant !== "Voorbeeldvariant" && <> · {copy(offer.variant)}</>}
            {" · "}
            {t.perPack(offer.packQuantity)}
          </>
        )}
      </span>
    </span>
  );
}

// One reference per unsent question, kept only in the current page. Losing
// a receipt locks the original input until the identical command is retried.
function QuestionEditor({
  role,
  offer,
  thread,
  done,
  guard,
}: {
  role: Participant;
  offer: Offer | null;
  thread?: Question;
  done: (q: Question) => void;
  guard?: (state: "clean" | "dirty" | "locked") => void;
}) {
  const { route, answers } = useShop();
  const copy = useShopCopy(),
    language = useShopLanguage();
  const nonce = useRef("");
  const submitting = useRef(false);
  const [busy, working] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [retry, remember] = useState<Command | null>(null);
  const [error, warn] = useState("");
  const mark = (value: boolean) => {
    setDirty(value);
    guard?.(value ? "dirty" : "clean");
    warn("");
  };
  const send = async (command: Command) => {
    if (submitting.current) return;
    submitting.current = true;
    working(true);
    guard?.("locked");
    warn("");
    let uncertain = false,
      completed = false;
    try {
      const updated = await commerceApi<Question>(endpoint, command);
      completed = true;
      remember(null);
      done(updated);
      if (role === "buyer") void answers.refresh();
    } catch (e) {
      const code = e instanceof CommerceApiError ? e.code : "NO_RESPONSE";
      uncertain = ["SERVICE_UNAVAILABLE", "NO_RESPONSE"].includes(code);
      remember(uncertain ? command : null);
      warn(
        uncertain
          ? lost
          : code === "QUESTION_OFFER_CHANGED"
            ? "Dit aanbod is veranderd. Controleer het artikel en de verkoper opnieuw."
            : ["STALE_CASE", "CASE_ACTION_UNAVAILABLE"].includes(code)
              ? changed
              : ["INVALID_CASE", "WRITE_NEW_MESSAGE"].includes(code) && e instanceof Error
                ? e.message
                : failed,
      );
    } finally {
      submitting.current = false;
      working(false);
      if (!uncertain && !completed) guard?.(dirty ? "dirty" : "clean");
    }
  };
  const submit = (_: string, { version, action, message, language }: CaseInput) => {
    const event = { version, action, message, language };
    if (thread) return send({ ...event, thread: thread.thread });
    if (!nonce.current) nonce.current = crypto.randomUUID();
    return send({
      ...event,
      ref: nonce.current,
      country: route.country,
      ...(offer && { offer: listing(offer) }),
    });
  };
  if (thread?.state === "closed") return null;
  const closeText = thread?.state === "waitingBuyer" ? thanks : "Vraag sluiten zonder antwoord";
  return (
    <div className="mt-3 space-y-3">
      {role !== "buyer" && offer && (
        <p className="text-sm leading-relaxed text-slate-700">
          <CasePrivacy role={role} />
        </p>
      )}
      {role === "buyer" && !thread && (
        <p className="text-sm leading-relaxed text-slate-700">
          {offer && (
            <>
              {copy(
                "BORVAT kan de verkoper apart raadplegen. Je bericht en contactgegevens blijven privé.",
              )}{" "}
            </>
          )}
          {copy("Dit is geen bestelling. Lees het antwoord in dit browserprofiel.")}
        </p>
      )}
      <fieldset disabled={busy || !!retry} aria-busy={busy} className="min-w-0">
        {thread && role === "buyer" && (
          <button
            className={quiet}
            type="button"
            disabled={dirty}
            data-testid="question-close"
            onClick={() =>
              void submit("", {
                version: thread.version,
                language,
                message: copy(closeText),
                action: "close",
              })
            }
          >
            <CircleCheck size={17} aria-hidden />
            {copy(closeText)}
          </button>
        )}
        <CaseForm
          question
          thread={thread}
          role={role}
          lines={[
            {
              offerId: offer?.id ?? "",
              title: offer?.title ?? general,
              sellerName: offer?.sellerName ?? "BORVAT",
            },
          ]}
          onDirty={mark}
          submit={submit}
        />
      </fieldset>
      {error && (
        <p
          className="rounded-lg bg-amber-50 p-3 font-semibold text-amber-950"
          data-testid="question-error"
          role="alert"
        >
          {copy(error)}
        </p>
      )}
      {retry && (
        <button
          type="button"
          disabled={busy}
          className={primary}
          onClick={() => void send(retry)}
          data-testid="question-retry"
        >
          <RefreshCw size={17} aria-hidden />
          {copy("Hetzelfde bericht opnieuw versturen")}
        </button>
      )}
    </div>
  );
}

export function ProductQuestion({ offer, title }: { offer: DemoOffer; title: string }) {
  const { link, route, snapshot } = useShop();
  const copy = useShopCopy();
  const [received, setReceived] = useState(false);
  if (!snapshot.restored || snapshot.operator) return null;
  return (
    <details
      className="mt-3 min-w-0 rounded-xl border border-blue-200 bg-white p-3 text-start text-sm text-slate-950 [overflow-wrap:anywhere]"
      data-testid="product-question"
    >
      <summary className="min-h-8 cursor-pointer font-bold leading-7 text-blue-900">
        <MessagesSquare aria-hidden size={17} className="me-2 inline-block" />
        {copy("Vraag BORVAT over dit artikel")}
      </summary>
      <div className="mt-2 rounded-lg bg-blue-50 p-3">
        <Subject offer={{ ...offer, title }} country={route.country} />
      </div>
      {received ? (
        <div data-testid="question-received" role="status" className="mt-3 space-y-3">
          <p className="font-bold text-emerald-900">
            <CircleCheck aria-hidden className="me-1 inline-block" size={18} />
            {copy("BORVAT heeft je vraag ontvangen.")}
          </p>
          <LocalLink
            className={quiet}
            href={link("/requests", { view: "questions" })}
            data-testid="question-inbox-link"
          >
            {copy("Bekijk mijn vragen")}
          </LocalLink>
        </div>
      ) : (
        <QuestionEditor role="buyer" offer={{ ...offer, title }} done={() => setReceived(true)} />
      )}
    </details>
  );
}

type Target =
  | { screen: "off" | "new" }
  | { screen: "list"; page: number }
  | { screen: "thread"; thread: string };
export function QuestionInbox({ role }: { role: Participant }) {
  const copy = useShopCopy(),
    date = useShopDate();
  const { route, answers } = useShop();
  const buyer = role === "buyer";
  const auto = buyer && route.questions;
  const [view, setView] = useState<Target>(auto ? { screen: "list", page: 1 } : { screen: "off" });
  const [counts, setCounts] = useState<Counts | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [thread, select] = useState<Question | null>(null);
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const [saved, announce] = useState(false);
  const [draft, guard] = useState<"clean" | "dirty" | "locked">("clean");
  const [leaving, leave] = useState<Target | null>(null);
  const epoch = useRef(0);
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const history = useRef<HTMLDivElement>(null);
  const expanded = view.screen !== "off";
  const pending = buyer && !expanded && answers.counts ? answers.counts.questions : counts?.pending;
  const locked = busy || draft === "locked" || !!leaving;
  const back: Target = { screen: "list", page: page?.page ?? 1 };
  const title = buyer ? "Mijn vragen aan BORVAT" : "Vragen vóór aankoop";
  const focus = () => requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  const countsOnly = useCallback(async () => {
    const ticket = epoch.current;
    try {
      const data = await commerceApi<Counts>(endpoint + "?summary=1");
      if (epoch.current === ticket) setCounts(data);
    } catch {
      if (epoch.current === ticket) setCounts(null);
    }
  }, []);
  const show = useCallback(
    async (target: Target, move = true) => {
      const ticket = ++epoch.current;
      working(true);
      warn("");
      leave(null);
      announce(false);
      try {
        if (target.screen === "list") {
          const data = await commerceApi<Page>(endpoint + "?page=" + target.page);
          if (epoch.current !== ticket) return;
          setCounts({ total: data.total, pending: data.pending });
          setPage(data);
          select(null);
        } else if (target.screen === "thread") {
          const data = await commerceApi<Question>(endpoint + "?thread=" + target.thread);
          if (epoch.current !== ticket) return;
          select(data);
          void countsOnly();
        } else {
          select(null);
          if (target.screen === "off") {
            setPage(null);
            void countsOnly();
          }
        }
        guard("clean");
        setView(target);
        if (move && target.screen !== "off") focus();
      } catch (e) {
        if (epoch.current !== ticket) return;
        if (
          e instanceof CommerceApiError &&
          ["NOT_FOUND", "FORBIDDEN", "AUTH_REQUIRED"].includes(e.code)
        ) {
          select(null);
          setPage(null);
          setView({ screen: "off" });
          setCounts(null);
          guard("clean");
        }
        warn(failed);
      } finally {
        if (epoch.current === ticket) working(false);
      }
    },
    [countsOnly],
  );
  const invalidate = useCallback(() => {
    ++epoch.current;
  }, []);
  useEffect(() => {
    if (auto) void show({ screen: "list", page: 1 }, false);
    else void countsOnly();
    return invalidate;
  }, [auto, countsOnly, invalidate, show]);
  useEffect(() => {
    const list = history.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [thread?.version, thread?.thread]);
  useEffect(() => {
    let current = true,
      fetching = false;
    const update = async () => {
      if (document.visibilityState !== "visible" || locked || fetching) return;
      const ticket = epoch.current;
      fetching = true;
      try {
        if (view.screen === "list") {
          const data = await commerceApi<Page>(endpoint + "?page=" + view.page);
          if (!current || ticket !== epoch.current) return;
          setCounts({ total: data.total, pending: data.pending });
          setPage(data);
        } else {
          void countsOnly();
          if (view.screen === "thread") {
            const next = await commerceApi<Question>(endpoint + "?thread=" + view.thread);
            if (!current || ticket !== epoch.current) return;
            if (
              !thread ||
              next.version !== thread.version ||
              next.overdue !== thread.overdue ||
              next.sellerUnavailable !== thread.sellerUnavailable ||
              next.pending !== thread.pending
            ) {
              if (draft === "dirty") warn(changed);
              else {
                select(next);
                announce(false);
              }
            }
          }
        }
      } catch (e) {
        if (!current || ticket !== epoch.current) return;
        if (
          e instanceof CommerceApiError &&
          ["NOT_FOUND", "FORBIDDEN", "AUTH_REQUIRED"].includes(e.code)
        ) {
          void show({ screen: "off" });
        } else warn(failed);
      } finally {
        fetching = false;
      }
    };
    const refresh = () => void update();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = expanded || !buyer ? window.setInterval(refresh, expanded ? 30000 : 60000) : null;
    return () => {
      current = false;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [view, thread, expanded, buyer, locked, draft, countsOnly, show]);
  const go = (target: Target) => {
    if (locked) return;
    if (draft === "dirty") leave(target);
    else {
      if (buyer) void answers.refresh();
      void show(target);
    }
  };
  const sent = (data: Question) => {
    ++epoch.current;
    warn("");
    announce(true);
    select(data);
    guard("clean");
    setView({ screen: "thread", thread: data.thread });
    void countsOnly();
    focus();
  };
  return (
    <section
      className="min-w-0 rounded-2xl border border-slate-200 bg-white text-sm text-slate-950 [overflow-wrap:anywhere]"
      data-testid="questions"
    >
      <button
        type="button"
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl p-3 text-start hover:bg-blue-50 sm:p-4"
        data-testid="questions-toggle"
        aria-expanded={expanded}
        aria-controls={id}
        disabled={locked}
        onClick={() => go(expanded ? { screen: "off" } : { screen: "list", page: 1 })}
      >
        <MessagesSquare aria-hidden size={22} className="shrink-0 text-blue-800" />
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
          <strong className="text-base">{copy(title)}</strong>
          {counts && (
            <span
              aria-live="polite"
              data-testid="questions-count"
              data-total={counts.total}
              data-pending={pending}
              className={
                "rounded-full px-3 py-1 text-xs font-bold " +
                (pending ? "bg-blue-800 text-white" : "bg-slate-100 text-slate-700")
              }
            >
              {pending
                ? copy("Je reactie is nodig") + " · " + pending
                : copy("Gesprekken") + " · " + counts.total}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden
          className={"shrink-0 " + (expanded ? "rotate-180" : "")}
          size={18}
        />
      </button>
      {error && (
        <p role="alert" className="mx-3 mb-3 rounded-lg bg-amber-50 p-3 text-amber-950">
          {copy(error)}
        </p>
      )}
      <div
        id={id}
        hidden={!expanded}
        className="min-w-0 space-y-3 border-t border-slate-200 p-3 sm:p-4"
        aria-busy={busy}
      >
        {expanded && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {view.screen !== "list" && (
                <button
                  type="button"
                  data-testid="questions-back"
                  className={quiet + " min-w-11 justify-center"}
                  title={copy("Alle gesprekken")}
                  disabled={locked}
                  onClick={() => go(back)}
                >
                  <ArrowLeft aria-hidden size={17} className="rtl:rotate-180" />
                  <span className="sr-only sm:not-sr-only">{copy("Alle gesprekken")}</span>
                </button>
              )}
              <h2
                data-testid="questions-heading"
                className="min-w-0 flex-1 text-center text-base font-bold sm:text-start"
                tabIndex={-1}
                ref={heading}
              >
                {copy(
                  view.screen === "new"
                    ? general
                    : view.screen === "thread"
                      ? "Gesprek"
                      : "Vragen vóór aankoop",
                )}
              </h2>
              {view.screen !== "new" && (
                <button
                  type="button"
                  disabled={locked}
                  className={quiet + " min-w-11 justify-center"}
                  title={copy("Vernieuwen")}
                  data-testid="questions-refresh"
                  onClick={() => go(view)}
                >
                  <RefreshCw aria-hidden size={17} />
                  <span className="sr-only sm:not-sr-only">{copy("Vernieuwen")}</span>
                </button>
              )}
            </div>
            {leaving && (
              <div role="alert" className="space-y-2 rounded-lg bg-amber-50 p-3 text-amber-950">
                <p>{copy("Wil je je concept wissen?")}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="questions-keep"
                    className={primary}
                    onClick={() => leave(null)}
                  >
                    {copy("Verder schrijven")}
                  </button>
                  <button
                    type="button"
                    data-testid="questions-discard"
                    className={quiet}
                    onClick={() => void show(leaving)}
                  >
                    {copy("Concept wissen")}
                  </button>
                </div>
              </div>
            )}
            {view.screen === "list" && (
              <>
                {buyer && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      data-testid="questions-new"
                      disabled={locked}
                      className={primary}
                      onClick={() => go({ screen: "new" })}
                    >
                      <MessagesSquare size={17} aria-hidden />
                      {copy("Stel een algemene vraag")}
                    </button>
                    <span className="inline-flex max-w-lg items-center gap-2 text-sm text-slate-700">
                      <Package aria-hidden size={18} className="shrink-0" />
                      {copy(
                        "Vraag over een artikel? Kies het aanbod op de productpagina en stel daar je vraag.",
                      )}
                    </span>
                  </div>
                )}
                {page?.total === 0 && (
                  <p
                    data-testid="questions-empty"
                    className="rounded-lg bg-slate-50 p-3 text-slate-700"
                  >
                    {copy("Nog geen gesprekken.")}
                  </p>
                )}
                {page && page.total > 0 && (
                  <ul className="divide-y divide-slate-200">
                    {page.rows.map((row) => (
                      <li key={row.thread}>
                        <button
                          type="button"
                          data-testid="questions-row"
                          data-state={row.state}
                          disabled={locked}
                          className="flex w-full items-center gap-2 rounded-lg p-2 text-start hover:bg-blue-50"
                          onClick={() => go({ screen: "thread", thread: row.thread })}
                        >
                          <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                            <Subject offer={row.offer} country={row.country} />
                            <span className="grid gap-1">
                              <span
                                className={
                                  row.pending ? "font-bold text-blue-900" : "text-slate-700"
                                }
                              >
                                {row.pending ? (
                                  copy("Je reactie is nodig")
                                ) : (
                                  <CaseStatus state={row.state} />
                                )}
                              </span>
                              <time className="text-xs text-slate-700" dateTime={row.updatedAt}>
                                {date.format(new Date(row.updatedAt))}
                              </time>
                            </span>
                          </span>
                          <ChevronRight className="shrink-0 rtl:rotate-180" size={18} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {page && page.pages > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      disabled={locked || page.page === 1}
                      className={quiet}
                      onClick={() => go({ screen: "list", page: page.page - 1 })}
                    >
                      {copy("Vorige")}
                    </button>
                    <bdi>
                      {page.page} / {page.pages}
                    </bdi>
                    <button
                      type="button"
                      disabled={locked || page.page === page.pages}
                      className={quiet}
                      onClick={() => go({ screen: "list", page: page.page + 1 })}
                    >
                      {copy("Volgende")}
                    </button>
                  </div>
                )}
              </>
            )}
            {view.screen === "thread" && thread && (
              <div className="space-y-3" data-testid="question-thread" data-state={thread.state}>
                <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                  <Subject offer={thread.offer} country={thread.country} />
                  <p className="font-bold text-blue-900" role="status">
                    {saved && <> {copy("Bericht opgeslagen.")} </>}
                    <CaseStatus state={thread.state} />
                  </p>
                  {thread.dueAt && (
                    <p className="text-xs text-slate-700">
                      {copy(
                        thread.overdue
                          ? "Streefdatum verstreken (test)"
                          : "Reactie verwacht voor (test)",
                      )}{" "}
                      <time dateTime={thread.dueAt}>{date.format(new Date(thread.dueAt))}</time>
                    </p>
                  )}
                  {thread.offer && thread.sellerUnavailable && (
                    <p className="text-sm font-bold text-amber-900">
                      {copy(
                        "De verkoper is niet meer beschikbaar voor dit aanbod. BORVAT behandelt de vraag.",
                      )}
                    </p>
                  )}
                </div>
                <div
                  ref={history}
                  role="log"
                  tabIndex={0}
                  aria-label={copy("Gesprek")}
                  className="max-h-80 space-y-2 overflow-auto rounded-xl p-1"
                >
                  <CaseMessages thread={thread} role={role} />
                </div>
              </div>
            )}
            {view.screen === "new" && (
              <p className="rounded-lg bg-blue-50 p-3 text-blue-950">
                <ShieldCheck aria-hidden className="me-1 inline-block" size={16} />
                {copy("Alleen BORVAT ziet deze vraag.")}
              </p>
            )}
            {(view.screen === "new" || (view.screen === "thread" && thread)) && (
              <fieldset className="min-w-0" disabled={busy || !!leaving}>
                <QuestionEditor
                  key={thread ? thread.thread + thread.version : "open"}
                  role={role}
                  offer={thread?.offer ?? null}
                  thread={thread ?? undefined}
                  done={sent}
                  guard={guard}
                />
              </fieldset>
            )}
          </>
        )}
      </div>
    </section>
  );
}
