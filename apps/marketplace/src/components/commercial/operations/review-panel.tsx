import { useState } from "react";
import type {
  Decision,
  ModerationQueue,
  Review,
} from "../../../../../../packages/markets/reviews.mjs";
import { useShopCopy, useShopDate } from "../shop/i18n";
import { decisions } from "../shop/product-messages";
import { SubmittedReview } from "../shop/product-reviews";
type Props = {
  queue: ModerationQueue;
  busy?: boolean;
  page?: (n: number) => void;
  decide: (review: Review, decision: Decision) => Promise<void> | void;
};
function ReviewDecision({
  review,
  decide,
  busy,
}: Pick<Props, "decide" | "busy"> & { review: Review }) {
  const copy = useShopCopy(),
    date = useShopDate();
  const [decision, select] = useState<Decision | "">("");
  return (
    <article
      className="min-w-0 rounded-xl border border-border bg-white p-3 text-sm"
      data-testid={"moderate-" + review.offerId}
    >
      <time dateTime={review.submittedAt}>{date.format(new Date(review.submittedAt))}</time>
      <SubmittedReview review={review} />
      {review.status !== "removed" && (
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (decision && !busy) void decide(review, decision);
          }}
        >
          <label className="min-w-0 flex-1 basis-64 font-bold">
            {copy("Beslissing over de review")}
            <select
              data-testid="review-decision"
              className="mt-1 block h-11 w-full rounded-md border border-input bg-white px-2 font-normal"
              required
              value={decision}
              onChange={(e) => select(e.target.value as Decision)}
            >
              <option value="" disabled>
                —
              </option>
              {Object.entries(decisions).map(([k, label]) =>
                k === "publish" && review.status !== "pending" ? null : (
                  <option key={k} value={k}>
                    {copy(label)}
                  </option>
                ),
              )}
            </select>
          </label>
          <button
            type="submit"
            data-testid="review-apply"
            className="brv-cta-quiet"
            disabled={!decision || busy}
          >
            {copy("Beslissing opslaan")}
          </button>
        </form>
      )}
    </article>
  );
}
export function ReviewPanel({ queue, decide, page, busy }: Props) {
  const copy = useShopCopy();
  if (!queue.total) return null;
  return (
    <details className="op-panel" data-testid="moderation-panel">
      <summary className="cursor-pointer py-1 text-lg font-bold">
        {copy("Reviews controleren")} · {queue.pending}
      </summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {queue.items.map((item) => (
          <ReviewDecision key={item.id + item.status} review={item} decide={decide} busy={busy} />
        ))}
      </div>
      {page && queue.pages > 1 && (
        <div className="op-tools">
          <button
            className="brv-cta-quiet"
            type="button"
            disabled={busy || queue.page === 1}
            onClick={() => page(queue.page - 1)}
          >
            {copy("Vorige")}
          </button>
          <span>
            {queue.page} / {queue.pages}
          </span>
          <button
            className="brv-cta-quiet"
            type="button"
            disabled={busy || queue.page === queue.pages}
            onClick={() => page(queue.page + 1)}
          >
            {copy("Volgende")}
          </button>
        </div>
      )}
    </details>
  );
}
