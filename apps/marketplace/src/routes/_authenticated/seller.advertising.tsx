import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SponsoredLabel } from "@/components/ads/sponsored-label";
import { SellerReport, Segment, type Formats } from "@/components/merchant/report";
import { field, panel } from "@/components/merchant/frame";
import { supabase } from "@/integrations/supabase/client";
import { AD_RANKING_WEIGHTS } from "@/lib/ads/ranking";
import { campaignReport, adShape, readSellerReport } from "@/lib/catalog/merchant-reports";
import { collect } from "@/lib/catalog/workspace-access";

export const Route = createFileRoute("/_authenticated/seller/advertising")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Advertenties — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Advertising,
});

function load(owner: string) {
  return readSellerReport(supabase, owner, async (auth) => {
    const rows = await collect(
      (a, b) =>
        supabase
          .from("seller_ad_campaigns")
          .select(
            "id,seller_id,commerce_seller_id,product_id,offer_id,currency,daily_budget_cents,status,created_at",
            { count: "exact" },
          )
          .eq("seller_id", auth.user.id)
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      adShape,
      (c) => c.id,
    );
    return campaignReport(supabase, auth.user.id, rows, Date.now());
  });
}
type Rows = Awaited<ReturnType<typeof load>>;

function Advertising() {
  return (
    <SellerReport
      scope="ads"
      title={["Advertenties", "Anzeigen", "Publicités", "Advertising", "الإعلانات"]}
      load={load}
    >
      {(rows, f) => <Campaigns rows={rows} f={f} />}
    </SellerReport>
  );
}
function Campaigns({ rows, f }: { rows: Rows; f: Formats }) {
  const [shop, choose] = useState("");
  const shops = Array.from(new Set(rows.map((c) => c.shop)));
  const { t } = f;
  return (
    <>
      <div className="rounded-2xl bg-brand p-5 text-white">
        <h2 className="text-xl font-bold">
          {t(
            "Voorbeeld van de score",
            "Beispielbewertung",
            "Aperçu du score",
            "Score preview",
            "معاينة النقاط",
          )}
        </h2>
        <p className="mt-2 text-sm leading-relaxed">
          {t(
            "Alle campagnes staan stil. Het dagbudget is een rekenvoorbeeld. Er worden geen advertenties geplaatst of kosten berekend.",
            "Alle Kampagnen sind angehalten. Das Tagesbudget dient der Vorschau. Es gibt keine Auslieferung oder Abrechnung.",
            "Les campagnes sont à l’arrêt. Le budget quotidien sert à la simulation. Aucune diffusion ni facturation.",
            "All campaigns are on hold. The daily cap is for preview only. No ads are served or billed.",
            "الحملات متوقّفة. الحد اليومي للمعاينة فقط، ولا تُعرض إعلانات أو تُحتسب رسوم.",
          )}
        </p>
        <p className="mt-2 text-sm leading-relaxed">
          {t(
            "Kwaliteit telt vanaf 5 beoordelingen. Verkoop en retouren tellen vanaf 10 afgeleverde bestellingen. De score wordt één keer afgerond.",
            "Qualität zählt ab 5 Bewertungen. Absatz und Retouren zählen ab 10 zugestellten Bestellungen. Die Gesamtpunktzahl wird einmal gerundet.",
            "La qualité compte dès 5 avis, les ventes et retours dès 10 commandes livrées. Le total est arrondi une seule fois.",
            "Quality counts from 5 reviews. Sales and returns count from 10 delivered orders. The total is rounded once.",
            "تُحتسب الجودة بدءاً من ٥ تقييمات والمبيعات والمرتجعات بعد ١٠ طلبات مسلّمة. يُقرّب المجموع مرة واحدة.",
          )}
        </p>
      </div>
      {!!shops.length && (
        <label className="block max-w-sm text-sm font-bold">
          {t("Verkoper", "Verkäufer", "Vendeur", "Seller", "البائع")}
          <select value={shop} onChange={(e) => choose(e.currentTarget.value)} className={field}>
            <option value="">
              {t(
                "Alle verkopers",
                "Alle Verkäufer",
                "Tous les vendeurs",
                "All sellers",
                "كل البائعين",
              )}
            </option>
            {shops.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )}
      <Segment key={shop} rows={rows.filter((c) => !shop || c.shop === shop)} f={f}>
        {(items) => (
          <div className="grid gap-4 lg:grid-cols-2">
            {items.map((c) => (
              <Campaign key={c.id} c={c} f={f} />
            ))}
          </div>
        )}
      </Segment>
      <button
        disabled
        type="button"
        className="min-h-11 rounded-xl bg-slate-200 px-4 py-2 font-semibold text-slate-700"
      >
        {t(
          "Campagnes starten",
          "Kampagnen starten",
          "Lancer les campagnes",
          "Launch campaigns",
          "تشغيل الحملات",
        )}
      </button>
    </>
  );
}
function Campaign({ c, f }: { c: Rows[number]; f: Formats }) {
  const { t, num, amount, time, lang } = f;
  const { score, stock } = c;
  const states = {
    draft: t("Concept", "Entwurf", "Brouillon", "Draft", "مسودة"),
    pending_review: t("In beoordeling", "In Prüfung", "En examen", "Under review", "قيد المراجعة"),
    approved_paused: t(
      "Goedgekeurd, gepauzeerd",
      "Genehmigt, pausiert",
      "Approuvée, en pause",
      "Approved, paused",
      "معتمدة ومتوقّفة",
    ),
    paused: t("Gepauzeerd", "Pausiert", "En pause", "Paused", "متوقّفة"),
    rejected: t("Afgewezen", "Abgelehnt", "Refusée", "Rejected", "مرفوضة"),
  };
  const labels = {
    quality: t("Kwaliteit", "Qualität", "Qualité", "Quality", "الجودة"),
    sales: t("Verkoop", "Verkauf", "Ventes", "Sales", "المبيعات"),
    returns: t("Retouren", "Retouren", "Retours", "Returns", "المرتجعات"),
    budget: t("Budget", "Budget", "Budget", "Budget", "الميزانية"),
  };
  const unknown = t("Niet bevestigd", "Unbestätigt", "Non confirmé", "Unconfirmed", "غير مثبت");
  return (
    <article className={panel + " space-y-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-bold text-brand">{c.shop}</span>
        <SponsoredLabel lang={lang} />
      </div>
      <h2 className="text-xl font-extrabold">
        <bdi>{c.product}</bdi>
      </h2>
      <p className="text-sm text-slate-700">
        <bdi>{c.offer}</bdi> · {states[c.status]}
      </p>
      {stock && (
        <p className="text-sm">
          <bdi>{stock.sku}</bdi> ·{" "}
          <bdi>
            {stock.variant} · {num(stock.pack)}{" "}
            {t(stock.pack === 1 ? "stuk" : "stuks", "Stück", "unité(s)", "unit(s)", "وحدة")}
          </bdi>
        </p>
      )}
      <p className="font-bold">
        {!stock
          ? unknown
          : stock.state !== "published"
            ? t(
                "Niet gepubliceerd",
                "Nicht veröffentlicht",
                "Non publié",
                "Unpublished",
                "غير منشور",
              )
            : !stock.free
              ? t(
                  "Geen vrije voorraad",
                  "Kein freier Bestand",
                  "Stock indisponible",
                  "No free stock",
                  "لا يوجد مخزون متاح",
                )
              : t(
                  `Vrije voorraad · ${num(stock.free)}`,
                  `Freier Bestand · ${num(stock.free)}`,
                  `Stock disponible · ${num(stock.free)}`,
                  `Free stock · ${num(stock.free)}`,
                  `المتاح · ${num(stock.free)}`,
                )}
      </p>
      <p className="text-sm">
        {t("Daglimiet", "Tageslimit", "Plafond quotidien", "Daily limit", "الحد اليومي")} ·{" "}
        <bdi>{amount(c.budget)}</bdi>
      </p>
      {score && (
        <div className="rounded-xl bg-slate-100 p-4">
          <p className="text-xl font-extrabold text-brand">
            <bdi>
              {num(score.total)} / {num(100)}
            </bdi>
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            {(["quality", "sales", "returns", "budget"] as const).map((key) => (
              <div key={key}>
                <dt>{labels[key]}</dt>
                <dd className="font-bold">
                  {key !== "budget" && score.unproven.includes(key) ? (
                    unknown
                  ) : (
                    <bdi>
                      {num(score.components[key])} / {num(AD_RANKING_WEIGHTS[key])}
                    </bdi>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <p className="text-sm text-slate-600">
        {t("Voorraad", "Bestand", "Stock", "Inventory", "المخزون")} ·{" "}
        {stock ? time(stock.observed) : unknown}
        <br />
        {t("Statistieken", "Kennzahlen", "Indicateurs", "Metrics", "المؤشرات")} ·{" "}
        {c.computed ? time(c.computed) : unknown} (Amsterdam)
      </p>
    </article>
  );
}
