import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { ApprovedOfferSnapshot } from "@/lib/reels/domain";
import { listOwnCommerceSellerIds, queueVipGeneration } from "@/lib/reels/repository";
import { vipIdempotencyKey } from "@/lib/reels/vip";

export function VipGenerateButton({
  product,
  commerceSellerId,
}: {
  product: Omit<ApprovedOfferSnapshot, "sellerId" | "commerceSellerId">;
  commerceSellerId: string;
}) {
  const [sellerId, setSellerId] = useState("");
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(1);
  useEffect(() => {
    void Promise.all([
      supabase.auth.getUser(),
      listOwnCommerceSellerIds().catch((): string[] => []),
    ]).then(([{ data }, ids]) => {
      setSellerId(data.user?.id ?? "");
      setOwn(ids.includes(commerceSellerId));
    });
  }, [commerceSellerId]);
  if (!sellerId || !own) return null;
  async function generate() {
    setBusy(true);
    try {
      await queueVipGeneration({
        product: { ...product, sellerId, commerceSellerId },
        idempotencyKey: vipIdempotencyKey(sellerId, product.offerId, attempt),
      });
      toast.success("VIP: 3 نسخ قيد الإنشاء وستذهب للمراجعة قبل النشر");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "VIP generation failed");
      setAttempt((a) => a);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      disabled={busy}
      onClick={generate}
      className="brv-cta"
      data-testid="vip-generate-reels"
    >
      {busy ? "…" : "إنشاء 3 ريلز VIP تلقائياً"}
    </button>
  );
}
