import { useEffect, useMemo, useState } from "react";
import {
  applyInventorySnapshots,
  type InventoryOfferLike,
  type InventorySnapshot,
} from "@/lib/inventory/domain";
import { fetchInventorySnapshots } from "@/lib/inventory/repository";

/** Shared server inventory state for product, reel and cart surfaces. */
export function useInventorySnapshots(offerIds: string[]): InventorySnapshot[] {
  const key = useMemo(() => [...new Set(offerIds.filter(Boolean))].sort().join(","), [offerIds]);
  const [snapshots, setSnapshots] = useState<InventorySnapshot[]>([]);

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    fetchInventorySnapshots(ids)
      .then((items) => {
        if (!cancelled) setSnapshots(items);
      })
      .catch(() => {
        if (!cancelled) setSnapshots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return snapshots;
}

export function useInventoryOffers<T extends InventoryOfferLike>(offers: T[]): T[] {
  const snapshots = useInventorySnapshots(offers.map((offer) => offer.id));
  return useMemo(() => applyInventorySnapshots(offers, snapshots), [offers, snapshots]);
}
