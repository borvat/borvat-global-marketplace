import { useState } from "react";
import type { ApprovedProductSnapshot, VipEntitlement } from "@/lib/reels/domain";
import { buildVipGenerationPlan, type GeneratedReelDraft } from "@/lib/reels/generation";

export function VipGenerateReelsButton({
  actorSellerId,
  product,
  entitlement,
  onPlan,
}: {
  actorSellerId: string;
  product: ApprovedProductSnapshot;
  entitlement: VipEntitlement | null;
  onPlan: (drafts: GeneratedReelDraft[]) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const drafts = buildVipGenerationPlan({ actorSellerId, product, entitlement });
      await onPlan(drafts);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "generation_failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={busy}
        onClick={generate}
        className="rounded-xl bg-brand px-4 py-3 font-bold text-brand-foreground disabled:opacity-50"
      >
        {busy ? "…" : "إنشاء ريلز تلقائي"}
      </button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
