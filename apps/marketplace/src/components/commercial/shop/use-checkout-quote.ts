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
    const rate = rateForLines(lines, country);
    const service = method === "express" && !deliveryProfile(rate).express ? "standaard" : method;
    const agreement =
      adapter.previewQuote && snapshot.restored && lines.length && !split && !blocked
        ? priceAgreement(lines, service, country, snapshot.checkoutPolicy)
        : null;
    return { lines, split, blocked, agreement, service, rate };
  }, [snapshot, country, checkoutSeller, method, adapter]);
  const { agreement } = selection;
  useEffect(() => {
    if (!agreement || !adapter.previewQuote) return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let deadline: number | undefined;
    const expired = () =>
      setResult({ agreement, error: "Je prijsopgave is verlopen. Controleer je mandje opnieuw." });
    const checkDeadline = () => {
      if (!active || deadline === undefined) return;
      clearTimeout(timeout);
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        deadline = undefined;
        expired();
      } else {
        timeout = setTimeout(checkDeadline, Math.min(remaining, 300_000));
      }
    };
    // Background tabs and restored pages may resume before their timers.
    document.addEventListener("visibilitychange", checkDeadline);
    window.addEventListener("focus", checkDeadline);
    window.addEventListener("pageshow", checkDeadline);
    void adapter
      .previewQuote(agreement)
      .then((quote) => {
        if (!active) return;
        deadline = quote.expiresAt;
        if (deadline > Date.now()) setResult({ agreement, quote });
        checkDeadline();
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
      document.removeEventListener("visibilitychange", checkDeadline);
      window.removeEventListener("focus", checkDeadline);
      window.removeEventListener("pageshow", checkDeadline);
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
