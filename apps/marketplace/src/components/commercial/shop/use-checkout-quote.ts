import { useEffect, useMemo, useState } from "react";
import {
  cartLines,
  priceAgreement,
  type PriceAgreement,
  type ServerQuote,
} from "../../../lib/commercial/basket";
import { rateForLines, type ShippingMethodId } from "../../../lib/commercial/shop-pricing";
import { deliveryProfile } from "../../../../../../packages/markets/delivery-rates.mjs";
import { useShop } from "./shop-context";
import { useBundleTiers } from "../../bundles/use-bundle-tiers";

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
  const bundles = useBundleTiers(snapshot.cart.map((line) => line.offerId));
  const selection = useMemo(() => {
    const lines = cartLines(snapshot, country, checkoutSeller, bundles);
    const split =
      snapshot.checkoutPolicy === "separate" &&
      new Set(lines.map((l) => l.offer?.sellerId)).size > 1;
    const blocked = lines.some((l) => l.issue) || !!snapshot.connectionError;
    const rate = rateForLines(lines, country);
    const service = method === "express" && !deliveryProfile(rate).express ? "standaard" : method;
    const agreement =
      adapter.previewQuote && snapshot.restored && lines.length && !split && !blocked
        ? priceAgreement(lines, service, country, snapshot.checkoutPolicy)
        : null;
    return { lines, split, blocked, agreement, service, rate };
  }, [snapshot, country, checkoutSeller, method, adapter, bundles]);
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
