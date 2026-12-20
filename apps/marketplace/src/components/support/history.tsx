import { useState, useRef, useEffect } from "react";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { isStaff, type Action, type Detail } from "@/lib/support/contract";
import { languageNames, type Phrase } from "./words";
import { Composer, type Operation } from "./composer";
import { Phase, Source } from "./common";
import { action, primary, panel } from "./style";

export function History({ thread, ...props }: Operation & { thread: Detail }) {
  const { ctx, f, reset } = props;
  const [mode, set] = useState<Action | null>(null);
  const transcript = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const node = transcript.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [thread.revision]);
  const t = f.text;
  const staff = isStaff(ctx.as);
  const title: Record<Action, Phrase> = {
    answer: thread.kind === "merchant" ? "answerShop" : "answerCustomer",
    reply: "reply",
    consult: "consult",
    review: "escalate",
    close: "close",
  };
  return (
    <>
      <section
        className={panel + " space-y-4"}
        data-testid="help-history"
        aria-labelledby="help-subject"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm text-slate-700">
              <bdi dir="ltr">#{thread.ticket.slice(-8)}</bdi>
              {thread.language && (
                <>
                  {" "}
                  · <bdi>{languageNames[thread.language]}</bdi>
                </>
              )}
            </p>
            <h2 className="mt-1 text-xl font-bold" id="help-subject">
              {t(thread.topic)}
            </h2>
          </div>
          <Phase row={thread} f={f} />
        </div>
        {thread.workspace && (
          <div className="space-y-0.5 rounded-xl border p-3 text-sm text-slate-900">
            <p>
              {t("owner")} · <bdi>{thread.workspace.organisation ?? "–"}</bdi>
            </p>
            <p>
              {t("business")} ·{" "}
              <strong>
                <bdi>{thread.workspace.name ?? "–"}</bdi>
              </strong>{" "}
              · <bdi dir="ltr">{thread.workspace.code}</bdi>
            </p>
          </div>
        )}
        {thread.source && <Source source={thread.source} f={f} />}
        {thread.gtin && (
          <p className="rounded-xl bg-slate-50 p-3 text-sm font-bold">
            GTIN · <bdi dir="ltr">{thread.gtin}</bdi>
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">{t("messages")}</h3>
          <span className="text-xs text-slate-700">{t("clock")}</span>
        </div>
        <ol
          className="max-h-[55dvh] space-y-3 overflow-y-auto pe-1 focus-visible:outline-2 focus-visible:outline-brand"
          aria-label={t("messages")}
          tabIndex={0}
          ref={transcript}
        >
          {thread.events.map((e, i) => {
            const viaShop = e.channel !== "buyer";
            const behalf = staff ? e.platform : !e.platform;
            const label = e.platform
              ? "BORVAT"
              : !staff
                ? t("you")
                : t(viaShop ? "business" : "customer");
            return (
              <li
                key={i}
                className={
                  "max-w-[96%] space-y-2 rounded-2xl border p-3 text-sm sm:max-w-[87%] " +
                  (behalf ? "ms-auto rounded-se-none " : "me-auto rounded-ss-none ") +
                  (viaShop
                    ? "border-amber-300 bg-amber-50 text-amber-950"
                    : e.platform
                      ? "border-sky-200 bg-sky-50 text-sky-950"
                      : "border-slate-200 bg-slate-50 text-slate-950")
                }
              >
                {staff && (
                  <p className="flex items-center gap-1 text-xs font-semibold">
                    <LockKeyhole size={13} className="shrink-0" aria-hidden />
                    {t(viaShop ? "internal" : "between")}
                  </p>
                )}
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <strong>{label}</strong>
                  <time dateTime={e.at} className="text-xs tabular-nums">
                    {f.date(e.at)}
                  </time>
                </div>
                {e.action === "review" && <p className="font-semibold">{t("review")}</p>}
                <p dir={e.body ? "auto" : undefined} className="whitespace-pre-wrap leading-6">
                  {e.prompt ? f.prompt(e.prompt) : (e.body ?? t("closed"))}
                </p>
              </li>
            );
          })}
        </ol>
        {!mode && (
          <div className="flex flex-wrap items-center gap-2">
            {thread.actions.map((choice, i) => (
              <button
                type="button"
                className={i === 0 && choice !== "close" ? primary : action}
                key={choice}
                data-testid={"help-do-" + choice}
                onClick={() => set(choice)}
              >
                {t(title[choice])}
              </button>
            ))}
            {!thread.actions.length && <p className="text-sm text-slate-700">{t("wait")}</p>}
            <button className={action} type="button" data-testid="help-refresh" onClick={reset}>
              <RefreshCw size={15} aria-hidden />
              {t("refresh")}
            </button>
          </div>
        )}
      </section>
      {mode && (
        <Composer
          {...props}
          key={mode}
          kind={thread.kind}
          thread={thread}
          mode={mode}
          cancel={() => set(null)}
        />
      )}
    </>
  );
}
