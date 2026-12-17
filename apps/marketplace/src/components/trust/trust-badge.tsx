import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { TRUST_CRITERION_LABELS, type PublicTrustBadge } from "@/lib/trust/domain";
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
  const [badge, setBadge] = useState<PublicTrustBadge | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchTrustBadge({ commerceSellerId, sellerId }).then((result) => {
      if (!cancelled) setBadge(result);
    });
    return () => {
      cancelled = true;
    };
  }, [commerceSellerId, sellerId]);

  if (!badge) return null;

  const expiry = badge.expiresAt ? new Date(badge.expiresAt).toLocaleDateString("nl-NL") : null;

  if (compact) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-xs font-bold text-white"
        title={`BORVAT trust badge — valid until ${expiry ?? ""}`}
        data-testid="borvat-trust-badge"
      >
        <ShieldCheck aria-hidden size={14} /> BORVAT Trust
      </span>
    );
  }

  return (
    <section
      aria-label="BORVAT trust badge"
      data-testid="borvat-trust-badge"
      className="rounded-2xl border border-emerald-600/40 bg-emerald-600/10 p-3 text-sm"
    >
      <p className="flex items-center gap-2 font-bold">
        <ShieldCheck aria-hidden size={18} /> BORVAT Trust
        {expiry && <span className="font-normal opacity-80">· valid until {expiry}</span>}
      </p>
      <ul className="mt-2 list-disc space-y-1 ps-5">
        {badge.criteria.map((criterion) => (
          <li key={criterion}>{TRUST_CRITERION_LABELS[criterion]}</li>
        ))}
      </ul>
      <p className="mt-2 opacity-80">
        Awarded by BORVAT after checking evidence for each criterion above. It expires or can be
        revoked when evidence lapses.
      </p>
    </section>
  );
}
