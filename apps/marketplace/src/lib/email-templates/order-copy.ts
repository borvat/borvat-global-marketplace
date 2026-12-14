import type { MarketLanguage } from "../../../../../packages/markets/index.mjs";

export type NoticeStatus = "processing" | "shipped" | "delivered";

export interface OrderEmailData {
  siteUrl: string;
  orderNumber: string;
  customerName: string;
  items: { title: string; quantity: number }[];
  /** Display amount of the items in this update. It can cover only one seller. */
  orderTotal: string;
  trackingCarrier?: string;
  trackingCode?: string;
  trackingUrl?: string;
  language?: MarketLanguage;
}

type Copy = {
  order: string;
  greeting: string;
  itemTotal: string;
  track: string;
  open: string;
  guidance: string;
} & Record<NoticeStatus, readonly [title: string, explanation: string]>;

export const ORDER_COPY = {
  nl: {
    order: "Bestelling",
    greeting: "Hallo",
    itemTotal: "Totaal voor deze artikelen",
    track: "Volg je pakket",
    open: "Bekijk je bestelling",
    guidance: "De vervoerder kan even nodig hebben om de eerste scan te verwerken.",
    processing: [
      "We maken je bestelling klaar",
      "De verkoper maakt de onderstaande artikelen klaar voor verzending.",
    ],
    shipped: ["Je pakket is onderweg", "De verkoper heeft de onderstaande artikelen verzonden."],
    delivered: [
      "Je pakket is bezorgd",
      "De onderstaande artikelen zijn gemeld als bezorgd. Controleer je bestelgegevens als je iets mist.",
    ],
  },
  de: {
    order: "Bestellung",
    greeting: "Hallo",
    itemTotal: "Summe dieser Artikel",
    track: "Sendung verfolgen",
    open: "Bestellung ansehen",
    guidance: "Es kann etwas dauern, bis der erste Scan beim Paketdienst sichtbar ist.",
    processing: [
      "Deine Bestellung wird vorbereitet",
      "Der Verkäufer bereitet die folgenden Artikel für den Versand vor.",
    ],
    shipped: ["Dein Paket ist unterwegs", "Der Verkäufer hat die folgenden Artikel verschickt."],
    delivered: [
      "Dein Paket wurde zugestellt",
      "Die folgenden Artikel wurden als zugestellt gemeldet. Falls etwas fehlt, prüfe bitte deine Bestelldetails.",
    ],
  },
  fr: {
    order: "Commande",
    greeting: "Bonjour",
    itemTotal: "Total de ces articles",
    track: "Suivre le colis",
    open: "Voir ma commande",
    guidance: "Le premier suivi peut mettre un peu de temps à apparaître chez le transporteur.",
    processing: [
      "Votre commande est en préparation",
      "Le vendeur prépare les articles ci-dessous pour l’expédition.",
    ],
    shipped: ["Votre colis est en route", "Le vendeur a expédié les articles ci-dessous."],
    delivered: [
      "Votre colis a été livré",
      "Les articles ci-dessous sont indiqués comme livrés. S’il manque quelque chose, consultez le détail de votre commande.",
    ],
  },
  en: {
    order: "Order",
    greeting: "Hello",
    itemTotal: "Total for these items",
    track: "Track your parcel",
    open: "View your order",
    guidance: "The carrier may take a little time to process the first scan.",
    processing: ["We’re preparing your order", "The seller is preparing these items for dispatch."],
    shipped: ["Your parcel is on its way", "The seller has dispatched these items."],
    delivered: [
      "Your parcel has been delivered",
      "These items have been marked as delivered. If anything is missing, check your order details.",
    ],
  },
  ar: {
    order: "الطلب",
    greeting: "مرحباً",
    itemTotal: "مجموع هذه المنتجات",
    track: "تتبّع الشحنة",
    open: "عرض الطلب",
    guidance: "قد تستغرق شركة الشحن بعض الوقت لإظهار أول تحديث للتتبّع.",
    processing: ["طلبك قيد التجهيز", "يجهّز البائع المنتجات التالية للشحن."],
    shipped: ["شحنتك في الطريق", "شحن البائع المنتجات التالية."],
    delivered: [
      "تمّ تسليم شحنتك",
      "سُجّلت المنتجات التالية كمُسلّمة. راجع تفاصيل طلبك إذا كان هناك منتج ناقص.",
    ],
  },
} as const satisfies Record<MarketLanguage, Copy>;
