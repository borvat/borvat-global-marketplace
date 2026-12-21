import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { collect } from "@/lib/catalog/workspace-access";
import { lotShape, readSellerReport, pickLots } from "@/lib/catalog/merchant-reports";
import { field, panel } from "@/components/merchant/frame";
import { SellerReport, Segment, type Formats } from "@/components/merchant/report";
import { useReportTime } from "@/hooks/use-report-time";

export const Route = createFileRoute("/_authenticated/seller/sourcing")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Inkooppartijen — BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: Sourcing,
});
function load(owner: string) {
  return readSellerReport(supabase, owner, () =>
    collect(
      (a, b) =>
        supabase
          .from("sourcing_lots_seller")
          .select(
            "id,title,category,country_origin,warehouse_country,ready_stock_quantity,moq,unit_price_cents,currency,incoterm,lead_time_days,valid_until,freight_cents_per_unit,duty_cents_per_unit,insurance_cents_per_unit,handling_cents_per_unit,warehousing_cents_per_unit,platform_fee_cents_per_unit,payment_fee_cents_per_unit,target_sale_price_cents,cost_source,evidence_verified_count,evidence_total_count,certificate_status,certificate_expires_at",
            { count: "exact" },
          )
          .order("title")
          .order("id")
          .range(a, b),
      lotShape,
      (row) => row.id,
    ),
  );
}

function Sourcing() {
  return (
    <SellerReport
      scope="lots"
      title={["Inkooppartijen", "Einkaufsposten", "Lots d’achat", "Sourcing lots", "دفعات التوريد"]}
      load={load}
    >
      {(data, f) => <Lots rows={data} f={f} />}
    </SellerReport>
  );
}
type LotsData = Awaited<ReturnType<typeof load>>;
function Lots({ rows, f }: { rows: LotsData; f: Formats }) {
  const [query, search] = useState("");
  const now = useReportTime(rows.flatMap((r) => [r.valid_until, r.certificate_expires_at]));
  const match = query.trim().toLowerCase();
  const { t } = f;
  const items = pickLots(
    rows.filter((r) =>
      [r.category, r.title, r.country_origin, r.warehouse_country].some((v) =>
        v.toLowerCase().includes(match),
      ),
    ),
    now,
  );
  return (
    <>
      <p className="rounded-2xl bg-brand p-5 leading-relaxed text-white">
        {t(
          "Vergelijk indicatieve bedragen per stuk. Belastinggrondslag, retourkosten en overige bedrijfskosten zijn niet bevestigd. Het verschil is geen nettowinst. Er wordt niets besteld of gereserveerd.",
          "Vergleiche Schätzwerte pro Stück. Steuerbasis, Retouren und weitere Betriebskosten sind unbestätigt. Die Differenz ist kein Nettogewinn. Keine Bestellung oder Reservierung.",
          "Comparez des estimations par unité. La base fiscale, les retours et les autres frais ne sont pas confirmés. L’écart ne représente pas un bénéfice net. Aucune commande ni réservation.",
          "Compare estimated unit values. Tax basis, returns and other business costs are unconfirmed. The difference is not net profit. No ordering or reservations.",
          "قارن التقديرات لكل قطعة. أساس الضريبة وتكلفة المرتجعات وباقي المصاريف غير مؤكدة. الفرق ليس ربحاً صافياً، ولا يوجد طلب أو حجز.",
        )}
      </p>
      <label className="block max-w-lg text-sm font-bold">
        {t(
          "Zoek op artikel, categorie of land",
          "Artikel, Kategorie oder Land suchen",
          "Rechercher un article, une catégorie ou un pays",
          "Find an item, category or country",
          "ابحث عن صنف أو فئة أو بلد",
        )}
        <input
          type="search"
          className={field}
          maxLength={150}
          value={query}
          onChange={(e) => search(e.currentTarget.value)}
        />
      </label>
      <Segment rows={items} f={f} key={match}>
        {(subset) => (
          <div className="grid gap-4 lg:grid-cols-2">
            {subset.map((l) => (
              <Lot key={l.row.id} lot={l} f={f} />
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
          "Bestellen niet beschikbaar",
          "Bestellung nicht verfügbar",
          "Commande indisponible",
          "Ordering unavailable",
          "الطلب غير متاح",
        )}
      </button>
    </>
  );
}

function Lot({ lot, f }: { lot: ReturnType<typeof pickLots>[number]; f: Formats }) {
  const { row: r, evidence, estimate } = lot;
  const { t, time, num, amount } = f;
  const unknown = t("Niet bevestigd", "Nicht bestätigt", "Non confirmé", "Unconfirmed", "غير مثبت");
  const incomplete = t("Onvolledig", "Unvollständig", "Incomplet", "Incomplete", "غير مكتمل");
  const money = (cents: number | null) => (cents === null ? unknown : amount(cents));
  const known = estimate.proven && !!r.cost_source;
  const cost = [
    [t("Inkoop", "Einkauf", "Achat", "Purchase", "الشراء"), money(r.unit_price_cents)],
    [t("Vracht", "Fracht", "Transport", "Freight", "النقل"), money(r.freight_cents_per_unit)],
    [t("Invoerrechten", "Zoll", "Douane", "Duty", "الجمارك"), money(r.duty_cents_per_unit)],
    [
      t("Verzekering", "Versicherung", "Assurance", "Insurance", "التأمين"),
      money(r.insurance_cents_per_unit),
    ],
    [
      t("Verwerking", "Bearbeitung", "Manutention", "Handling", "المناولة"),
      money(r.handling_cents_per_unit),
    ],
    [
      t("Opslag", "Lagerung", "Stockage", "Storage", "التخزين"),
      money(r.warehousing_cents_per_unit),
    ],
    [
      t("Platformkosten", "Plattformkosten", "Frais de plateforme", "Platform fee", "رسوم المنصة"),
      money(r.platform_fee_cents_per_unit),
    ],
    [
      t("Betaalkosten", "Zahlungskosten", "Frais de règlement", "Processing fee", "رسوم الدفع"),
      money(r.payment_fee_cents_per_unit),
    ],
    [
      t("Beoogde verkoopprijs", "Zielpreis", "Prix visé", "Target price", "سعر البيع المستهدف"),
      money(r.target_sale_price_cents),
    ],
  ];
  return (
    <article className={panel + " space-y-3"}>
      <div>
        <p className="text-sm text-slate-600">
          <bdi>{r.category}</bdi> ·{" "}
          <bdi>
            {r.country_origin} → {r.warehouse_country}
          </bdi>
          {r.incoterm && <> · {r.incoterm}</>}
        </p>
        <h2 className="mt-1 text-xl font-extrabold">
          <bdi>{r.title}</bdi>
        </h2>
      </div>
      <p>
        {t("Beschikbaar", "Verfügbar", "Disponible", "Available", "المتاح")} ·{" "}
        {num(r.ready_stock_quantity)}
        <br />
        {t(
          "Minimumafname",
          "Mindestmenge",
          "Minimum de commande",
          "Minimum order",
          "الحد الأدنى للطلب",
        )}{" "}
        (MOQ) · {num(r.moq)}
      </p>
      {r.valid_until && (
        <p className="text-sm">
          {t("Geldig tot", "Gültig bis", "Valable jusqu’au", "Valid until", "متاح حتى")} ·{" "}
          {time(r.valid_until)} (Amsterdam)
        </p>
      )}
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-100 p-3 text-sm">
        <div>
          <dt>
            {t(
              "Kostprijs bij aankomst",
              "Einstandspreis",
              "Coût à l’arrivée",
              "Landed cost",
              "التكلفة عند الوصول",
            )}
          </dt>
          <dd className="mt-1 text-lg font-bold">
            <bdi>{known ? money(estimate.landedCostCents) : incomplete}</bdi>
          </dd>
        </div>
        <div>
          <dt>
            {t(
              "Verschil na kosten",
              "Differenz nach Kosten",
              "Écart après frais",
              "Difference after fees",
              "الفرق بعد الرسوم",
            )}
          </dt>
          <dd
            className={`mt-1 text-lg font-bold ${known && (estimate.profitCentsPerUnit ?? 0) < 0 ? "text-red-800" : "text-brand"}`}
          >
            <bdi>{known ? money(estimate.profitCentsPerUnit) : unknown}</bdi>
          </dd>
        </div>
      </dl>
      <p className="text-sm">
        {t(
          "Documenten gemarkeerd als gecontroleerd",
          "Als geprüft markierte Dokumente",
          "Documents marqués vérifiés",
          "Documents marked verified",
          "مستندات عليها علامة تحقق",
        )}{" "}
        ·{" "}
        <bdi>
          {num(r.evidence_verified_count)} / {num(r.evidence_total_count)}
        </bdi>
        <br />
        {t("Certificaat", "Zertifikat", "Certificat", "Certificate", "الشهادة")} ·{" "}
        {evidence && r.certificate_expires_at
          ? time(r.certificate_expires_at) + " (Amsterdam)"
          : unknown}
      </p>
      <details>
        <summary className="min-h-11 cursor-pointer py-3 font-bold text-brand underline underline-offset-4">
          {t(
            "Bedragen per stuk",
            "Beträge je Stück",
            "Montants par unité",
            "Unit amounts",
            "المبالغ لكل قطعة",
          )}
        </summary>
        <dl className="divide-y border-t text-sm">
          {cost.map(([name, value]) => (
            <div key={name} className="flex flex-wrap justify-between gap-2 py-2">
              <dt>{name}</dt>
              <dd className="font-bold">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </article>
  );
}
