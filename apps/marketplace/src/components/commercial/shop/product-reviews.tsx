import { useId, useState } from "react";
import { MessageSquare, Star, PackageCheck } from "lucide-react";
import {
  feedbackContent,
  type Review,
  type ReviewArrival,
  type FeedbackOptions,
  type ReviewInput,
} from "../../../../../../packages/markets/reviews.mjs";
import { decisions } from "./product-messages";
import { useShop } from "./shop-context";
import { useShopDate, useShopCopy, useShopLanguage, useShopText } from "./i18n";
const labels = {
  pending: "Wacht op controle",
  published: "Gepubliceerd",
  removed: "Niet zichtbaar",
};

export function ProductRating({ productId }: { productId: string }) {
  const { reviews, route } = useShop(),
    copy = useShopCopy();
  const group = reviews[productId];
  if (!group?.count) return null;
  const average = (group.sum / group.count).toLocaleString(route.locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <span
      data-testid={"rating-" + productId}
      className="relative inline-flex items-center gap-1 text-[13px] font-bold"
    >
      <Star aria-hidden size={16} fill="#ffdd49" stroke="#755100" />
      <span className="sr-only">{copy("Productreviews")}</span>
      <bdi>{average} / 5</bdi>
      <span className="font-normal text-muted-foreground">({group.count})</span>
    </span>
  );
}
export function ProductReviews({ productId }: { productId: string }) {
  const { reviews } = useShop(),
    copy = useShopCopy(),
    t = useShopText(),
    date = useShopDate();
  const group = reviews[productId];
  if (!group?.count)
    return (
      <p className="bv-subtle" data-testid="product-no-reviews">
        <MessageSquare size={18} />
        {t.noReviews}
      </p>
    );
  return (
    <section className="mt-6 space-y-3 text-sm" data-testid="published-reviews">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>{copy("Productreviews")}</h2>
        <ProductRating productId={productId} />
      </div>
      <p className="text-muted-foreground">
        {copy(
          "Reviews zijn gekoppeld aan een testbestelling en worden gecontroleerd vóór publicatie.",
        )}
      </p>
      {group.count > group.latest.length && <p>{copy("Nieuwste vijf reviews")}</p>}
      {group.latest.map((review, i) => (
        <div key={i} className="space-y-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <bdi className="flex items-center gap-1 font-bold">
              <Star size={15} fill="#ffdd49" stroke="#755100" aria-hidden />
              {review.stars} / 5
            </bdi>
            <span className="font-bold text-success">{copy("Aankoop in de testwinkel")}</span>
            <time dateTime={review.submittedAt}>{date.format(new Date(review.submittedAt))}</time>
          </div>
          <p className="[overflow-wrap:anywhere]" dir="auto" lang={review.language}>
            {review.comment}
          </p>
        </div>
      ))}
    </section>
  );
}

type Line = { offerId: string; title: string; sellerName: string };
type Submit = (id: string, input: ReviewInput) => void | Promise<void>;
function ReviewDelivery({ arrival }: { arrival?: ReviewArrival }) {
  const date = useShopDate(),
    copy = useShopCopy();
  if (!arrival) return null;
  return (
    <div
      className="flex items-start gap-2 rounded-lg bg-surface p-2 text-xs [overflow-wrap:anywhere]"
      data-testid="review-arrival"
    >
      <PackageCheck aria-hidden size={16} className="shrink-0 text-success" />
      <div className="min-w-0">
        <p className="font-semibold">{copy("Bezorging geregistreerd in de testwinkel")}</p>
        <p className="mt-1">
          {copy("Pakket")}{" "}
          <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
            {arrival.parcel} / {arrival.parcels}
          </bdi>
          {" · "}
          <time dateTime={arrival.deliveredAt}>{date.format(new Date(arrival.deliveredAt))}</time>
        </p>
      </div>
    </div>
  );
}
function ReviewForm({
  line,
  submit,
  arrival,
}: {
  line: Line;
  submit: Submit;
  arrival?: ReviewArrival;
}) {
  const copy = useShopCopy(),
    language = useShopLanguage(),
    id = useId();
  const [stars, choose] = useState(0),
    [text, setText] = useState(""),
    [received, attest] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const hint = "Geef een score en schrijf 10 tot 500 tekens zonder contactgegevens of links.";
  const input = { received, stars, comment: text, language };
  return (
    <details
      className="mt-3 rounded-xl border border-border p-3 text-sm"
      data-testid={"rate-" + line.offerId}
    >
      <summary className="cursor-pointer font-bold text-primary">
        {copy("Artikel beoordelen")} · {copy(line.title)} · {copy(line.sellerName)}
      </summary>
      <form
        className="mt-4 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          if (!feedbackContent(input)) {
            setError(hint);
            return;
          }
          setError("");
          setBusy(true);
          try {
            await submit(line.offerId, input);
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Dit artikel kan nu niet worden beoordeeld.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <ReviewDelivery arrival={arrival} />
        <fieldset>
          <legend className="font-bold">{copy("Aantal sterren")}</legend>
          <div className="flex gap-0.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <label
                key={n}
                className="relative grid h-11 w-11 max-w-[19%] cursor-pointer place-items-center rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary"
              >
                <input
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  type="radio"
                  name={"score-" + id}
                  value={n}
                  checked={stars === n}
                  onChange={() => choose(n)}
                  required
                  aria-label={n + " / 5"}
                  data-testid={"star-" + n}
                />
                <Star
                  size={25}
                  fill={stars >= n ? "#ffdd49" : "white"}
                  stroke={stars >= n ? "#725200" : "#525666"}
                  aria-hidden
                />
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block font-bold">
          {copy("Jouw review")}
          <textarea
            className="mt-1 block w-full rounded-lg border border-input p-3 font-normal"
            dir="auto"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            required
            minLength={10}
            maxLength={500}
            aria-describedby={id}
            data-testid="review-comment"
          />
        </label>
        <p className="text-xs text-muted-foreground" id={id}>
          {copy(hint)}
        </p>
        <label className="flex items-start gap-2">
          <input
            className="mt-1 h-4 w-4 shrink-0"
            type="checkbox"
            checked={received}
            onChange={(e) => attest(e.target.checked)}
            required
            data-testid="review-received"
          />
          {copy("Ik bevestig de ontvangst van dit artikel in de simulatie.")}
        </label>
        {error && (
          <p role="alert" className="text-destructive">
            {copy(error)}
          </p>
        )}
        <button
          type="submit"
          className="brv-cta"
          disabled={busy || !received || !stars || text.trim().length < 10}
          data-testid="review-send"
        >
          {copy("Review indienen")}
        </button>
      </form>
    </details>
  );
}
export function SubmittedReview({ review }: { review: Review }) {
  const copy = useShopCopy();
  return (
    <div
      data-testid={"review-status-" + review.offerId}
      data-state={review.status}
      className="mt-2 space-y-1 rounded-xl bg-muted p-3 text-sm [overflow-wrap:anywhere]"
    >
      <p>
        <strong>{copy(review.title)}</strong> · <bdi>{review.stars}/5</bdi>
      </p>
      <ReviewDelivery arrival={review.arrival} />
      <p dir="auto" lang={review.language}>
        {review.comment}
      </p>
      <p role="status" className="font-bold text-primary">
        {copy(labels[review.status])}
        {review.reason && " · " + copy(decisions[review.reason])}
      </p>
    </div>
  );
}
export function BuyerReviews({
  options,
  lines,
  submit,
}: {
  options: FeedbackOptions;
  lines: Line[];
  submit: Submit;
}) {
  if (!options.eligible.length && !options.submitted.length) return null;
  return (
    <div className="mt-4">
      {lines
        .filter((l) => options.eligible.includes(l.offerId))
        .map((line) => (
          <ReviewForm
            key={line.offerId}
            line={line}
            arrival={
              options.arrivals && Object.hasOwn(options.arrivals, line.offerId)
                ? options.arrivals[line.offerId]
                : undefined
            }
            submit={submit}
          />
        ))}
      {options.submitted.map((review) => (
        <SubmittedReview key={review.id} review={review} />
      ))}
    </div>
  );
}
