import { useId, useState } from "react";
import { MessagesSquare, Send } from "lucide-react";
import {
  actionOptions,
  responseWarningMs,
  caseMessage,
  topics,
  type Action,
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
  reply: "Antwoorden",
  escalate: "Hulp van BORVAT vragen",
  close: "Opgelost en sluiten",
  accept: "Klacht gegrond verklaren",
  decline: "Klacht afwijzen",
  appeal: "Bezwaar indienen",
  confirm: "Besluit bevestigen",
  revise: "Besluit herzien",
};
const labels = {
  open: "Vraag gesteld",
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
  waitingSeller: "Wacht op de verkoper",
  waitingBuyer: "Wacht op de koper",
  review: "In behandeling bij BORVAT",
  decided: "Besluit genomen",
  appealed: "Bezwaar in behandeling",
  closed: "Afgesloten",
};
type Line = { offerId: string; title: string; sellerName: string; variant?: string };
type SendMessage = (offerId: string, input: CaseInput) => void | Promise<void>;
type Props = {
  role: Participant;
  asOf?: string;
  lines: Line[];
  cases: SupportCase[];
  submit: SendMessage;
};
function CaseForm({
  lines,
  thread,
  role,
  submit,
}: Omit<Props, "cases"> & { thread?: SupportCase }) {
  const copy = useShopCopy(),
    interfaceLanguage = useShopLanguage(),
    id = useId();
  const available = actionOptions(thread, role);
  // Use the buyer's latest message for staff, even if the workbench uses another language.
  const buyerLanguage = thread?.events
    .slice()
    .reverse()
    .find((event) => event.role === "buyer")?.language;
  const [language, chooseLanguage] = useState<MarketLanguage>(
    role === "buyer" ? interfaceLanguage : (buyerLanguage ?? interfaceLanguage),
  );
  const [offer, chooseOffer] = useState(lines[0].offerId);
  const [topic, chooseTopic] = useState<Topic>(thread?.topic ?? topics[0]);
  const [action, chooseAction] = useState<Action | "">(available.length === 1 ? available[0] : "");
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
        if (!action || busy) return;
        if (!caseMessage(message)) {
          setError(hint);
          return;
        }
        setError("");
        setBusy(true);
        try {
          await submit(offer, {
            version: thread?.events.length ?? 0,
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
      {!thread && (
        <>
          <label className="block font-bold">
            {copy("Artikel en verkoper")}
            <select
              data-testid="case-line"
              className={control + " h-11"}
              value={offer}
              onChange={(e) => chooseOffer(e.target.value)}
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
            onChange={(e) => chooseAction(e.target.value as Action)}
            required
          >
            <option value="" disabled>
              —
            </option>
            {available.map((a) => (
              <option key={a} value={a}>
                {copy(options[a])}
              </option>
            ))}
          </select>
        </label>
      )}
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
      {role !== "buyer" && buyerLanguage && (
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
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
      <p className="text-xs text-muted-foreground" id={id}>
        {copy(hint)}
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {copy(error)}
        </p>
      )}
      <button
        type="submit"
        className="brv-cta"
        disabled={busy || !action || message.trim().length < 10}
        data-testid="case-send"
      >
        <Send aria-hidden size={16} />
        {copy(action ? options[action] : "Versturen")}
      </button>
    </form>
  );
}

function target(thread: SupportCase, role: Participant) {
  if (thread.needsAnotherReviewer || thread.sellerReadOnly || !thread.dueAt) return null;
  return (role === "seller" && thread.state === "waitingSeller") ||
    (role === "admin" && (thread.state === "review" || thread.state === "appealed"))
    ? thread.dueAt
    : null;
}

export function OrderSupport({ lines, role, cases, submit, asOf }: Props) {
  const copy = useShopCopy(),
    date = useShopDate();
  const remaining =
    role === "buyer" ? lines.filter((l) => !cases.some((c) => c.offerId === l.offerId)) : [];
  if (!cases.length && !remaining.length) return null;
  // Rank each conversation independently. Other articles on this order may already be resolved.
  const ordered =
    role === "buyer"
      ? cases
      : [...cases].sort((a, b) => (target(a, role) ?? "Z").localeCompare(target(b, role) ?? "Z"));
  const panel =
    "my-3 min-w-0 max-w-full rounded-xl border border-border p-3 text-sm [overflow-wrap:anywhere]";
  const summary = "cursor-pointer font-bold text-primary";
  const hint = "Testgesprek met de verkoper en BORVAT. Geen automatische retour of terugbetaling.";
  return (
    <div className="mt-4 min-w-0" data-testid="order-support">
      {ordered.map((thread) => {
        const line = lines.find((l) => l.offerId === thread.offerId);
        if (!line) return null;
        const due = target(thread, role);
        const reference = due && asOf ? Date.parse(asOf) : Date.now();
        const expired = thread.dueAt && Date.parse(thread.dueAt) <= reference;
        const appeal = thread.state === "decided";
        const state = appeal && expired ? "closed" : thread.state;
        const actions =
          thread.needsAnotherReviewer || thread.sellerReadOnly ? [] : actionOptions(thread, role);
        return (
          <details
            key={thread.offerId}
            className={panel}
            data-testid={"case-" + thread.offerId}
            data-state={state}
          >
            <summary className={summary}>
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
                  </p>
                  <p className="my-1" dir="auto" lang={event.language}>
                    {event.message}
                  </p>
                  <time className="text-xs text-muted-foreground" dateTime={event.at}>
                    {date.format(new Date(event.at))}
                  </time>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">{copy(hint)}</p>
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
                  key={thread.events.length}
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
          <p className="mt-2 text-xs text-muted-foreground">{copy(hint)}</p>
          <CaseForm key={remaining.length} lines={remaining} submit={submit} role={role} />
        </details>
      )}
    </div>
  );
}
