import { useEffect, useMemo, useState } from "react";
import {
  applyInventorySnapshots,
  type InventoryOfferLike,
  type InventoryResolution,
} from "@/lib/inventory/domain";
import { fetchInventorySnapshots } from "@/lib/inventory/repository";

/** Shared server inventory state for product, reel and cart surfaces. */
export function useInventorySnapshots(offerIds: string[], refreshKey = 0): InventoryResolution {
  const key = useMemo(
    () => JSON.stringify([...new Set(offerIds.filter(Boolean))].sort()),
    [offerIds],
  );
  const [resolution, setResolution] = useState<InventoryResolution>({
    status: "loading",
    requestedOfferIds: [],
    snapshots: [],
  });

  useEffect(() => {
    let cancelled = false;
    const ids: string[] = JSON.parse(key);
    // Keep an already playing video mounted during a periodic check of
    // exactly the same offers. A different selection never reuses it.
    setResolution((old) =>
      old.status === "loaded" && JSON.stringify(old.requestedOfferIds) === key
        ? old
        : { status: "loading", requestedOfferIds: ids, snapshots: [] },
    );
    const timer = window.setTimeout(() => {
      cancelled = true;
      setResolution({ status: "unavailable", requestedOfferIds: ids, snapshots: [] });
    }, 10000);
    fetchInventorySnapshots(ids)
      .then((items) => {
        if (!cancelled) setResolution(items);
      })
      .catch(() => {
        if (!cancelled)
          setResolution({ status: "unavailable", requestedOfferIds: ids, snapshots: [] });
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, refreshKey]);

  if (JSON.stringify(resolution.requestedOfferIds) !== key)
    return { status: "loading", requestedOfferIds: JSON.parse(key), snapshots: [] };
  return resolution;
}

export function useInventoryOffers<T extends InventoryOfferLike>(offers: T[]): T[] {
  const resolution = useInventorySnapshots(offers.map((offer) => offer.id));
  return useMemo(() => applyInventorySnapshots(offers, resolution), [offers, resolution]);
}
