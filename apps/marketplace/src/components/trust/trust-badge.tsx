import { useStoreMarket } from "@/hooks/use-store-market";
import { trustLabels } from "@/lib/catalog/store-trust";
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { scopedBadge, validBadgeScope, type PublicTrustBadge } from "@/lib/trust/domain";
import { fetchTrustBadge } from "@/lib/trust/repository";

/**
 * BORVAT trust badge. Rendered only when the server-owned decision is
 * active and unexpired; otherwise renders nothing (no unproven claims).
 */
export function TrustBadge({
  commerceSellerId,
  sellerId,
  compact = false,
}: {
  commerceSellerId?: string;
  sellerId?: string;
  compact?: boolean;
}) {
  const market = useStoreMarket(),
    ui = trustLabels[market.language];

  const [badge, setBadge] = useState<PublicTrustBadge | null>(null);

  useEffect(() => {
    const scope = { commerceSellerId, sellerId };
    setBadge(null);
    if (!validBadgeScope(scope)) return;
    let revision = 0;
    let timer: number | undefined;
    function check() {
      window.clearTimeout(timer);
      const request = ++revision;
      setBadge(null);
      if (document.hidden) return;
      void fetchTrustBadge(scope).then((result) => {
        if (request !== revision || !scopedBadge(result, scope)) return;
        setBadge(result);
        // A revocation is visible on the next read. Hide at the exact
        // expiry even without navigation, and re-check when returning.
        timer = window.setTimeout(
          check,
          Math.min(60000, Date.parse(result.expiresAt!) - Date.now()),
        );
      });
    }
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      ++revision;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [commerceSellerId, sellerId]);

  if (!scopedBadge(badge, { commerceSellerId, sellerId })) return null;

  const expiry = new Intl.DateTimeFormat(market.locale, {
    timeZone: "Europe/Amsterdam",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(badge.expiresAt!));

  if (compact) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-emerald-800 px-2 py-0.5 text-xs font-bold text-white"
        title={`BORVAT Trust · ${ui.until} ${expiry} (Amsterdam)`}
        data-testid="borvat-trust-badge"
      >
        <ShieldCheck aria-hidden size={14} /> BORVAT Trust
      </span>
    );
  }

  return (
    <section
      aria-label="BORVAT Trust"
      data-testid="borvat-trust-badge"
      className="rounded-2xl border border-emerald-600/40 bg-emerald-600/10 p-3 text-sm"
    >
      <p className="flex items-center gap-2 font-bold">
        <ShieldCheck aria-hidden size={18} /> BORVAT Trust
        <span className="font-normal">
          · {ui.until} {expiry} (Amsterdam)
        </span>
      </p>
      <ul className="mt-2 list-disc space-y-1 ps-5">
        {badge.criteria.map((criterion) => (
          <li key={criterion}>{ui[criterion]}</li>
        ))}
      </ul>
      <p className="mt-2 opacity-80">{ui.checked}</p>
    </section>
  );
}
