import { useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import {
  cartLines,
  priceAgreement,
  type PriceAgreement,
  type ServerQuote,
} from "../../../lib/commercial/basket";
import type { ShippingMethodId } from "../../../lib/commercial/shop-pricing";
import { useShop } from "./shop-context";
import { useShopDate, useShopCopy, useShopText } from "./i18n";

type Result = { agreement: PriceAgreement; quote?: ServerQuote; error?: string };
/** A new destination, method, cart or refreshed catalogue invalidates the displayed quote immediately.
 * Only offer IDs, counts, method and destination are sent. The address stays in the form. */
export function useCheckoutQuote(method: ShippingMethodId) {
  const {
    snapshot,
    route: { country, checkoutSeller },
    adapter,
  } = useShop();
  const [result, setResult] = useState<Result | null>(null);
  const [revision, setRevision] = useState(0);
  const selection = useMemo(() => {
    const lines = cartLines(snapshot, country, checkoutSeller);
    const split =
      snapshot.checkoutPolicy === "separate" &&
      new Set(lines.map((l) => l.offer?.sellerId)).size > 1;
    const blocked = lines.some((l) => l.issue) || !!snapshot.connectionError;
    const agreement =
      adapter.previewQuote && snapshot.restored && lines.length && !split && !blocked
        ? priceAgreement(lines, method, country, snapshot.checkoutPolicy)
        : null;
    return { lines, split, blocked, agreement };
  }, [snapshot, country, checkoutSeller, method, adapter]);
  const { agreement } = selection;
  useEffect(() => {
    if (!agreement || !adapter.previewQuote) return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout>;
    const expired = () =>
      setResult({ agreement, error: "Je prijsopgave is verlopen. Controleer je mandje opnieuw." });
    void adapter
      .previewQuote(agreement)
      .then((quote) => {
        if (!active) return;
        const remaining = quote.expiresAt - Date.now();
        if (remaining <= 0) {
          expired();
          return;
        }
        setResult({ agreement, quote });
        timeout = setTimeout(expired, Math.min(remaining, 300_000));
      })
      .catch((error: unknown) => {
        if (active)
          setResult({
            agreement,
            error:
              error instanceof Error
                ? error.message
                : "De testbestelling kon niet worden geplaatst.",
          });
      });
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [adapter, agreement, revision]);
  const current = result && result.agreement === agreement ? result : null;
  const retry = async () => {
    setResult(null);
    if (adapter.refresh) await adapter.refresh();
    else setRevision((v) => v + 1);
  };
  return {
    ...selection,
    quote: current?.quote,
    error: current?.error,
    retry,
    waiting: !!adapter.placeServerOrder && !current?.quote,
  };
}

export function QuoteNotice({ offer }: { offer: ReturnType<typeof useCheckoutQuote> }) {
  const copy = useShopCopy(),
    t = useShopText(),
    date = useShopDate();
  if (!offer.agreement) return null;
  if (offer.error)
    return (
      <div
        role="alert"
        data-testid="quote-error"
        className="space-y-2 rounded-lg border border-destructive p-3 text-sm text-destructive"
      >
        <p>{copy(offer.error)}</p>
        <button
          type="button"
          className="bv-link"
          data-testid="quote-retry"
          onClick={() => void offer.retry()}
        >
          {t.retry}
        </button>
      </div>
    );
  const quote = offer.quote;
  if (!quote)
    return (
      <p role="status" data-testid="quote-pending" className="text-sm">
        {copy("Prijs en beschikbaarheid worden gecontroleerd…")}
      </p>
    );
  return (
    <div
      data-testid="quote-ready"
      data-method={quote.shippingMethod}
      data-country={quote.country}
      role="status"
      className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-[13px] text-emerald-950"
    >
      <CheckCircle2 size={17} aria-hidden className="mt-0.5 shrink-0" />
      <div>
        <strong>
          {copy("Prijs gecontroleerd tot")}{" "}
          <time dateTime={new Date(quote.expiresAt).toISOString()}>
            {date.format(new Date(quote.expiresAt))}
          </time>
        </strong>
        <p className="mt-1">{copy("De voorraad wordt pas gereserveerd na je bestelling.")}</p>
      </div>
    </div>
  );
}
