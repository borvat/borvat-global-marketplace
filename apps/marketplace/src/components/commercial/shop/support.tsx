import { useId, useState } from "react";
import { MessagesSquare, Send, ShieldCheck } from "lucide-react";
import {
  actionOptions,
  responseWarningMs,
  caseMessage,
  topics,
  type Action,
  type Conversation,
  type Topic,
  type CaseInput,
  type SupportCase,
  type Participant,
} from "../../../../../../packages/markets/support.mjs";
import { LANGUAGES, type MarketLanguage } from "../../../../../../packages/markets/index.mjs";
import { useShopCopy, useShopDate, useShopLanguage, languageNames } from "./i18n";

const topicNames = {
  delivery: "Waar is mijn pakket?",
  wrongItem: "Verkeerd of onvolledig artikel",
  damage: "Artikel beschadigd",
  refund: "Vraag over een terugbetaling",
  other: "Andere vraag",
};
const people = { buyer: "Koper", seller: "Verkoper", admin: "Klantenservice" };
const options = {
  open: "Vraag stellen",
  consult: "Vraag de verkoper om hulp",
  reply: "Antwoorden",
  escalate: "Formele beoordeling vragen",
  close: "Opgelost en sluiten",
  accept: "Klacht gegrond verklaren",
  decline: "Klacht afwijzen",
  appeal: "Bezwaar indienen",
  confirm: "Besluit bevestigen",
  revise: "Besluit herzien",
};
const labels = {
  open: "Vraag gesteld",
  consult: "Vraag aan de verkoper",
  reply: "Antwoord",
  escalate: "Voorgelegd aan BORVAT",
  close: "Gesloten door de koper",
  accept: "Klacht gegrond",
  decline: "Klacht afgewezen",
  appeal: "Bezwaar ingediend",
  confirm: "Besluit bevestigd",
  revise: "Beslissing aangepast",
};
const states = {
  waitingPlatform: "Wacht op BORVAT",
  waitingSeller: "Wacht op de verkoper",
  waitingBuyer: "Wacht op de koper",
  review: "In behandeling bij BORVAT",
  decided: "Besluit genomen",
  appealed: "Bezwaar in behandeling",
  closed: "Afgesloten",
};
const privacy = {
  buyer:
    "Je schrijft naar BORVAT. Als we hulp nodig hebben, stellen we de verkoper een aparte vraag. Je bericht, e-mailadres en telefoonnummer blijven privé.",
  seller: "Je antwoord gaat naar BORVAT. Alleen BORVAT schrijft terug naar de koper.",
  admin: "Je ziet beide gesprekken. Deel alleen wat nodig is om deze vraag op te lossen.",
};
function recipient(role: Participant, action: Action | "") {
  if (role !== "admin") return "Naar BORVAT";
  if (action === "consult") return "Naar de verkoper";
  if (action === "escalate") return "Alleen voor BORVAT";
  return action ? "Naar de koper" : "Kies eerst de ontvanger";
}
type Line = { offerId: string; title: string; sellerName: string; variant?: string };
type SendMessage = (offerId: string, input: CaseInput) => void | Promise<void>;
type Props = {
  role: Participant;
  asOf?: string;
  focusReplies?: boolean;
  lines: Line[];
  cases: SupportCase[];
  submit: SendMessage;
};
export function CaseForm({
  lines,
  thread,
  role,
  submit,
  question = false,
  onDirty,
}: Omit<Props, "cases"> & {
  thread?: Conversation;
  question?: boolean;
  onDirty?: (value: boolean) => void;
}) {
  const copy = useShopCopy(),
    interfaceLanguage = useShopLanguage(),
    id = useId();
  // A pre-purchase question has a separate, explicit one-tap thank-you.
  const available = actionOptions(thread, role).filter((a) => !question || a !== "close");
  const buyerLanguage = thread?.events
    .slice()
    .reverse()
    .find((event) => event.role === "buyer")?.language;
  const lastLanguage = (participant: Participant) =>
    thread?.events
      .slice()
      .reverse()
      .find((e) => e.role === participant)?.language;
  const [language, chooseLanguage] = useState<MarketLanguage>(
    role === "seller"
      ? (lastLanguage("admin") ?? interfaceLanguage)
      : role === "buyer"
        ? interfaceLanguage
        : (buyerLanguage ?? interfaceLanguage),
  );
  const [offer, chooseOffer] = useState(lines[0].offerId);
  const [topic, chooseTopic] = useState<Topic>(thread?.topic ?? (question ? "other" : topics[0]));
  const [action, chooseAction] = useState<Action | "">(available.length === 1 ? available[0] : "");
  const [checked, verify] = useState(false);
  const consulting = role === "admin" && action === "consult";
  const selectAction = (next: Action) => {
    if (role === "admin" && action !== next) {
      // Changing audience must never turn a buyer draft into a seller brief.
      setMessage("");
      onDirty?.(false);
      setError("");
      verify(false);
      chooseLanguage(
        next === "consult"
          ? (lastLanguage("seller") ?? interfaceLanguage)
          : next === "escalate"
            ? interfaceLanguage
            : (buyerLanguage ?? interfaceLanguage),
      );
    }
    chooseAction(next);
  };
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const hint = "Schrijf 10 tot 750 tekens zonder contactgegevens of links.";
  const control =
    "mt-1 block w-full min-w-0 rounded-lg bg-white border border-input p-2 text-sm font-normal";
  if (!available.length) return null;
  return (
    <form
      className="mt-3 min-w-0 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!action || busy || (consulting && !checked)) return;
        if (!caseMessage(message)) {
          setError(hint);
          return;
        }
        setError("");
        setBusy(true);
        try {
          await submit(offer, {
            version: thread?.version ?? thread?.events.length ?? 0,
            action,
            topic,
            message,
            language,
          });
        } catch (cause) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Controleer het laatste bericht en probeer opnieuw.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {!thread && !question && (
        <>
          <label className="block font-bold">
            {copy("Artikel en verkoper")}
            <select
              data-testid="case-line"
              className={control + " h-11"}
              value={offer}
              onChange={(e) => {
                chooseOffer(e.target.value);
                setMessage("");
                setError("");
              }}
            >
              {lines.map((l) => (
                <option key={l.offerId} value={l.offerId}>
                  {copy(l.title)}
                  {l.variant && l.variant !== "Voorbeeldvariant"
                    ? " · " + copy(l.variant)
                    : ""} · {copy(l.sellerName)}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-bold">
            {copy("Onderwerp")}
            <select
              data-testid="case-topic"
              className={control + " h-11"}
              value={topic}
              onChange={(e) => chooseTopic(e.target.value as Topic)}
            >
              {topics.map((t) => (
                <option key={t} value={t}>
                  {copy(topicNames[t])}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {available.length > 1 && (
        <label className="block font-bold">
          {copy("Volgende stap")}
          <select
            className={control + " h-11"}
            data-testid="case-action"
            value={action}
            disabled={busy}
            onChange={(e) => selectAction(e.target.value as Action)}
            required
          >
            <option value="" disabled>
              —
            </option>
            {available.map((a) => (
              <option key={a} value={a}>
                {copy(a === "reply" && role === "admin" ? "Antwoord de koper" : options[a])}
              </option>
            ))}
          </select>
        </label>
      )}
      <p
        className="rounded-lg bg-blue-50 px-3 py-2 font-semibold text-blue-950"
        data-testid="case-recipient"
        role="status"
      >
        <ShieldCheck aria-hidden className="me-1 inline-block align-text-bottom" size={16} />
        {copy(recipient(role, action))}
        {consulting && (
          <>
            {" "}
            · <bdi>{copy(lines[0].sellerName)}</bdi>
          </>
        )}
      </p>
      <label className="block font-bold">
        {copy("Taal van het bericht")}
        <select
          className={control + " h-11"}
          data-testid="case-language"
          value={language}
          onChange={(e) => chooseLanguage(e.target.value as MarketLanguage)}
        >
          {LANGUAGES.map((code) => (
            <option key={code} value={code} lang={code}>
              {languageNames[code]}
            </option>
          ))}
        </select>
      </label>
      {role === "admin" && !consulting && action !== "escalate" && buyerLanguage && (
        <p className="text-xs text-muted-foreground">
          {copy("Taal van de koper")} ·{" "}
          <bdi lang={buyerLanguage}>{languageNames[buyerLanguage]}</bdi>.{" "}
          {copy("Schrijf zelf in de gekozen taal. Berichten worden niet vertaald.")}
        </p>
      )}
      <label className="block font-bold">
        {copy("Bericht en toelichting")}
        <textarea
          rows={3}
          maxLength={750}
          minLength={10}
          required
          dir="auto"
          lang={language}
          aria-describedby={id}
          className={control}
          data-testid="case-message"
          value={message}
          disabled={busy || (!action && role === "admin")}
          onChange={(e) => {
            setMessage(e.target.value);
            onDirty?.(!!e.target.value.trim());
            verify(false);
            setError("");
          }}
        />
      </label>
      <p className="text-xs text-muted-foreground" id={id}>
        {copy(hint)}
      </p>
      {consulting && (
        <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 font-medium text-amber-950">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0"
            required
            data-testid="case-privacy"
            checked={checked}
            disabled={busy || !message.trim()}
            onChange={(e) => verify(e.target.checked)}
          />
          {copy(
            "Ik heb een aparte vraag geschreven, zonder persoonsgegevens of tekst van de koper.",
          )}
        </label>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {copy(error)}
        </p>
      )}
      <button
        type="submit"
        className="brv-cta"
        disabled={busy || !action || message.trim().length < 10 || (consulting && !checked)}
        data-testid="case-send"
      >
        <Send aria-hidden size={16} />
        {copy(
          action === "reply" && role === "admin"
            ? "Antwoord de koper"
            : action
              ? options[action]
              : "Versturen",
        )}
      </button>
    </form>
  );
}

function target(thread: SupportCase, role: Participant, reference: number) {
  if (thread.needsAnotherReviewer || thread.sellerReadOnly || !thread.dueAt) return null;
  return (role === "seller" && thread.state === "waitingSeller") ||
    (role === "admin" &&
      (["waitingPlatform", "review", "appealed"].includes(thread.state) ||
        (thread.state === "waitingSeller" &&
          (thread.sellerUnavailable || Date.parse(thread.dueAt) <= reference))))
    ? thread.dueAt
    : null;
}

export function CaseMessages({ thread, role }: { thread: Conversation; role: Participant }) {
  const copy = useShopCopy(),
    date = useShopDate();
  return (
    <>
      {thread.events.map((event, i) => (
        <div
          data-testid="case-event"
          className={
            "rounded-xl p-3 " + (event.role === role ? "ms-3 bg-blue-50" : "me-3 bg-muted")
          }
          key={i}
        >
          <p className="text-xs font-bold">
            {copy(people[event.role])} · {copy(labels[event.action])}
            {role === "admin" && <> · {copy(recipient(event.role, event.action))}</>}
          </p>
          <p className="my-1" dir="auto" lang={event.language}>
            {event.message}
          </p>
          <time className="text-xs text-muted-foreground" dateTime={event.at}>
            {date.format(new Date(event.at))}
          </time>
        </div>
      ))}
    </>
  );
}

export function CasePrivacy({ role }: { role: Participant }) {
  const copy = useShopCopy();
  return <>{copy(privacy[role])}</>;
}

export function CaseStatus({ state }: { state: Conversation["state"] }) {
  const copy = useShopCopy();
  return <>{copy(states[state])}</>;
}

export function OrderSupport({ lines, role, cases, submit, asOf, focusReplies = false }: Props) {
  const copy = useShopCopy(),
    date = useShopDate();
  const remaining =
    role === "buyer" && !focusReplies
      ? lines.filter((l) => !cases.some((c) => c.offerId === l.offerId))
      : [];
  if (!cases.length && !remaining.length) return null;
  const reference = asOf ? Date.parse(asOf) : Date.now();
  // Rank each conversation independently. Other articles on this order may already be resolved.
  const ordered =
    role === "buyer"
      ? focusReplies
        ? cases.filter((c) => c.state === "waitingBuyer")
        : cases
      : [...cases].sort((a, b) =>
          (target(a, role, reference) ?? "Z").localeCompare(target(b, role, reference) ?? "Z"),
        );
  const panel =
    "my-3 min-w-0 max-w-full rounded-xl border border-border p-3 text-sm [overflow-wrap:anywhere]";
  const summary = "cursor-pointer font-bold text-primary";
  const hint = (
    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
      {copy(privacy[role])} {copy("Dit testgesprek start geen retour of terugbetaling.")}
    </p>
  );
  return (
    <div className="mt-4 min-w-0" data-testid="order-support">
      {ordered.map((thread) => {
        const line = lines.find((l) => l.offerId === thread.offerId);
        if (!line) return null;
        const due = target(thread, role, reference);
        const expired = thread.dueAt && Date.parse(thread.dueAt) <= reference;
        const appeal = thread.state === "decided";
        const state = appeal && expired ? "closed" : thread.state;
        const actions =
          thread.needsAnotherReviewer || thread.sellerReadOnly ? [] : actionOptions(thread, role);
        return (
          <details
            key={role + "-" + thread.offerId}
            open={focusReplies || undefined}
            className={panel}
            data-testid={"case-" + thread.offerId}
            data-state={state}
          >
            <summary
              className={summary + " scroll-mt-5"}
              data-buyer-reply={focusReplies || undefined}
            >
              <MessagesSquare aria-hidden size={16} className="mx-1 inline-block" />
              {copy(topicNames[thread.topic])} · {copy(line.title)} · {copy(line.sellerName)}
              <span role="status" className="mt-1 block font-medium text-foreground">
                {copy(states[state])} · {thread.events.length}
              </span>
              {due && (
                <span
                  data-testid="case-target"
                  className={
                    "mt-2 inline-block rounded-lg px-3 py-2 text-xs " +
                    (expired
                      ? "bg-red-50 text-red-800"
                      : Date.parse(due) - reference <= responseWarningMs
                        ? "bg-amber-50 text-amber-900"
                        : "bg-blue-50 text-blue-900")
                  }
                >
                  {copy("Je reactie is nodig")} ·{" "}
                  {copy(expired ? "Streefdatum verstreken (test)" : "Reactie verwacht voor (test)")}{" "}
                  <time dateTime={due}>{date.format(new Date(due))}</time>
                </span>
              )}
            </summary>
            <div className="mt-3 space-y-3">
              {!due && thread.dueAt && (
                <p className="rounded-lg bg-surface p-3 text-xs">
                  {copy(
                    appeal
                      ? "Bezwaar mogelijk tot (test)"
                      : expired
                        ? "Streefdatum verstreken (test)"
                        : "Reactie verwacht voor (test)",
                  )}{" "}
                  <time dateTime={thread.dueAt}>{date.format(new Date(thread.dueAt))}</time>
                </p>
              )}
              <CaseMessages thread={thread} role={role} />
              {thread.outcome && role === "seller" && (
                <p className="font-bold" data-testid="case-outcome">
                  {copy(labels[thread.outcome])}
                </p>
              )}
              {hint}
              {thread.sellerReadOnly && role === "seller" && (
                <p
                  role="status"
                  className="rounded-lg bg-amber-50 p-3 font-semibold text-amber-900"
                >
                  {copy("Dit verkopersaccount is opgeschort.")}
                </p>
              )}
              {thread.needsAnotherReviewer && role === "admin" && (
                <p
                  role="alert"
                  className="rounded-lg bg-amber-50 p-3 font-semibold text-amber-900"
                  data-testid="case-other-reviewer"
                >
                  {copy("Een andere beheerder moet dit beoordelen.")}
                </p>
              )}
              {!!actions.length && (
                <CaseForm
                  key={thread.version ?? thread.events.length}
                  lines={[line]}
                  thread={thread}
                  submit={submit}
                  role={role}
                />
              )}
            </div>
          </details>
        );
      })}
      {!!remaining.length && (
        <details className={panel} data-testid="ask-about-order">
          <summary className={summary}>{copy("Vraag over een artikel stellen")}</summary>
          {hint}
          <CaseForm key={remaining.length} lines={remaining} submit={submit} role={role} />
        </details>
      )}
    </div>
  );
}
