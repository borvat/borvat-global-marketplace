import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  VIP_PLANS,
  batchesPerMonth,
  formatPlanPrice,
  vipUsage,
  type VipUsage,
} from "@/lib/vip/plans";

export const Route = createFileRoute("/_authenticated/seller/vip")({
  head: () => ({ meta: [{ title: "BORVAT VIP — Seller packages" }] }),
  component: SellerVipPage,
});

function SellerVipPage() {
  const [usage, setUsage] = useState<VipUsage | null>(null);

  useEffect(() => {
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        setUsage(vipUsage(null));
        return;
      }
      // Own entitlement only (RLS select-own); no other seller's row is read.
      const { data } = await supabase
        .from("seller_reel_entitlements")
        .select(
          "plan_code,tier,monthly_generation_limit,generations_used_this_month,active,current_period_end",
        )
        .eq("seller_id", auth.user.id)
        .maybeSingle();
      setUsage(vipUsage(data));
    })().catch(() => setUsage(vipUsage(null)));
  }, []);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <h1 className="text-2xl font-bold">باقات BORVAT VIP</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        الأسعار المعروضة افتراضية للمراجعة (غير مثبت) والاشتراك غير مفعّل بعد؛ ما في دفع أو تجديد
        تلقائي حالياً.
      </p>

      {usage ? (
        <section aria-label="باقتك الحالية" className="mt-5 rounded-xl border p-4">
          <h2 className="font-semibold">باقتك الحالية</h2>
          <p className="mt-1 text-sm">
            {usage.planCode} — استخدمت {usage.used} من {usage.limit} توليداً هالشهر، باقي{" "}
            {usage.remaining} ({usage.remainingBatches} دفعة)
            {usage.expired ? " — الفترة منتهية" : ""}
            {usage.periodEnd ? ` — نهاية الفترة ${usage.periodEnd.slice(0, 10)}` : ""}
          </p>
          {usage.limit > 0 ? (
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={usage.used}
              aria-valuemin={0}
              aria-valuemax={usage.limit}
            >
              <div
                className="h-full bg-primary"
                style={{ width: `${Math.min(100, (usage.used / usage.limit) * 100)}%` }}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {VIP_PLANS.map((plan) => {
          const current = usage?.planCode === plan.code;
          return (
            <section
              key={plan.code}
              aria-label={plan.displayName}
              className={`rounded-xl border p-4 ${current ? "border-primary" : ""}`}
            >
              <h2 className="text-lg font-bold">{plan.displayName}</h2>
              <p className="mt-1 text-2xl font-bold">
                {formatPlanPrice(plan)}
                <span className="text-sm font-normal text-muted-foreground"> / شهر</span>
              </p>
              <p className="text-xs text-muted-foreground">سعر افتراضي للعرض فقط — غير مثبت</p>
              <p className="mt-3 text-sm font-medium">
                {plan.monthlyGenerationLimit === 0
                  ? "بدون توليد تلقائي"
                  : `${plan.monthlyGenerationLimit} توليداً شهرياً (${batchesPerMonth(plan)} دفعة × 3 نسخ)`}
              </p>
              <ul className="mt-3 list-disc space-y-1 ps-5 text-sm">
                {plan.benefits.map((benefit) => (
                  <li key={benefit}>{benefit}</li>
                ))}
              </ul>
              <button
                type="button"
                disabled
                className="mt-4 w-full rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
              >
                {current ? "باقتك الحالية" : "الاشتراك غير مفعّل بعد"}
              </button>
            </section>
          );
        })}
      </div>
    </main>
  );
}
