import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SponsoredLabel } from "@/components/ads/sponsored-label";
import { supabase } from "@/integrations/supabase/client";
import { AD_RANKING_WEIGHTS, scoreAdCandidate, type AdScore } from "@/lib/ads/ranking";

export const Route = createFileRoute("/_authenticated/seller/advertising")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Transparent internal ads — BORVAT Seller" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SellerAdvertising,
});

interface CampaignRow {
  id: string;
  product_id: string;
  offer_id: string;
  daily_budget_cents: number;
  status: string;
  created_at: string;
}

function SellerAdvertising() {
  const [campaigns, setCampaigns] = useState<CampaignRow[] | null>(null);
  const [score, setScore] = useState<AdScore | null>(null);

  useEffect(() => {
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        setCampaigns([]);
        return;
      }
      // Own campaigns and own server metrics only (RLS select-own).
      const [{ data: rows }, { data: metrics }] = await Promise.all([
        supabase
          .from("seller_ad_campaigns")
          .select("id,product_id,offer_id,daily_budget_cents,status,created_at")
          .eq("seller_id", auth.user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("seller_ad_quality_metrics")
          .select("rating_average,review_count,delivered_orders,returned_orders,source")
          .eq("seller_id", auth.user.id)
          .maybeSingle(),
      ]);
      const own = (rows ?? []) as CampaignRow[];
      setCampaigns(own);
      const first = own[0];
      setScore(
        first
          ? scoreAdCandidate({
              campaignId: first.id,
              offerId: first.offer_id,
              status: first.status as never,
              offerState: "published",
              availableQuantity: 1,
              dailyBudgetCents: first.daily_budget_cents,
              metrics: metrics
                ? {
                    ratingAverage: metrics.rating_average,
                    reviewCount: metrics.review_count,
                    deliveredOrders: metrics.delivered_orders,
                    returnedOrders: metrics.returned_orders,
                    source: metrics.source,
                  }
                : null,
            })
          : null,
      );
    })().catch(() => setCampaigns([]));
  }, []);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold">إعلانات BORVAT الداخلية الشفافة</h1>
        <SponsoredLabel />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        كل موضع إعلاني موسوم «Sponsored · ممول». الترتيب مو بالصرف وحده: الجودة{" "}
        {AD_RANKING_WEIGHTS.quality}، المبيعات المسلّمة {AD_RANKING_WEIGHTS.sales}، قلة الإرجاع{" "}
        {AD_RANKING_WEIGHTS.returns}، والميزانية {AD_RANKING_WEIGHTS.budget} كحد أقصى من 100.
        الميزانية المعروضة سقف للعرض فقط؛ الإطلاق والصرف غير مفعّلين، وما في دفع حالياً.
      </p>

      <section aria-label="معاينة الترتيب" className="mt-5 rounded-xl border p-4">
        <h2 className="font-semibold">كيف بينحسب الترتيب؟</h2>
        <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
          <li>التقييم من مشتريات موثقة وبـ5 مراجعات على الأقل، وإلا «غير مثبت» ونقاطه صفر.</li>
          <li>المبيعات والإرجاع من أحداث خادم وبـ10 طلبات مسلّمة على الأقل.</li>
          <li>زيادة الميزانية ما بتقدر تتجاوز 10 نقاط، فما بتغطي ضعف الجودة أو كثرة الإرجاع.</li>
          <li>العرض غير المنشور أو النافد ما بيظهر، حتى لو الحملة معتمدة وموقوفة.</li>
        </ul>
        {score ? (
          <p className="mt-3 text-sm">
            معاينة حملتك الأحدث: المجموع {score.total}/100 — جودة {score.components.quality}، مبيعات{" "}
            {score.components.sales}، إرجاع {score.components.returns}، ميزانية{" "}
            {score.components.budget}.
            {score.unproven.length > 0 ? " بعض العوامل غير مثبت بعد." : ""}
          </p>
        ) : null}
      </section>

      <section aria-label="حملاتي" className="mt-5">
        <h2 className="font-semibold">حملاتي</h2>
        {campaigns === null ? (
          <p className="mt-2 text-sm text-muted-foreground">عم نحمّل…</p>
        ) : campaigns.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            ما في حملات بعد. إنشاء الحملة وإطلاقها غير مفعّلين بهالمرحلة.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {campaigns.map((campaign) => (
              <li key={campaign.id} className="rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{campaign.product_id}</span>
                  <SponsoredLabel />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  العرض {campaign.offer_id} · الحالة {campaign.status} · سقف ميزانية يومي للعرض فقط
                  €{(campaign.daily_budget_cents / 100).toFixed(2)}
                </p>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          disabled
          className="mt-4 w-full rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground sm:w-auto"
        >
          إطلاق الإعلانات غير مفعّل بعد
        </button>
      </section>
    </main>
  );
}
