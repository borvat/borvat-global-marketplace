import { languages, type Language } from "./labels";

// First-person example prompts. No provider, inferred buyer or chat history.
export const labels = {
  test: ["Lokale demo", "Lokale Demo", "Démo locale", "Local demo", "تجربة محلية"],
  h1: [
    "Van vraag naar winkel",
    "Von der Frage zum Shop",
    "De la question à la boutique",
    "From a question to the shop",
    "من سؤالك إلى المتجر",
  ],
  description: [
    "Probeer een voorbeeld of zoek zelf. Deze demo gebruikt testproducten en werkt zonder AI-verbinding.",
    "Probiere ein Beispiel oder suche selbst. Diese Demo verwendet Testprodukte und läuft ohne KI-Verbindung.",
    "Essayez un exemple ou lancez une recherche. Cette démo utilise un catalogue fictif sans connexion à une IA.",
    "Try an example or run a search. This demo uses sample products without a live AI connection.",
    "جرّب أحد الأمثلة أو ابحث بنفسك. هذه محاكاة بمنتجات تجريبية من دون اتصال بخدمة ذكاء اصطناعي.",
  ],
  country: ["Bezorgen in", "Lieferung nach", "Livraison", "Deliver to", "بلد التوصيل"],
  language: ["Taal", "Sprache", "Langue", "Language", "اللغة"],
  examples: [
    "Probeer een vraag",
    "Beispiele",
    "Essayez une question",
    "Try a question",
    "جرّب سؤالًا",
  ],
  headphones: ["Koptelefoon", "Kopfhörer", "Casque", "Headphones", "سماعات"],
  bottle: ["Thermosfles", "Isolierflasche", "Gourde", "Bottle", "زجاجة"],
  sofa: ["Bankstel", "Dreisitzer", "Canapé", "Sofa", "أريكة"],
  table: ["Eettafel", "Esstisch", "Table en chêne", "Oak table", "طاولة طعام"],
  term: ["Zoekwoorden", "Suchbegriffe", "Mots-clés", "Product keywords", "كلمات البحث"],
  amount: [
    "Budget incl. bezorging",
    "Budget inkl. Versand",
    "Budget avec livraison",
    "Budget with delivery",
    "الميزانية مع التوصيل",
  ],
  compare: [
    "Vergelijk aanbiedingen",
    "Angebote vergleichen",
    "Comparer les offres",
    "Compare offers",
    "قارن العروض",
  ],
  question: [
    "Welke opties zijn er voor ‘{q}’ tot {p} inclusief bezorging in {c}?",
    "Welche Angebote gibt es für „{q}“ bis {p} inklusive Versand nach {c}?",
    "Quelles offres pour « {q} » à {p} maximum, livraison comprise ({c}) ?",
    "What can I get for “{q}” up to {p} including delivery to {c}?",
    "ما الخيارات المتاحة عند البحث عن «{q}» ضمن {p} مع التوصيل إلى {c}؟",
  ],
  results: ["Aanbiedingen", "Angebote", "Offres", "Offers", "العروض"],
  spread: [
    "Prijsverschil voor dezelfde uitvoering incl. bezorging",
    "Preisunterschied für die gleiche Ausführung inkl. Versand",
    "Écart de prix pour la même version, livraison incluse",
    "Difference for the same version with delivery",
    "فرق السعر لنفس المواصفات مع التوصيل",
  ],
  hint: [
    "Kies een aanbod en deel je keuze om de productpagina te openen.",
    "Wähle ein Angebot und teile deine Auswahl, um die Produktseite zu öffnen.",
    "Sélectionnez une offre et partagez votre choix pour ouvrir la fiche produit.",
    "Select an offer and share your pick to open the product page.",
    "حدّد عرضًا ثم شارك خيارك لفتح صفحة المنتج.",
  ],
  omitted: [
    "Je ziet de eerste vier aanbiedingen die passen.",
    "Du siehst die ersten vier passenden Angebote.",
    "Les quatre premières offres compatibles sont affichées.",
    "Showing the first four matching offers.",
    "نعرض أول أربعة عروض مطابقة.",
  ],
  noHits: [
    "Niets gevonden binnen dit budget. Probeer minder woorden of verhoog het bedrag.",
    "Nichts im Budget gefunden. Versuche weniger Wörter oder erhöhe den Betrag.",
    "Aucune offre dans ce budget. Essayez moins de mots ou augmentez le montant.",
    "Nothing matched within budget. Try fewer words or increase the amount.",
    "لا يوجد عرض ضمن هذه الشروط. جرّب كلمات أقل أو ارفع الميزانية.",
  ],
  invalid: [
    "Gebruik alleen productwoorden en een bedrag van € 0,01 tot € 999999,99.",
    "Gib nur Produktbegriffe und einen Betrag von 0,01 bis 999999,99 € ein.",
    "Indiquez les mots-clés du produit et un montant de 0,01 à 999999,99 €.",
    "Use product keywords and an amount between €0.01 and €999999.99.",
    "استخدم كلمات تصف المنتج ومبلغًا بين ٠٫٠١ و٩٩٩٩٩٩٫٩٩ يورو.",
  ],
  failed: [
    "Open het bestand opnieuw in je browser.",
    "Öffne die Datei erneut im Browser.",
    "Rouvrez le fichier dans votre navigateur.",
    "Reopen the file in your browser.",
    "أعد فتح الملف في المتصفح.",
  ],
  chosen: [
    "Gedeeld in deze demo",
    "In dieser Demo geteilt",
    "Choix partagé dans la démo",
    "Shared in this demo",
    "مشاركتك في هذه التجربة",
  ],
  open: [
    "Bekijk in de testwinkel",
    "Im Testshop ansehen",
    "Voir dans la boutique test",
    "View in test shop",
    "افتح في المتجر التجريبي",
  ],
  tab: ["Nieuw tabblad", "Neuer Tab", "Nouvel onglet", "New tab", "علامة تبويب جديدة"],
  footer: [
    "Alleen op dit apparaat. Er wordt niets verzonden, besteld of betaald.",
    "Nur auf diesem Gerät. Es wird nichts gesendet, bestellt oder bezahlt.",
    "Sur cet appareil uniquement. Aucun envoi, achat ou paiement.",
    "Only on this device. Nothing is sent, ordered or paid for.",
    "التجربة على هذا الجهاز فقط. لا تُرسل بيانات ولا تُنفّذ طلبات أو مدفوعات.",
  ],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export const textFor = (language: Language) => (k: keyof typeof labels) =>
  labels[k][languages.indexOf(language)];
export const examples = { headphones: 7500, bottle: 2500, sofa: 135000, table: 150000 } as const;
export type Example = keyof typeof examples;
export const names = {
  nl: "Nederlands",
  de: "Deutsch",
  fr: "Français",
  en: "English",
  ar: "العربية",
} as const;
