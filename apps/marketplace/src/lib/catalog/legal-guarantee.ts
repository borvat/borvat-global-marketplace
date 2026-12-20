/**
 * EU legal guarantee notice + GARAN label eligibility.
 *
 * From 2026-09-27 the harmonised European legal guarantee notice must be
 * shown prominently before contracting, reminding consumers that the legal
 * guarantee lasts at least two years. The GARAN label may only appear when
 * the producer offers a free durability guarantee of more than two years
 * covering the whole product, proven by evidence on record.
 *
 * Fail-closed rule: missing, partial or unproven evidence means no GARAN
 * label and no substitute wording that implies an extra guarantee.
 */

import type { BuyerCountry, MarketLanguage } from "../../../../../packages/markets/index.mjs";

export const LEGAL_GUARANTEE_NOTICE_NL = {
  title: "Wettelijke garantie van minimaal 2 jaar",
  body: "Bij nieuwe goederen geldt de wettelijke garantie van minimaal twee jaar vanaf de levering.",
} as const;

export type ProducerGuaranteeEvidence = {
  /** Guarantee duration in years; must be strictly more than 2 for GARAN. */
  durationYears: number;
  /** The producer guarantee must be free of charge. */
  freeOfCharge: boolean;
  /** The guarantee must cover the whole product, not a part of it. */
  coversWholeProduct: boolean;
  /**
   * Reference to the evidence on record (document/certificate id) proving
   * the producer guarantee. Without it the claim is unproven.
   */
  evidenceReference: string;
};

/**
 * GARAN is shown only with complete evidence: free producer guarantee,
 * longer than two years, covering the whole product, with an evidence
 * reference on record. Anything else returns false.
 */
export function isGaranEligible(
  evidence: ProducerGuaranteeEvidence | null | undefined,
): evidence is ProducerGuaranteeEvidence {
  if (!evidence) return false;
  return (
    Number.isFinite(evidence.durationYears) &&
    evidence.durationYears > 2 &&
    evidence.freeOfCharge === true &&
    evidence.coversWholeProduct === true &&
    typeof evidence.evidenceReference === "string" &&
    evidence.evidenceReference.trim().length > 0
  );
}

export type NoticeLanguage = "nl" | "fr" | "de";

const words = {
  nl: {
    ...LEGAL_GUARANTEE_NOTICE_NL,
    localNote:
      "In Nederland geldt geen vaste einddatum. Het gaat erom hoelang je mag verwachten dat het product meegaat bij normaal gebruik.",
    open: "Bekijk je wettelijke garantierechten",
    remedies:
      "Komt je aankoop niet overeen met de beschrijving of werkt die niet goed door een gebrek dat er bij de levering al was? Meld het zo snel mogelijk bij de verkoper en bewaar je aankoopbewijs. Je hebt recht op gratis reparatie of vervanging en in bepaalde gevallen op een gedeeltelijke of volledige terugbetaling.",
    limits:
      "Sommige landen bieden langer bescherming. Voor tweedehands goederen kan een kortere termijn gelden, minimaal één jaar. Een eventuele extra garantie van een fabrikant vervangt deze rechten nooit.",
    source: "Meer informatie op Uw Europa",
    close: "Sluiten",
    save: "EU-bericht opslaan",
    alt: "Officieel EU-bericht over de wettelijke garantie voor goederen",
    zoom: "Vergroten",
    fit: "Passend maken",
  },
  de: {
    title: "Gesetzliche Gewährleistung von mindestens 2 Jahren",
    body: "Für neue Waren gilt die gesetzliche Gewährleistung mindestens zwei Jahre ab Lieferung.",
    localNote:
      "In den Niederlanden gibt es kein festes Enddatum. Entscheidend ist die zu erwartende Lebensdauer bei normalem Gebrauch.",
    open: "Deine gesetzlichen Gewährleistungsrechte",
    remedies:
      "Entspricht die Ware wegen eines bereits bei Lieferung bestehenden Mangels nicht der Beschreibung oder funktioniert sie nicht richtig? Melde dich möglichst bald beim Verkäufer und bewahre den Kaufbeleg auf. Du hast Anspruch auf kostenlose Reparatur oder Ersatz und unter bestimmten Voraussetzungen auf eine teilweise oder vollständige Erstattung.",
    limits:
      "In manchen Ländern gilt ein längerer Schutz. Bei Gebrauchtwaren kann die Frist auf mindestens ein Jahr verkürzt sein. Eine freiwillige Herstellergarantie lässt deine gesetzlichen Rechte unberührt.",
    source: "Mehr auf Your Europe",
    close: "Schließen",
    save: "EU-Hinweis speichern",
    alt: "Offizieller EU-Hinweis zur gesetzlichen Gewährleistung für Waren",
    zoom: "Vergrößern",
    fit: "Einpassen",
  },
  fr: {
    title: "Garantie légale de conformité d’au moins 2 ans",
    body: "Les biens neufs sont couverts pendant au moins deux ans à compter de la livraison.",
    localNote:
      "Aux Pays-Bas, il n’y a pas de durée fixe. La durée de vie raisonnablement attendue du produit en usage normal compte.",
    open: "Consulter vos droits à la garantie légale",
    remedies:
      "Le produit ne correspond pas à sa description ou fonctionne mal en raison d’un défaut présent à la livraison ? Avertissez le vendeur dès que possible et gardez votre preuve d’achat. Vous avez droit à une réparation ou à un remplacement sans frais et, dans certains cas, à un remboursement partiel ou intégral.",
    limits:
      "Certains pays prévoient une durée plus longue. Pour les biens d’occasion, certains pays autorisent une durée plus courte, d’au moins un an. Une éventuelle garantie du fabricant ne réduit jamais ces droits.",
    source: "En savoir plus sur Your Europe",
    close: "Fermer",
    save: "Enregistrer l’avis de l’UE",
    alt: "Avis officiel de l’UE sur la garantie légale de conformité des biens",
    zoom: "Agrandir",
    fit: "Ajuster",
  },
  en: {
    title: "Legal guarantee of at least 2 years",
    body: "New goods are covered for at least two years from delivery.",
    localNote:
      "In the Netherlands there is no fixed end date. The expected lifetime of the product under normal use matters.",
    open: "See your legal guarantee rights",
    remedies:
      "Does the item differ from the description or malfunction due to a defect present at delivery? Tell the seller as soon as possible and keep your proof of purchase. You are entitled to a free repair or replacement and, in certain cases, a partial or full refund.",
    limits:
      "Some countries offer longer protection. For second-hand goods, some countries allow a shorter period of at least one year. Any extra manufacturer’s guarantee leaves these rights intact.",
    source: "Read more on Your Europe",
    close: "Close",
    save: "Save EU notice",
    alt: "Official EU notice on the legal guarantee for goods",
    zoom: "Enlarge",
    fit: "Fit to width",
  },
  ar: {
    title: "ضمان قانوني لمدة سنتين على الأقل",
    body: "تتمتع السلع الجديدة بضمان قانوني لمدة سنتين على الأقل من تاريخ الاستلام.",
    localNote:
      "في هولندا لا توجد مدة ثابتة لانتهاء الضمان. يؤخذ بعين الاعتبار العمر المتوقع للمنتج عند استعماله بالطريقة المعتادة.",
    open: "اطّلع على حقوقك في الضمان القانوني",
    remedies:
      "إذا اختلف المنتج عن الوصف أو لم يعمل كما ينبغي بسبب عيب كان موجوداً عند التسليم، أبلغ البائع في أقرب وقت واحتفظ بإثبات الشراء. يحق لك الإصلاح أو الاستبدال مجاناً، وفي حالات محددة استرداد المبلغ جزئياً أو بالكامل.",
    limits:
      "قد توفر بعض الدول حماية أطول، وقد تسمح بفترة أقصر للسلع المستعملة لا تقل عن سنة. أي ضمان إضافي من المصنّع لا ينتقص من هذه الحقوق.",
    source: "اقرأ المزيد على موقع الاتحاد الأوروبي",
    close: "إغلاق",
    save: "حفظ إشعار الاتحاد الأوروبي",
    alt: "إشعار الاتحاد الأوروبي الرسمي عن الضمان القانوني للسلع",
    zoom: "تكبير",
    fit: "ملاءمة العرض",
  },
};

export function noticeFor(country: BuyerCountry, language: MarketLanguage) {
  const copy = words[language];
  const official: NoticeLanguage =
    country === "DE"
      ? "de"
      : country === "FR"
        ? "fr"
        : country === "BE" && (language === "fr" || language === "de")
          ? language
          : "nl";
  return { ...copy, official, localNote: country === "NL" ? copy.localNote : "" };
}

export function noticeImage(language: NoticeLanguage) {
  return {
    path: `/guarantees/eu-${language}.png`,
    href: `https://europa.eu/youreurope/citizens/consumers/shopping/guarantees-returns/index_${language}.htm`,
    alt: words[language].alt,
  };
}
