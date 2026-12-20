import { useEffect, useState } from "react";
import type { ProductReel } from "@/lib/reels/domain";
import { playbackTime, playable, delayUntil } from "@/lib/reels/playback-window";
import { eligibleReel } from "@/lib/reels/availability";
import { useInventorySnapshots } from "@/components/inventory/use-inventory";

/** All visible cards share one read. Refresh on return to a tab and again
 * after a minute. Their destination performs an independent, fresh check. */
export function useReelOffers(reels: ProductReel[]) {
  const [tick, advance] = useState(0);
  const [hidden, hide] = useState(false);
  const hasItems = reels.length > 0;
  const [, expire] = useState(0);
  const now = playbackTime();
  const active = reels.filter((r) => r.mediaUrl && playable(r, now));
  const wall = active.reduce((deadline, r) => Math.min(deadline, r.mediaValidUntil!), Infinity);
  const elapsed = active.reduce(
    (deadline, r) => Math.min(deadline, r.mediaElapsedUntil!),
    Infinity,
  );
  useEffect(() => {
    if (!Number.isFinite(wall) || !Number.isFinite(elapsed)) return;
    let timer: number;
    function check() {
      const remaining = delayUntil(
        { mediaValidUntil: wall, mediaElapsedUntil: elapsed },
        playbackTime(),
      );
      // An early callback must rearm itself even if the React dependency
      // values have not changed. A delayed response must not extend playback.
      if (remaining > 0) timer = window.setTimeout(check, Math.ceil(remaining));
      else expire((t) => t + 1);
    }
    check();
    return () => window.clearTimeout(timer);
  }, [wall, elapsed]);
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
  const visible = hidden ? [] : active.filter((item) => eligibleReel(item, resolution));
  return { resolution, visible };
}
