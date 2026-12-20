import { useEffect, useRef, useState } from "react";
import { ArrowRight, Send } from "lucide-react";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import {
  command,
  defect,
  promptsFor,
  topicsFor,
  validText,
  type Action,
  type Context,
  type Detail,
  type Draft,
  type Failure,
  type Kind,
  type Preparation,
  type Prompt,
  type Shop,
  type Topic,
} from "@/lib/support/contract";
import type { supportDesk } from "@/lib/support/service";
import { Destination, Source } from "./common";
import type { FormatHelp } from "./words";
import { action, field, panel, primary } from "./style";

export type Operation = {
  ctx: Context;
  shop?: Shop;
  f: FormatHelp;
  send: ReturnType<typeof supportDesk>["send"];
  done: (ticket: string, revision: string) => void;
  reset: () => void;
};
type Props = Operation & {
  kind: Kind;
  source?: Preparation;
  thread?: Detail;
  mode?: Action;
  cancel: () => void;
};
type Preview = { key: string; draft: Draft };

export function Composer({
  ctx,
  shop,
  kind,
  f,
  source,
  thread,
  mode,
  cancel,
  send,
  done,
  reset,
}: Props) {
  const t = f.text;
  const [body, edit] = useState(""),
    [digits, scan] = useState("");
  const choices: readonly Topic[] =
    shop && shop.status !== "active" ? ["account"] : topicsFor(kind);
  const [subject, pick] = useState<Topic | "">(choices.length === 1 ? choices[0] : "");
  const [prompt, ask] = useState<Prompt | "">("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, warn] = useState<Failure | null>(null);
  const [busy, working] = useState(false);
  const lock = useRef(false),
    mounted = useRef(false);
  const surface = useRef<HTMLElement>(null);
  const choosing = mode === "consult",
    closing = mode === "close";
  const hasBody = !closing && !choosing;
  const offerCode =
    kind === "merchant" && (subject === "stock" || subject === "catalog") && !thread;
  const code = offerCode && digits ? gtinKey(digits) : null;
  const badCode = offerCode && !!digits && !code;
  const text = body.trim();
  const badText = !!text && !validText(text);
  const title = closing
    ? t("close")
    : choosing
      ? t("consult")
      : mode === "answer"
        ? t(kind === "merchant" ? "answerShop" : "answerCustomer")
        : mode === "review"
          ? t("escalate")
          : mode === "reply"
            ? t("reply")
            : kind === "product"
              ? t("fromProduct")
              : kind === "order"
                ? t("fromOrder")
                : t("start");
  const destination =
    choosing || (mode === "answer" && kind === "merchant")
      ? (thread?.workspace?.name ?? t("business"))
      : mode === "answer"
        ? t("customer")
        : "BORVAT";
  const canReview =
    !badCode &&
    (!hasBody || (!!text && !badText)) &&
    (!choosing || !!prompt) &&
    !!(thread || subject);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const target = surface.current;
    if (!target) return;
    target.focus({ preventScroll: true });
    const top = target.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight * 0.65) target.scrollIntoView({ block: "start" });
  }, [preview]);
  function review() {
    if (!canReview || lock.current) return;
    let draft: Draft;
    if (thread && mode) {
      draft = {
        action: mode,
        thread,
        ...(hasBody ? { body: text } : {}),
        ...(choosing && prompt ? { prompt } : {}),
      };
    } else if (subject) {
      draft = {
        action: "open",
        kind,
        language: f.lang,
        topic: subject,
        body: text,
        ...(source ? { source } : {}),
        ...(code ? { gtin: code } : {}),
      };
    } else return;
    try {
      const key = crypto.randomUUID();
      command(ctx, draft, key);
      warn(null);
      setPreview({ key, draft });
    } catch (e) {
      warn(defect(e));
    }
  }
  async function confirm() {
    if (!preview || lock.current || (error && error !== "uncertain")) return;
    lock.current = true;
    working(true);
    try {
      const r = await send(ctx, preview.draft, preview.key);
      if (mounted.current) done(r.ticket, r.revision);
    } catch (e) {
      const issue = defect(e);
      if (!mounted.current) return;
      if (issue === "denied" || issue === "identity") reset();
      else warn(issue);
    } finally {
      if (mounted.current) {
        lock.current = false;
        working(false);
      }
    }
  }
  const problem = error && (
    <p
      role="alert"
      data-testid="help-error"
      className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-950"
    >
      {t(error)} {error === "invalid" && mode === "answer" ? t("ownWords") : null}
    </p>
  );
  const info = closing
    ? t("closeNote")
    : choosing
      ? t("shopNote")
      : mode === "review"
        ? t("reviewNote")
        : mode === "answer"
          ? t("ownWords")
          : null;
  return (
    <section
      ref={surface}
      tabIndex={-1}
      data-testid="help-composer"
      aria-labelledby="composer-title"
      className={panel + " scroll-mt-4 space-y-4 focus:outline-none"}
    >
      <h2 className="text-xl font-bold" id="composer-title">
        {preview ? t("previewTitle") : title}
      </h2>
      {!closing && <Destination label={destination} f={f} />}
      {info && <p className="text-sm leading-6 text-slate-700">{info}</p>}
      {source && <Source f={f} source={source} />}
      {preview ? (
        <div className="space-y-4" data-testid="help-preview">
          <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
            <h3 className="font-bold">{title}</h3>
            {preview.draft.action === "open" && (
              <p>
                {t("subject")} · {t(preview.draft.topic)}
              </p>
            )}
            {code && (
              <p>
                GTIN · <bdi dir="ltr">{code}</bdi>
              </p>
            )}
            {prompt && <p>{f.prompt(prompt)}</p>}
            {preview.draft.body && (
              <p className="whitespace-pre-wrap" dir="auto">
                {preview.draft.body}
              </p>
            )}
          </div>
          {problem}
          <div className="flex flex-wrap gap-2">
            {error === "stale" || error === "unavailable" ? (
              <button type="button" className={primary} onClick={reset}>
                {t("refresh")}
              </button>
            ) : (
              <button
                type="button"
                data-testid="help-confirm"
                disabled={busy || (!!error && error !== "uncertain")}
                className={primary}
                onClick={() => void confirm()}
              >
                <Send size={16} aria-hidden />
                {t(busy ? "busy" : error === "uncertain" ? "checkAgain" : "confirm")}
              </button>
            )}
            {error !== "uncertain" && error !== "stale" && (
              <button
                type="button"
                className={action}
                disabled={busy}
                onClick={() => {
                  warn(null);
                  setPreview(null);
                }}
              >
                {t("edit")}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {!thread && (
            <label className="grid gap-1 text-sm font-bold">
              {t("subject")}
              <select
                className={field}
                data-testid="help-topic"
                value={subject}
                onChange={(e) => {
                  pick(e.currentTarget.value as Topic);
                  scan("");
                  warn(null);
                }}
              >
                {choices.length > 1 && <option value="">{t("newTopic")}</option>}
                {choices.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {offerCode && (
            <div>
              <label className="grid gap-1 text-sm font-bold">
                {t("gtin")}
                <input
                  className={field}
                  data-testid="help-gtin"
                  dir="ltr"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-invalid={badCode}
                  aria-describedby={badCode ? "gtin-warning" : undefined}
                  value={digits}
                  onChange={(e) => {
                    scan(e.currentTarget.value);
                    warn(null);
                  }}
                />
              </label>
              {badCode && (
                <p className="mt-1 text-sm text-red-900" id="gtin-warning">
                  {t("invalidCode")}
                </p>
              )}
            </div>
          )}
          {choosing && (
            <label className="grid gap-1 text-sm font-bold">
              {t("pickPrompt")}
              <select
                className={field}
                data-testid="help-prompt"
                value={prompt}
                onChange={(e) => ask(e.currentTarget.value as Prompt)}
              >
                <option value="">{t("pickPrompt")}</option>
                {promptsFor(kind).map((x) => (
                  <option value={x} key={x}>
                    {f.prompt(x)}
                  </option>
                ))}
              </select>
              {prompt && <span className="font-medium text-slate-700">{f.prompt(prompt)}</span>}
            </label>
          )}
          {hasBody && (
            <div className="space-y-1">
              <label className="grid gap-1 text-sm font-bold">
                {t("newMessage")}
                <textarea
                  className={field + " min-h-32 resize-y"}
                  rows={5}
                  value={body}
                  autoComplete="off"
                  dir="auto"
                  data-testid="help-message"
                  aria-describedby={badText ? "help-tip help-format" : "help-tip"}
                  aria-invalid={badText}
                  onChange={(e) => {
                    edit(e.currentTarget.value);
                    warn(null);
                  }}
                />
              </label>
              <div className="flex flex-wrap justify-between gap-2 text-sm text-slate-700">
                <p className="min-w-0 flex-1 basis-48" id="help-tip">
                  {t("noContact")}
                </p>
                <bdi dir="ltr" className="text-xs tabular-nums">
                  {text.length} / 1200
                </bdi>
              </div>
              {badText && (
                <p id="help-format" className="text-sm font-bold text-red-900">
                  {t("badText")}
                </p>
              )}
            </div>
          )}
          {problem}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primary}
              data-testid="help-review"
              disabled={!canReview}
              onClick={review}
            >
              {t("preview")}
              <ArrowRight size={16} aria-hidden className="rtl:rotate-180" />
            </button>
            <button type="button" className={action} onClick={cancel}>
              {t("cancel")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
