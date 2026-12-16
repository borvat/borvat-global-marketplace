import { useEffect, useState } from "react";
import { commerceApi } from "../../../lib/commercial/server-adapter";
import { readDesk, type SettlementSummary } from "../../../lib/commercial/merchant-desk";
import { useShopLanguage, useShopMoney } from "../shop/i18n";

const words = {
  nl: ["Wekelijkse uitbetalingen", "Testgegevens, geen echte uitbetaling.", "Laden…", "Overzicht niet beschikbaar. Vernieuw de werkplek.", "Controle vereist; geen bedrag bevestigd.", "Nog geen af te rekenen weken.", "Verwachte uitbetaling", "Netto na inhoudingen"],
  en: ["Weekly payouts", "Test data only. No money is transferred.", "Loading…", "Statement unavailable. Refresh the workspace.", "Review required. No amount has been confirmed.", "No weeks ready for settlement yet.", "Expected payout", "Net after deductions"],
  fr: ["Versements hebdomadaires", "Données de test. Aucun transfert réel.", "Chargement…", "Relevé indisponible. Actualisez l’espace vendeur.", "Vérification requise. Aucun montant confirmé.", "Aucune semaine à régler pour le moment.", "Versement prévu", "Net après retenues"],
  de: ["Wöchentliche Auszahlungen", "Nur Testdaten. Es wird kein Geld überwiesen.", "Wird geladen…", "Übersicht nicht verfügbar. Arbeitsbereich aktualisieren.", "Prüfung erforderlich. Kein Betrag bestätigt.", "Noch keine Wochen zur Abrechnung.", "Voraussichtliche Auszahlung", "Netto nach Abzügen"],
  ar: ["المستحقات الأسبوعية", "بيانات تجريبية فقط. لا تُحوّل أي أموال.", "جارٍ التحميل…", "الكشف غير متاح. حدّث لوحة التاجر.", "تجب المراجعة. لم يتأكد أي مبلغ.", "لا توجد أسابيع جاهزة للتسوية بعد.", "موعد التحويل المتوقع", "الصافي بعد الخصومات"],
};

export function SellerWeeklyPreview({ seller, version }: { seller: string; version: object }) {
  const language = useShopLanguage();
  const [title, disclaimer, loading, unavailable, review, empty, due, net] =
    words[language as keyof typeof words] ?? words.en;
  const money = useShopMoney();
  const date = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" });
  const [result, setResult] = useState<{ version: object; summary: SettlementSummary | null }>();
  const current = result?.version === version ? result : undefined;
  useEffect(() => {
    const request = new AbortController();
    void commerceApi<unknown>("seller-weekly-preview", undefined, request.signal)
      .then((summary) => readDesk({ name: seller, summary, tasks: [] }, seller).summary)
      .then((summary) => { if (!request.signal.aborted) setResult({ version, summary }); })
      .catch(() => { if (!request.signal.aborted) setResult({ version, summary: null }); });
    return () => request.abort();
  }, [seller, version]);
  const summary = current?.summary;
  return (
    <section className="op-panel op-sales" aria-label={title} data-testid="seller-weekly-preview">
      <h2>{title}</h2>
      <p>{disclaimer}</p>
      {!current ? <p role="status">{loading}</p>
        : !summary ? <p role="status">{unavailable}</p>
        : summary.blocked ? <p role="status">{review}</p>
        : !summary.weeks.length ? <p>{empty}</p>
        : <ul className="space-y-2">{summary.weeks.map((week) => (
            <li className="rounded border p-3" key={week.due}>
              <p>{due}: <time dateTime={week.due}>{date.format(new Date(week.due))}</time></p>
              <p>{net}: <bdi>{money(week.remainingCents)}</bdi></p>
            </li>
          ))}</ul>}
    </section>
  );
}
