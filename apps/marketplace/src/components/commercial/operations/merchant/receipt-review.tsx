import { useId, useState } from "react";
import { CalendarCheck2, CheckCircle2, ChevronRight, RefreshCw } from "lucide-react";
import { commerceApi } from "../../../../lib/commercial/server-adapter";
import { receiptQueue, type ReceiptReview } from "../../../../lib/commercial/receipt-review";
import { useMerchant } from "./format";
import type { ShopReview } from "./operator";

type Verdict = "approve" | "keep";
type Props = {
  data: unknown;
  shops: ShopReview;
  show: (id: string) => void;
  run: (call: () => Promise<unknown>) => Promise<void>;
  reload: () => Promise<void>;
};

function Decision({
  item,
  save,
  show,
  locked,
}: {
  item: ReceiptReview;
  save: (value: Verdict) => void;
  show: Props["show"];
  locked: boolean;
}) {
  const [picked, choose] = useState<Verdict>();
  const name = useId();
  const { language, t, date } = useMerchant();
  const clock = new Intl.DateTimeFormat(language, {
    timeZone: "Europe/Amsterdam",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "shortOffset",
    ...(item.before % 1000 !== 0 || item.after % 1000 !== 0
      ? { fractionalSecondDigits: 3 as const }
      : {}),
  });
  const choice = (verdict: Verdict, at: number, due: string) => (
    <label className="md-decision" data-picked={picked === verdict}>
      <input
        type="radio"
        name={name}
        checked={picked === verdict}
        value={verdict}
        data-testid={"choose-" + verdict}
        onChange={() => choose(verdict)}
      />
      <span>
        <strong>{t(verdict === "approve" ? "approveTime" : "keepTime")}</strong>
        <small>{t(verdict === "approve" ? "proposed" : "initial")}</small>
        <time dateTime={new Date(at).toISOString()}>{clock.format(at)}</time>
        <small>{t("secondWed")}</small>
        <time data-testid={"review-due-" + verdict} dateTime={due}>
          {date(due, true)}
        </time>
      </span>
    </label>
  );
  return (
    <article className="md-paper md-decision-panel" data-testid="receipt-decision">
      <div className="md-spread">
        <h3 className="md-heading">
          <CalendarCheck2 aria-hidden size={20} />
          {t("reviewProof")}
        </h3>
        <button type="button" className="md-link" onClick={() => show(item.order)}>
          {t("openOrder")} <bdi>#{item.order.slice(-8).toUpperCase()}</bdi>
          <ChevronRight aria-hidden size={17} />
        </button>
      </div>
      <p className="md-muted">
        <bdi>{item.seller}</bdi> · <bdi>{item.company}</bdi> · <bdi>{item.parcel}</bdi>
      </p>
      <fieldset disabled={locked}>
        <legend>{t("reviewIntro")}</legend>
        <div>
          {choice("keep", item.before, item.previousDue)}
          {choice("approve", item.after, item.proposedDue)}
        </div>
      </fieldset>
      <div className="md-spread">
        <small>
          {t("reportedLate")} ·{" "}
          <time dateTime={new Date(item.reported).toISOString()}>
            {clock.format(item.reported)}
          </time>
        </small>
        <button
          type="button"
          data-testid="save-receipt"
          disabled={locked || !picked}
          className="md-outline"
          onClick={() => {
            if (picked) save(picked);
          }}
        >
          {t("confirmTime")}
        </button>
      </div>
    </article>
  );
}

export function ReceiptReviews({ data, shops, show, reload, run }: Props) {
  const { t, date } = useMerchant();
  const [notice, setNotice] = useState<{ parcel: string; due: string } | null>(null);
  const [stale, flag] = useState(false);
  const queue = receiptQueue(data, shops);

  const save = (item: ReceiptReview, verdict: Verdict) =>
    void run(async () => {
      setNotice(null);
      try {
        const result = await commerceApi<{ verdict: Verdict; replay: boolean }>(
          "admin/test-receipt-review",
          { scan: item.scan, verdict },
        );
        if (result.verdict !== verdict || typeof result.replay !== "boolean")
          throw Error("INVALID_RECEIPT_DECISION");
        await reload();
        setNotice({
          parcel: item.parcel,
          due: verdict === "approve" ? item.proposedDue : item.previousDue,
        });
      } catch {
        flag(true);
      }
    });

  if (!queue || stale)
    return (
      <div className="md-layout">
        <div className="md-proof-warning md-spread">
          <span role="alert" data-testid="receipt-review-uncertain">
            {t("updateFailed")}
          </span>
          <button
            type="button"
            className="md-outline"
            data-testid="receipt-reload"
            onClick={() =>
              void run(async () => {
                await reload();
                flag(false);
              })
            }
          >
            <RefreshCw size={17} aria-hidden />
            {t("reload")}
          </button>
        </div>
      </div>
    );
  if (!notice && !queue.items.length) return null;
  return (
    <div className="md-layout">
      {notice && (
        <div role="status" className="md-scan" data-testid="receipt-decision-saved">
          <CheckCircle2 size={19} aria-hidden />
          {t("savedTime")} · <bdi>{notice.parcel}</bdi> ·{" "}
          <time dateTime={notice.due}>{date(notice.due, true)}</time>
        </div>
      )}
      {queue.items.map((item) => (
        <Decision
          key={item.scan}
          item={item}
          save={(v) => save(item, v)}
          locked={stale}
          show={show}
        />
      ))}
      {queue.more && <small>{t("more")}</small>}
    </div>
  );
}
