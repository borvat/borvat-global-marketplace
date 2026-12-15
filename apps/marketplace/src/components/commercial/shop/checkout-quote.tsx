import type { useCheckoutQuote } from "./use-checkout-quote";
import { CheckCircle2 } from "lucide-react";
import { useShopDate, useShopCopy, useShopText } from "./i18n";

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
