import { useEffect, useMemo, useState } from "react";
import type { BundleResolution } from "@/lib/bundles/domain";
import { fetchQuantityTiers } from "@/lib/bundles/repository";

/** Server quantity tiers for cart/product surfaces; loading/unavailable never discounts. */
export function useBundleTiers(offerIds: string[]): BundleResolution {
  const key = useMemo(() => [...new Set(offerIds.filter(Boolean))].sort().join(","), [offerIds]);
  const [resolution, setResolution] = useState<BundleResolution>({
    status: "loading",
    requestedOfferIds: [],
    tiers: [],
  });

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    setResolution({ status: "loading", requestedOfferIds: ids, tiers: [] });
    fetchQuantityTiers(ids)
      .then((items) => {
        if (!cancelled) setResolution(items);
      })
      .catch(() => {
        if (!cancelled) setResolution({ status: "unavailable", requestedOfferIds: ids, tiers: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return resolution;
}
