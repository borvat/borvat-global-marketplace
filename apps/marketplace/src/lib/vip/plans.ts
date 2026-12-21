/**
 * BORVAT VIP packages — display catalog.
 *
 * Prices are assumptions for display only (غير مثبت): no payment or
 * subscription checkout exists yet, and Sam must approve real prices
 * before launch. The server catalog in migration
 * 20261217220000_borvat_vip_packages.sql is authoritative for limits;
 * a focused test keeps these constants in sync with its seed rows.
 */
import { evidenceTime, whole } from "../catalog/evidence";

export type VipPlanCode = "standard" | "vip" | "vip_plus";

export interface VipPlan {
  code: VipPlanCode;
  displayName: string;
  monthlyGenerationLimit: number;
  variantsPerBatch: 3;
  displayPriceCents: number;
  currency: "EUR";
  priceIsAssumption: true;
  benefits: string[];
}

export const VIP_PLANS: VipPlan[] = [
  {
    code: "standard",
    displayName: "Standard",
    monthlyGenerationLimit: 0,
    variantsPerBatch: 3,
    displayPriceCents: 0,
    currency: "EUR",
    priceIsAssumption: true,
    benefits: [
      "رفع ريلز المنتجات بنفسك ضمن قواعد BORVAT",
      "ظهور الريلز المعتمدة بقسم BORVAT Reels",
      "بدون توليد تلقائي لنسخ الريل",
    ],
  },
  {
    code: "vip",
    displayName: "VIP",
    monthlyGenerationLimit: 30,
    variantsPerBatch: 3,
    displayPriceCents: 1999,
    currency: "EUR",
    priceIsAssumption: true,
    benefits: [
      "30 توليداً شهرياً = 10 دفعات، كل دفعة 3 نسخ (تعريف، استخدام، سؤال قبل الشراء)",
      "زر توليد تلقائي من صفحة المنتج لعروضك المعتمدة فقط",
      "النصوص من بيانات المنتج المعتمدة خادمياً، والمراجعة قبل النشر",
    ],
  },
  {
    code: "vip_plus",
    displayName: "VIP Plus",
    monthlyGenerationLimit: 90,
    variantsPerBatch: 3,
    displayPriceCents: 4999,
    currency: "EUR",
    priceIsAssumption: true,
    benefits: [
      "90 توليداً شهرياً = 30 دفعة، كل دفعة 3 نسخ",
      "نفس مزايا VIP بحد شهري أعلى بثلاث مرات",
      "مناسب للكتالوجات الكبيرة وتحديثات المنتجات المتكررة",
    ],
  },
];

export function vipPlan(code: string | null | undefined): VipPlan {
  return VIP_PLANS.find((plan) => plan.code === code) ?? VIP_PLANS[0];
}

export function batchesPerMonth(plan: VipPlan): number {
  return Math.floor(plan.monthlyGenerationLimit / plan.variantsPerBatch);
}

export interface VipUsage {
  planCode: VipPlanCode;
  used: number;
  limit: number;
  remaining: number;
  remainingBatches: number;
  active: boolean;
  periodEnd: string | null;
  expired: boolean;
}

/** Derive display usage from the seller's own entitlement row only. */
export function vipUsage(
  entitlement: {
    plan_code?: string | null;
    tier?: string | null;
    monthly_generation_limit?: number | null;
    generations_used_this_month?: number | null;
    active?: boolean | null;
    current_period_start?: string | null;
    current_period_end?: string | null;
  } | null,
  now = new Date(),
): VipUsage {
  const plan = vipPlan(entitlement?.plan_code ?? entitlement?.tier);
  const limit = whole(entitlement?.monthly_generation_limit)
    ? entitlement.monthly_generation_limit
    : 0;
  const used = whole(entitlement?.generations_used_this_month)
    ? entitlement.generations_used_this_month
    : 0;
  const ends = evidenceTime(entitlement?.current_period_end);
  const starts = evidenceTime(entitlement?.current_period_start);
  const periodEnd = Number.isFinite(ends) ? (entitlement?.current_period_end ?? null) : null;
  const expired = ends <= now.getTime();
  const active =
    entitlement?.active === true &&
    entitlement.tier === "vip" &&
    entitlement.plan_code === plan.code &&
    plan.code !== "standard" &&
    limit === plan.monthlyGenerationLimit &&
    whole(entitlement.generations_used_this_month) &&
    starts <= now.getTime() &&
    now.getTime() < ends &&
    used <= limit;
  const remaining = active ? limit - used : 0;
  return {
    planCode: plan.code,
    used,
    limit,
    remaining,
    remainingBatches: Math.floor(remaining / plan.variantsPerBatch),
    active,
    periodEnd,
    expired,
  };
}

export function formatPlanPrice(plan: VipPlan): string {
  if (plan.displayPriceCents === 0) return "€0";
  return `€${(plan.displayPriceCents / 100).toFixed(2)}`;
}
