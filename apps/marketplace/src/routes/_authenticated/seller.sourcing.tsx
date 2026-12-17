import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { estimateSourcingLot, formatEuroCents } from "@/lib/sourcing/estimate";

export const Route = createFileRoute("/_authenticated/seller/sourcing")({
  head: () => ({ meta: [{ title: "BORVAT Sourcing — Ready stock" }] }),
  component: SellerSourcingPage,
});

interface LotRow {
  id: string;
  supplier_code: string;
  title: string;
  category: string;
  country_origin: string;
  warehouse_country: string;
  ready_stock_quantity: number;
  moq: number;
  unit_price_cents: number;
  incoterm: string | null;
  lead_time_days: number | null;
  valid_until: string | null;
  freight_cents_per_unit: number | null;
  duty_cents_per_unit: number | null;
  insurance_cents_per_unit: number | null;
  handling_cents_per_unit: number | null;
  warehousing_cents_per_unit: number | null;
  platform_fee_cents_per_unit: number | null;
  payment_fee_cents_per_unit: number | null;
  target_sale_price_cents: number | null;
  cost_source: string | null;
  evidence_verified_count: number;
  evidence_total_count: number;
  certificate_status: string;
  certificate_expires_at: string | null;
}

function SellerSourcingPage() {
  const [lots, setLots] = useState<LotRow[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        setLots([]);
        return;
      }
      // Approved anonymised lots only; supplier identity/contact and
      // evidence references never reach the seller client.
      const { data, error } = await supabase
        .from("sourcing_lots_seller")
        .select(
          "id,supplier_code,title,category,country_origin,warehouse_country,ready_stock_quantity,moq,unit_price_cents,incoterm,lead_time_days,valid_until,freight_cents_per_unit,duty_cents_per_unit,insurance_cents_per_unit,handling_cents_per_unit,warehousing_cents_per_unit,platform_fee_cents_per_unit,payment_fee_cents_per_unit,target_sale_price_cents,cost_source,evidence_verified_count,evidence_total_count,certificate_status,certificate_expires_at",
        )
        .order("title");
      if (error) {
        setUnavailable(true);
        setLots([]);
        return;
      }
      setLots((data ?? []) as LotRow[]);
    })().catch(() => {
      setUnavailable(true);
      setLots([]);
    });
  }, []);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <h1 className="text-2xl font-bold">توريد BORVAT — مخزون جاهز</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        لوطات معتمدة للمراجعة فقط. تكلفة الوصول والربحية تقدير، وأي مدخل ناقص بيظهر «غير مثبت» بدل
        افتراضه صفر. ما في تواصل مباشر مع المورد ولا طلب أو دفع من هالصفحة.
      </p>

      {lots === null ? (
        <p className="mt-6 text-sm text-muted-foreground">عم نحمّل اللوطات…</p>
      ) : unavailable ? (
        <p className="mt-6 rounded-xl border p-4 text-sm">
          قسم التوريد غير متاح حالياً — غير مثبت حتى يكتمل إعداد الخادم.
        </p>
      ) : lots.length === 0 ? (
        <p className="mt-6 rounded-xl border p-4 text-sm">ما في لوطات جاهزة معتمدة حالياً.</p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {lots.map((lot) => {
            const estimate = estimateSourcingLot({
              unitPriceCents: lot.unit_price_cents,
              freightCentsPerUnit: lot.freight_cents_per_unit,
              dutyCentsPerUnit: lot.duty_cents_per_unit,
              insuranceCentsPerUnit: lot.insurance_cents_per_unit,
              handlingCentsPerUnit: lot.handling_cents_per_unit,
              warehousingCentsPerUnit: lot.warehousing_cents_per_unit,
              platformFeeCentsPerUnit: lot.platform_fee_cents_per_unit,
              paymentFeeCentsPerUnit: lot.payment_fee_cents_per_unit,
              targetSalePriceCents: lot.target_sale_price_cents,
              moq: lot.moq,
              readyStockQuantity: lot.ready_stock_quantity,
              certificateStatus: lot.certificate_status,
              evidenceVerifiedCount: lot.evidence_verified_count,
              evidenceTotalCount: lot.evidence_total_count,
            });
            return (
              <section key={lot.id} aria-label={lot.title} className="rounded-xl border p-4">
                <p className="text-xs text-muted-foreground">
                  {lot.supplier_code} · {lot.category}
                </p>
                <h2 className="mt-1 text-lg font-bold">{lot.title}</h2>
                <dl className="mt-3 space-y-1 text-sm">
                  <div>المخزون الجاهز: {lot.ready_stock_quantity}</div>
                  <div>الحد الأدنى MOQ: {lot.moq}</div>
                  <div>سعر الوحدة: {formatEuroCents(lot.unit_price_cents)}</div>
                  <div>
                    المنشأ {lot.country_origin} · المستودع {lot.warehouse_country}
                    {lot.incoterm ? ` · ${lot.incoterm}` : ""}
                  </div>
                  <div>
                    الشهادة: {lot.certificate_status === "verified" ? "موثقة" : "غير مثبت"}
                    {lot.certificate_expires_at
                      ? ` حتى ${lot.certificate_expires_at.slice(0, 10)}`
                      : ""}
                  </div>
                  <div>
                    الأدلة الموثقة: {lot.evidence_verified_count}/{lot.evidence_total_count}
                  </div>
                  <div>تكلفة الوصول التقديرية: {formatEuroCents(estimate.landedCostCents)}</div>
                  <div>
                    الربح التقديري للوحدة:{" "}
                    {estimate.profitCentsPerUnit === null
                      ? "غير مثبت"
                      : formatEuroCents(estimate.profitCentsPerUnit)}
                    {estimate.marginPercent === null ? "" : ` (${estimate.marginPercent}%)`}
                  </div>
                  {estimate.missing.length > 0 ? (
                    <div className="text-muted-foreground">
                      مدخلات ناقصة: {estimate.missing.join(", ")}
                    </div>
                  ) : null}
                </dl>
                <button
                  type="button"
                  disabled
                  className="mt-4 w-full rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
                >
                  الطلب غير مفعّل بعد
                </button>
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
