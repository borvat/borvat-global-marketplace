import type { Translations } from "../../../lib/commercial/catalog-locale";
import type { GiftFilters } from "../../../lib/commercial/gift-selection";
export const names = {
  music: "Muziek",
  play: "Spelen",
  away: "Op pad",
  relax: "Ontspannen",
  home: "Gezellig thuis",
  kitchen: "In de keuken",
  all: "Alles",
} as const;
export function giftChips(
  filters: GiftFilters,
  copy: (key: string) => string,
  money: (amount: number) => string,
  format: (value: string) => string,
) {
  const chips: [string, string][] = [];
  if (filters.interest) chips.push(["interest", copy(names[filters.interest])]);
  if (filters.budgetCents !== null)
    chips.push(["budget", copy("Jouw budget") + " " + money(filters.budgetCents)]);
  if (filters.until) chips.push(["until", copy("Uiterlijk in huis") + " " + format(filters.until)]);
  return chips;
}

export const giftCopy: Translations = {
  "Vind een cadeau": ["Finde ein Geschenk", "Trouvez un cadeau", "Find a gift", "اختر هدية"],
  Cadeauvinder: ["Geschenkefinder", "Sélection de cadeaux", "Gift finder", "دليل الهدايا"],
  "Wat vindt diegene leuk?": [
    "Was mag die Person?",
    "Quels sont ses centres d’intérêt ?",
    "What do they enjoy?",
    "ما هي اهتماماته؟",
  ],
  Muziek: ["Musik", "Musique", "Music", "موسيقى"],
  Spelen: ["Spielen", "Jeux", "Play", "ألعاب"],
  "Op pad": ["Unterwegs", "Escapades", "On the go", "رحلات"],
  Ontspannen: ["Entspannen", "Détente", "Relaxing", "استرخاء"],
  "Gezellig thuis": ["Zu Hause", "Maison", "At home", "للمنزل"],
  "In de keuken": ["Küche", "Cuisine", "Cooking", "للمطبخ"],
  "Jouw budget": ["Dein Budget", "Votre budget", "Your budget", "ميزانيتك"],
  "Uiterlijk in huis": [
    "Lieferung bis",
    "Livraison au plus tard le",
    "Arrive by",
    "آخر موعد للوصول",
  ],
  "Geen limiet": ["Kein Limit", "Sans limite", "No limit", "بلا حدّ"],
  "Vind cadeaus": ["Geschenke finden", "Voir les idées", "Find gifts", "اعرض الهدايا"],
  "Alle bedragen zijn inclusief standaardbezorging voor één verpakking. De bezorgdatum is een schatting.":
    [
      "Alle Preise gelten für eine Packung inklusive Standardversand. Der Liefertermin ist eine Schätzung.",
      "Le prix inclut la livraison standard pour un seul lot. La date de livraison est indicative.",
      "Each total includes standard delivery for one pack. Delivery dates are estimates.",
      "يشمل المجموع التوصيل العادي لعبوة واحدة. مواعيد التوصيل تقديرية.",
    ],
  "Vul een bedrag boven nul in met maximaal twee decimalen.": [
    "Gib einen Betrag über null mit höchstens zwei Nachkommastellen ein.",
    "Indiquez un montant supérieur à zéro avec deux décimales au maximum.",
    "Enter an amount above zero with up to two decimal places.",
    "أدخل مبلغاً أكبر من صفر وبمنزلتين عشريّتين على الأكثر.",
  ],
  "Kies een geldige datum.": [
    "Wähle ein gültiges Datum.",
    "Choisissez une date valide.",
    "Choose a valid date.",
    "اختر تاريخاً صحيحاً.",
  ],
  "Controleer je cadeaukeuze. Deze link bevat een ongeldige selectie.": [
    "Überprüfe deine Auswahl. Dieser Link enthält ungültige Filter.",
    "Vérifiez votre sélection. Ce lien contient des filtres non valides.",
    "Check your choices. This link contains an invalid selection.",
    "راجع الاختيارات. يتضمّن الرابط خياراً غير صالح.",
  ],
  "Geen cadeau binnen je selectie": [
    "Kein Geschenk passt zu deiner Auswahl",
    "Aucun cadeau ne correspond à vos critères",
    "No gifts match your choices",
    "لا توجد هدايا مطابقة لاختياراتك",
  ],
  "Pas één keuze aan of bekijk alle cadeaus.": [
    "Ändere deine Auswahl oder sieh dir alle Geschenke an.",
    "Modifiez un critère ou consultez toutes les idées.",
    "Change one choice or browse all gifts.",
    "غيّر أحد الخيارات أو استعرض كل الهدايا.",
  ],
  "Alle cadeaus bekijken": [
    "Alle Geschenke ansehen",
    "Voir toutes les idées",
    "Browse all gifts",
    "استعرض كل الهدايا",
  ],
  "Budget verhogen tot": [
    "Budget erhöhen auf",
    "Augmenter le budget à",
    "Raise budget to",
    "ارفع الميزانية إلى",
  ],
  "Bezorging toestaan tot": [
    "Lieferung erlauben bis",
    "Accepter une livraison jusqu’au",
    "Allow delivery by",
    "اسمح بالوصول حتى",
  ],
  "Zonder datum": ["Ohne Datum", "Sans date", "Clear date", "إزالة التاريخ"],
  "Terug naar je cadeaus": [
    "Zurück zu deinen Geschenken",
    "Retour à vos idées cadeaux",
    "Back to your gifts",
    "العودة إلى اقتراحات الهدايا",
  ],
  "Buiten je cadeaukeuze. Controleer het bedrag en de bezorgdatum.": [
    "Außerhalb deiner Auswahl. Prüfe den Preis und die Lieferzeit.",
    "Hors de votre sélection. Vérifiez le prix et la date de livraison.",
    "Outside your gift selection. Check the total and the delivery date.",
    "خارج خيارات الهدية. راجع المجموع وتاريخ التوصيل.",
  ],
  "Totaal voor één verpakking": [
    "Gesamtpreis für eine Packung",
    "Total pour un lot",
    "Total for one pack",
    "المجموع لعبوة واحدة",
  ],
  Verwacht: ["Voraussichtlich", "Livraison estimée", "Estimated", "الوصول المتوقع"],
  "Binnen je cadeaukeuze": [
    "Passt zu deiner Auswahl",
    "Dans votre sélection",
    "Matches your choices",
    "يطابق خيارات الهدية",
  ],
  "Prijs met bezorging": [
    "Preis mit Versand",
    "Prix avec livraison",
    "Price with delivery",
    "السعر مع التوصيل",
  ],
  "Totaal oplopend": [
    "Gesamtpreis aufsteigend",
    "Total croissant",
    "Total low to high",
    "المجموع تصاعدياً",
  ],
  "Totaal aflopend": [
    "Gesamtpreis absteigend",
    "Total décroissant",
    "Total high to low",
    "المجموع تنازلياً",
  ],
  "Budget en datum zijn optioneel.": [
    "Budget und Datum sind optional.",
    "Le budget et la date sont facultatifs.",
    "Budget and date are optional.",
    "الميزانية والتاريخ اختياريان.",
  ],
  "Budget naar keuze": ["Eigenes Budget", "Montant au choix", "Custom budget", "ميزانية مخصصة"],
};
