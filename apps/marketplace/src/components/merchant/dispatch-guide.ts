import type { DispatchState, DispatchGroup, DispatchError } from "@/lib/shipping/dispatch";
import type { Words } from "./formats";

export const groups: Record<DispatchGroup, Words> = {
  all: ["Alles", "Alle", "Tout", "All", "الكل"],
  check: ["Controleren", "Prüfen", "À vérifier", "Check", "للمراجعة"],
  waiting: ["In afwachting", "In Bearbeitung", "En attente", "Pending", "قيد الانتظار"],
  managed: ["Bij bol", "Bei bol", "Chez bol", "With bol", "لدى bol"],
  closed: ["Afgehandeld", "Abgeschlossen", "Clôturées", "Closed", "مغلقة"],
};
export const stateLabels: Record<DispatchState, Words> = {
  unlinked: [
    "Aanbod niet gekoppeld",
    "Angebot nicht verknüpft",
    "Offre non associée",
    "Offer not linked",
    "العرض غير مربوط",
  ],
  needsReview: [
    "Gegevens komen niet overeen",
    "Angaben widersprüchlich",
    "Informations incohérentes",
    "Inconsistent records",
    "تعارض بالسجلات",
  ],
  retry: [
    "Verzendmelding mislukt",
    "Versandmeldung fehlgeschlagen",
    "Échec de la notification d’envoi",
    "Shipment notification failed",
    "تعذّر تأكيد الشحن",
  ],
  waitingReservation: [
    "Wacht op reservering",
    "Reservierung ausstehend",
    "Réservation en attente",
    "Awaiting reservation",
    "بانتظار الحجز",
  ],
  reserved: [
    "Reservering gemeld",
    "Reservierung gemeldet",
    "Réservation signalée",
    "Reservation reported",
    "تم الإبلاغ عن الحجز",
  ],
  pendingConfirmation: [
    "Wacht op bevestiging",
    "Bestätigung ausstehend",
    "Confirmation en attente",
    "Awaiting confirmation",
    "بانتظار التأكيد",
  ],
  managedByBol: [
    "Afhandeling door bol",
    "Abwicklung durch bol",
    "Traitement par bol",
    "Fulfilled by bol",
    "التجهيز لدى bol",
  ],
  confirmed: [
    "Verzending bevestigd door bol",
    "Versand von bol bestätigt",
    "Envoi confirmé par bol",
    "Shipment confirmed by bol",
    "أكّد bol الشحن",
  ],
  reportedDelivered: [
    "Bezorging gemeld",
    "Zustellung gemeldet",
    "Livraison signalée",
    "Delivery reported",
    "ورد بلاغ توصيل",
  ],
  reportedReturn: [
    "Retour gemeld",
    "Rücksendung gemeldet",
    "Retour signalé",
    "Return reported",
    "ورد بلاغ إرجاع",
  ],
  cancelled: [
    "Regel geannuleerd",
    "Position storniert",
    "Ligne annulée",
    "Line cancelled",
    "أُلغي البند",
  ],
};

export const checks: Partial<Record<DispatchState, Words>> = {
  unlinked: [
    "Controleer het artikel en de verpakking in de bron voordat je reserveert.",
    "Artikel und Verpackung vor der Reservierung im Quellsystem prüfen.",
    "Vérifiez l’article et l’emballage à la source avant de réserver.",
    "Check the item and pack in the source before reserving.",
    "تحقّق من الصنف والعبوة في النظام المصدر قبل الحجز.",
  ],
  needsReview: [
    "Vergelijk de bestelregel en de zending. Laat BORVAT het verschil onderzoeken.",
    "Position und Sendung vergleichen. Abweichung von BORVAT prüfen lassen.",
    "Comparez la ligne et l’envoi. Demandez à BORVAT de vérifier l’écart.",
    "Compare the line with the shipment. Ask BORVAT to check the mismatch.",
    "قارن البند بالشحنة واطلب من BORVAT مراجعة الفرق.",
  ],
  retry: [
    "Controleer de melding in het verkoopaccount. Verstuur het pakket geen tweede keer.",
    "Meldung im Verkaufskonto prüfen. Paket nicht erneut versenden.",
    "Vérifiez la notification dans le compte vendeur. Ne renvoyez pas le colis.",
    "Check the notice in the seller account. Do not send the parcel twice.",
    "راجع إشعار الشحن في حساب البيع ولا تُرسل الطرد مرة ثانية.",
  ],
  managedByBol: [
    "bol regelt de verzending. Pak deze regel niet opnieuw in.",
    "bol übernimmt den Versand. Nicht erneut verpacken.",
    "bol gère l’envoi. Ne préparez pas ce colis une deuxième fois.",
    "bol handles shipping. Do not repack this line.",
    "الشحن مسؤولية bol. لا تجهّز هذا البند مرّة أخرى.",
  ],
};
export const problems: Record<DispatchError, Words> = {
  unavailable: [
    "We konden de gegevens niet controleren. Controleer je verbinding en toegang.",
    "Daten nicht prüfbar. Verbindung und Zugriffsrechte prüfen.",
    "Vérification impossible. Vérifiez votre connexion et vos droits d’accès.",
    "We couldn’t verify the records. Check your connection and permissions.",
    "تعذّر التحقق من السجلات. راجع اتصالك وصلاحياتك.",
  ],
  changed: [
    "De lijst of je toegang is gewijzigd. Open de actuele gegevens opnieuw.",
    "Liste oder Zugriff geändert. Aktuelle Daten neu öffnen.",
    "La liste ou vos droits ont changé. Rouvrez les données à jour.",
    "The list or your access changed. Reopen the current records.",
    "تغيّرت القائمة أو صلاحية الوصول. افتح السجلات الحالية من جديد.",
  ],
  expired: [
    "Het overzicht is gesloten om je gegevens te beschermen.",
    "Die Übersicht wurde zum Schutz deiner Daten geschlossen.",
    "La vue a été fermée pour protéger vos données.",
    "The view was closed to protect your data.",
    "أُغلقت الشاشة لحماية بياناتك.",
  ],
  limit: [
    "Meer dan 5.000 regels. Vraag BORVAT om het volledige overzicht te controleren.",
    "Mehr als 5.000 Positionen. BORVAT muss die vollständige Liste prüfen.",
    "Plus de 5 000 lignes. Demandez à BORVAT de vérifier la liste complète.",
    "More than 5,000 lines. Ask BORVAT to verify the complete list.",
    "تجاوز العدد ٥٬٠٠٠ بند. اطلب من BORVAT مراجعة القائمة الكاملة.",
  ],
};
