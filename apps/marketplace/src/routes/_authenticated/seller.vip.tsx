import { createFileRoute, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { VIP_PLANS, batchesPerMonth } from "@/lib/vip/plans";
import { collect } from "@/lib/catalog/workspace-access";
import { entitlement, planShape, readSellerReport } from "@/lib/catalog/merchant-reports";
import { panel, action } from "@/components/merchant/frame";
import { SellerReport, type Formats } from "@/components/merchant/report";
import { useReportTime } from "@/hooks/use-report-time";

export const Route = createFileRoute("/_authenticated/seller/vip")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Videobundels — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Plans,
});
function load(owner: string) {
  return readSellerReport(supabase, owner, async (auth) => {
    const rows = await collect(
      (a, b) =>
        supabase
          .from("seller_reel_entitlements")
          .select(
            "seller_id,plan_code,tier,monthly_generation_limit,generations_used_this_month,active,current_period_start,current_period_end",
            { count: "exact" },
          )
          .eq("seller_id", auth.user.id)
          .order("seller_id")
          .range(a, b),
      planShape,
      (r) => r.seller_id,
    );
    entitlement(owner, rows, Date.now());
    return { owner, rows };
  });
}
function Plans() {
  return (
    <SellerReport
      scope="bundles"
      title={["Videobundels", "Videopakete", "Forfaits vidéo", "Video plans", "باقات الفيديو"]}
      load={load}
    >
      {(data, f) => <Breakdown data={data} f={f} />}
    </SellerReport>
  );
}
function Breakdown({ data, f }: { data: Awaited<ReturnType<typeof load>>; f: Formats }) {
  const { num, t, time, amount } = f;
  const now = useReportTime(
    data.rows.flatMap((r) => [r.current_period_start, r.current_period_end]),
  );
  const usage = entitlement(data.owner, data.rows, now);
  const plan = VIP_PLANS.find((p) => p.code === usage?.planCode);
  return (
    <>
      <section className="space-y-3 rounded-2xl bg-brand p-5 text-white">
        <h2 className="text-xl font-bold">
          {usage?.active
            ? plan?.displayName
            : t(
                "Geen actieve bundel",
                "Kein aktives Paket",
                "Aucun forfait actif",
                "No active plan",
                "لا توجد باقة فعالة",
              )}
        </h2>
        {usage?.active ? (
          <div className="space-y-2">
            <p className="text-lg font-bold">
              {num(usage.remainingBatches)}{" "}
              {t(
                "volledige reeksen",
                "vollständige Serien",
                "séries complètes",
                "complete sets",
                "مجموعات كاملة",
              )}
            </p>
            <p>
              {t(
                "Gebruikte varianten",
                "Verwendete Varianten",
                "Variantes utilisées",
                "Variants used",
                "النسخ المستخدمة",
              )}{" "}
              ·{" "}
              <bdi>
                {num(usage.used)} / {num(usage.limit)}
              </bdi>
            </p>
            <progress
              value={usage.used}
              max={usage.limit}
              className="h-3 w-full accent-amber-300"
              aria-label={t("Verbruik", "Verbrauch", "Utilisation", "Usage", "الاستهلاك")}
            />
          </div>
        ) : usage && usage.planCode !== "standard" ? (
          <p>
            {usage.expired
              ? t(
                  "De periode is afgelopen.",
                  "Der Zeitraum ist abgelaufen.",
                  "La période est terminée.",
                  "Period ended.",
                  "انتهت الفترة.",
                )
              : t(
                  "Momenteel geen beschikbare varianten.",
                  "Derzeit keine verfügbaren Varianten.",
                  "Aucune variante disponible actuellement.",
                  "No variants currently available.",
                  "لا توجد نسخ متاحة حالياً.",
                )}
          </p>
        ) : null}
        {usage?.periodEnd && (
          <p className="text-sm">
            {t(
              "Einde periode",
              "Ende des Zeitraums",
              "Fin de période",
              "End of period",
              "نهاية الفترة",
            )}{" "}
            · {time(usage.periodEnd)} (Amsterdam)
          </p>
        )}
        <p className="text-sm leading-relaxed">
          {t(
            "Eén reeks bestaat uit drie varianten. Je kunt alleen goedgekeurde aanbiedingen gebruiken. Elke video wordt apart beoordeeld.",
            "Eine Serie umfasst drei Varianten. Nur genehmigte Angebote können verwendet werden. Jedes Video wird einzeln geprüft.",
            "Une série comprend trois variantes. Seules les offres approuvées sont admissibles. Chaque vidéo est vérifiée séparément.",
            "Each set uses three variants. Only approved offers are eligible. Each video needs a separate review.",
            "المجموعة ثلاث نسخ للعروض المعتمدة فقط، وكل فيديو يخضع لمراجعة مستقلة.",
          )}
        </p>
        <Link to="/seller/reels" className={action}>
          {t("Mijn video’s", "Meine Videos", "Mes vidéos", "My videos", "فيديوهاتي")}
        </Link>
      </section>
      <h2 className="text-xl font-bold">
        {t(
          "Voorbeeldbundels",
          "Beispielpakete",
          "Exemples de forfaits",
          "Example plans",
          "أمثلة للباقات",
        )}
      </h2>
      <p>
        {t(
          "De prijzen zijn voorstellen per maand. Je kunt hier geen abonnement afsluiten. Er wordt niets in rekening gebracht of automatisch verlengd.",
          "Die Monatspreise sind Vorschläge. Hier kannst du kein Abo abschließen. Es gibt keine Abrechnung oder automatische Verlängerung.",
          "Les prix mensuels sont proposés à titre indicatif. Aucune souscription, facturation ou reconduction automatique.",
          "The monthly prices are proposals. Plans cannot be purchased here. There is no billing or automatic renewal.",
          "السعر الشهري المقترح غير مثبت. لا يمكن الاشتراك هنا ولا يوجد خصم أو تجديد تلقائي.",
        )}
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {VIP_PLANS.map((p) => (
          <article className={panel + " space-y-3"} key={p.code}>
            <h3 className="text-lg font-bold">{p.displayName}</h3>
            <p className="text-2xl font-extrabold text-brand">
              <bdi>{amount(p.displayPriceCents)}</bdi>
            </p>
            <p>
              {num(p.monthlyGenerationLimit)}{" "}
              {t("varianten", "Varianten", "variantes", "variants", "نسخة")} ·{" "}
              {num(batchesPerMonth(p))} {t("reeksen", "Serien", "séries", "sets", "مجموعة")}
            </p>
          </article>
        ))}
      </div>
      <button
        type="button"
        className="min-h-11 rounded-xl bg-slate-200 px-4 py-2 font-semibold text-slate-700"
        disabled
      >
        {t(
          "Abonnementen nog niet beschikbaar",
          "Abos noch nicht verfügbar",
          "Souscription indisponible",
          "Plans currently unavailable",
          "الاشتراك غير متاح حالياً",
        )}
      </button>
    </>
  );
}
