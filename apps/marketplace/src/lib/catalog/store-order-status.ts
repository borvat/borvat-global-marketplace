import { labels, type StoreMarket } from "./store-market";
// Dutch, German, French, English and optional Arabic.
export const statusLabels = labels({
  pending: ["In afwachting", "Ausstehend", "En attente", "Pending", "قيد الانتظار"],
  new: ["Ontvangen", "Eingegangen", "Commande reçue", "Order received", "استلمنا الطلب"],
  paid: ["Betaald", "Bezahlt", "Payée", "Paid", "مدفوع"],
  processing: ["In verwerking", "In Bearbeitung", "En préparation", "Processing", "قيد التجهيز"],
  shipped: ["Verzonden", "Versandt", "Expédiée", "Shipped", "تم الشحن"],
  delivered: ["Geleverd", "Zugestellt", "Livrée", "Delivered", "تم التوصيل"],
  cancelled: ["Geannuleerd", "Storniert", "Annulée", "Cancelled", "أُلغي"],
  unknown: [
    "Status onbekend",
    "Status unbekannt",
    "État inconnu",
    "Status unknown",
    "الحالة غير معروفة",
  ],
});
export function orderState(status: string, language: StoreMarket["language"]) {
  const table = statusLabels[language];
  return Object.hasOwn(table, status) ? table[status as keyof typeof table] : table.unknown;
}
