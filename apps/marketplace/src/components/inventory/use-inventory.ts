import { useEffect, useMemo, useState } from "react";
import {
  applyInventorySnapshots,
  type InventoryOfferLike,
  type InventoryResolution,
} from "@/lib/inventory/domain";
import { fetchInventorySnapshots } from "@/lib/inventory/repository";

/** Shared server inventory state for product, reel and cart surfaces. */
export function useInventorySnapshots(offerIds: string[], refreshKey = 0): InventoryResolution {
  const key = useMemo(() => [...new Set(offerIds.filter(Boolean))].sort().join(","), [offerIds]);
  const [resolution, setResolution] = useState<InventoryResolution>({
    status: "loading",
    requestedOfferIds: [],
    snapshots: [],
  });

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    setResolution({ status: "loading", requestedOfferIds: ids, snapshots: [] });
    fetchInventorySnapshots(ids)
      .then((items) => {
        if (!cancelled) setResolution(items);
      })
      .catch(() => {
        if (!cancelled)
          setResolution({ status: "unavailable", requestedOfferIds: ids, snapshots: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [key, refreshKey]);

  return resolution;
}

export function useInventoryOffers<T extends InventoryOfferLike>(offers: T[]): T[] {
  const resolution = useInventorySnapshots(offers.map((offer) => offer.id));
  return useMemo(() => applyInventorySnapshots(offers, resolution), [offers, resolution]);
}
