import { useState } from "react";
import type { CommercialDemoAdapter } from "../../../lib/commercial/demo-adapter";
import type { ComparisonPick } from "../../../lib/commercial/comparison";
import { useShop } from "./shop-context";

type Selection = { scope: string; picks: ComparisonPick[] };
// The original router remounts the page when following a product link.
// Keep only exact, explicitly checked offers for the lifetime of this tab's
// adapter. No selection is stored on disk, in URLs or in the server session.
const latest = new WeakMap<CommercialDemoAdapter, Selection>();

export function useComparison() {
  const { adapter, route } = useShop();
  const scope = JSON.stringify([
    route.country,
    route.merchant,
    route.saved,
    route.gift,
    route.withDelivery,
    route.inStock,
    route.minPrice,
    route.maxPrice,
  ]);
  const [state, set] = useState(() => latest.get(adapter));
  const [open, show] = useState(false);
  const change = (picks: ComparisonPick[]) => {
    const next = { scope, picks };
    if (!picks.length) latest.delete(adapter);
    else latest.set(adapter, next);
    set(next);
    if (picks.length < 2) show(false);
  };
  return {
    picks: state?.scope === scope ? state.picks : [],
    change,
    open: open && state?.scope === scope,
    show,
  };
}
