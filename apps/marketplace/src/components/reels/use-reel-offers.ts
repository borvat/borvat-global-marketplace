import { useEffect, useState } from "react";
import type { ProductReel } from "@/lib/reels/domain";
import { eligibleReel } from "@/lib/reels/availability";
import { useInventorySnapshots } from "@/components/inventory/use-inventory";

/** All visible cards share one read. Refresh on return to a tab and again
 * after a minute. Their destination performs an independent, fresh check. */
export function useReelOffers(reels: ProductReel[]) {
  const [tick, advance] = useState(0);
  const [hidden, hide] = useState(false);
  const hasItems = reels.length > 0;
  const [, expire] = useState(0);
  const now = Date.now();
  const expiresAt = reels.reduce((next, reel) => {
    const end = reel.mediaValidUntil ?? 0;
    return end > now ? Math.min(next, end) : next;
  }, Infinity);
  useEffect(() => {
    if (!Number.isFinite(expiresAt)) return;
    const timer = window.setTimeout(
      () => expire((t) => t + 1),
      Math.max(1, expiresAt - Date.now() + 1),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  useEffect(() => {
    if (!hasItems) return;
    function refresh() {
      if (!document.hidden) advance((i) => i + 1);
    }
    function onVisibility() {
      hide(document.hidden);
      refresh();
    }
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hasItems]);
  const resolution = useInventorySnapshots(hidden ? [] : reels.map((item) => item.offerId), tick);
  const visible = hidden
    ? []
    : reels.filter(
        (item) =>
          item.mediaUrl && (item.mediaValidUntil ?? 0) > now && eligibleReel(item, resolution),
      );
  return { resolution, visible };
}
