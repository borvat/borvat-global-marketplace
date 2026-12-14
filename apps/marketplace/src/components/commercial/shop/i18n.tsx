import { createContext, useContext } from "react";
import { de, fr } from "./european-copy";
import type { BuyerCountry, MarketLanguage } from "../../../../../../packages/markets/index.mjs";
import { vatRate } from "../../../lib/commercial/shop-pricing";
import { catalogText, translated } from "../../../lib/commercial/catalog-locale";
import { storefrontCopy } from "./storefront-copy";
import { nl, type ShopText } from "./nl";
import { CONNECTED_TEST_COMMERCE } from "../../../lib/commercial/runtime-mode";
export type ShopLanguage = MarketLanguage;
export const CountryContext = createContext<BuyerCountry>("NL");
export const ShopLanguageContext = createContext<ShopLanguage>("nl");
// Dutch is the source language: secondary dictionaries inherit every key and
// only override the strings they translate.
export const en: ShopText = {
  ...nl,
  testBanner: "TEST ENVIRONMENT · Synthetic products · No real payment or delivery",
  skipLink: "Skip to content",
  tagline: "Discover together. Sell independently.",
  searchLabel: "Search products",
  searchPlaceholder: "What are you looking for?",
  searchButton: "Search",
  suggestions: "Search suggestions",
  cart: "Basket",
  orders: "My test orders",
  country: "Country",
  nl: "Netherlands",
  be: "Belgium",
  loading: "Loading products…",
  loadError: "Products could not be loaded.",
  retry: "Try again",
  noResults: "No products found",
  noResultsHint: "Check the spelling, try fewer words or clear the filters.",
  clearFilters: "Clear filters",
  results: (n) => `${n} ${n === 1 ? "result" : "results"}`,
  category: "Category",
  all: "All",
  price: "Price (€)",
  min: "From",
  max: "To",
  apply: "Apply",
  inStock: "Available now only",
  sort: "Sort",
  sortTitle: "Name (A–Z)",
  sortPrice: "Price low to high",
  sortPriceDesc: "Price high to low",
  filters: "Filters",
  from: "From",
  inStockLabel: "In stock",
  lowStock: (n) => `Only ${n} left`,
  outOfStock: "Unavailable",
  mediaMissing: "Temporary image · original unavailable",
  addToCart: "Add to basket",
  added: "Added to your basket.",
  viewCart: "View basket",
  quantity: "Quantity",
  decrease: "Decrease",
  increase: "Increase",
  remove: "Remove",
  soldBy: "Seller",
  demoSeller: "Synthetic seller",
  variant: "Variant and pack",
  perPack: (n) => (n === 1 ? "each" : `per pack of ${n}`),
  specs: "Specifications",
  description: "Description",
  noReviews: "No reviews yet. This test shop has no verified purchases or ratings.",
  shippingTitle: "Shipping (test)",
  standard: "Standard",
  express: "Express",
  freeFrom: "free from",
  free: "Free",
  notFoundProduct: "This product could not be found.",
  backToShop: "Continue shopping",
  emptyCart: "Your basket is empty",
  emptyCartHint: "Explore the test collection and add a product.",
  overview: "Summary",
  subtotal: "Subtotal",
  shipping: "Shipping",
  total: "Total",
  vatIncluded: "including VAT (21%)",
  toCheckout: "Continue to checkout",
  freeShippingLeft: (amount) => `${amount} until free standard shipping.`,
  freeShippingReached: "Your order qualifies for free standard shipping.",
  checkoutTitle: "Guest checkout",
  testNotice:
    "This is an isolated test order. No real money is charged, no goods are delivered and no production data is used.",
  yourDetails: "Your details",
  address: "Delivery address",
  shippingMethod: "Shipping method",
  paymentMethod: "Payment method (test)",
  testIdeal: "iDEAL (test)",
  testIdealHint: "Simulated. You will not be redirected to a bank.",
  testCard: "Card (test)",
  testCardHint: "Simulated. No card details are requested or stored.",
  acceptTest: "I understand this is a test order with no real payment or delivery.",
  placeOrder: "Place test order",
  placing: "Saving your test order…",
  fixErrors: "Please check the highlighted fields.",
  confirmationTitle: "Your test order has been received",
  orderNumber: "Order number",
  orderNotFound: "This test order was not found in this browser.",
  noOrders: "You have no test orders yet.",
  deliveryTo: "Deliver to",
  footer: "BORVAT test shop · Prices in euro",
  footerNote: "This demonstration is not connected to inventory or accounting services.",
  workbench: "Seller and administration · test workspace",
  pageNotFound: "Page not found",
};
export const ar: ShopText = {
  ...nl,
  testBanner: "بيئة اختبار · منتجات مصطنعة · لا دفع حقيقي ولا توصيل فعلي",
  skipLink: "انتقل إلى المحتوى",
  tagline: "نكتشف معاً. ونبيع باستقلالية.",
  searchLabel: "البحث عن منتجات",
  searchPlaceholder: "عمّ تبحث؟",
  searchButton: "بحث",
  suggestions: "اقتراحات البحث",
  cart: "السلة",
  orders: "طلباتي التجريبية",
  country: "البلد",
  nl: "هولندا",
  be: "بلجيكا",
  loading: "جارٍ تحميل المنتجات…",
  loadError: "تعذّر تحميل المنتجات.",
  retry: "إعادة المحاولة",
  noResults: "لا توجد منتجات مطابقة",
  noResultsHint: "تحقّق من الكتابة أو استخدم كلمات أقل أو امسح عوامل التصفية.",
  clearFilters: "مسح التصفية",
  results: (n) => `${n} نتيجة`,
  category: "الفئة",
  all: "الكل",
  price: "السعر (€)",
  min: "من",
  max: "إلى",
  apply: "تطبيق",
  inStock: "المتاح حالياً فقط",
  sort: "الترتيب",
  sortTitle: "الاسم",
  sortPrice: "السعر من الأقل",
  sortPriceDesc: "السعر من الأعلى",
  filters: "التصفية",
  from: "ابتداءً من",
  inStockLabel: "متوفر",
  lowStock: (n) => `متبقي ${n} فقط`,
  outOfStock: "غير متاح",
  mediaMissing: "صورة مؤقتة · الأصل غير متاح",
  addToCart: "أضف إلى السلة",
  added: "أُضيف إلى السلة.",
  viewCart: "عرض السلة",
  quantity: "الكمية",
  decrease: "تقليل",
  increase: "زيادة",
  remove: "حذف",
  soldBy: "البائع",
  demoSeller: "بائع مصطنع للاختبار",
  variant: "الخيار والباقة",
  perPack: (n) => (n === 1 ? "للقطعة" : `للباقة المكوّنة من ${n}`),
  specs: "المواصفات",
  description: "الوصف",
  noReviews: "لا توجد تقييمات بعد. لا نعرض تقييمات أو نجوماً دون مشتريات موثقة.",
  shippingTitle: "الشحن التجريبي",
  standard: "عادي",
  express: "سريع",
  freeFrom: "مجاني ابتداءً من",
  free: "مجاني",
  notFoundProduct: "لم يُعثر على هذا المنتج.",
  backToShop: "متابعة التسوق",
  emptyCart: "سلتك فارغة",
  emptyCartHint: "تصفّح مجموعة الاختبار وأضف منتجاً.",
  overview: "الملخص",
  subtotal: "المجموع الفرعي",
  shipping: "تكلفة الشحن",
  total: "الإجمالي",
  vatIncluded: "منها ضريبة القيمة المضافة (21٪)",
  toCheckout: "المتابعة لإتمام الطلب",
  freeShippingLeft: (amount) => `متبقي ${amount} للشحن العادي المجاني.`,
  freeShippingReached: "طلبك مؤهل للشحن العادي المجاني.",
  checkoutTitle: "إتمام الطلب كضيف",
  testNotice:
    "هذا طلب اختبار معزول. لا يُحصّل مال حقيقي ولا تُرسل بضائع ولا تُستخدم بيانات الإنتاج.",
  yourDetails: "بياناتك",
  address: "عنوان التوصيل",
  shippingMethod: "طريقة الشحن",
  paymentMethod: "طريقة الدفع التجريبية",
  testIdeal: "iDEAL تجريبي",
  testIdealHint: "محاكاة فقط. لن تُحوّل إلى البنك.",
  testCard: "بطاقة تجريبية",
  testCardHint: "محاكاة فقط. لا نطلب بيانات بطاقة ولا نخزنها.",
  acceptTest: "أفهم أنه طلب اختبار دون دفع حقيقي أو توصيل فعلي.",
  placeOrder: "حفظ طلب الاختبار",
  placing: "جارٍ حفظ طلب الاختبار…",
  fixErrors: "يرجى مراجعة الحقول المحددة.",
  confirmationTitle: "تم استلام طلب الاختبار",
  orderNumber: "رقم الطلب",
  orderNotFound: "لم يُعثر على هذا الطلب التجريبي في هذا المتصفح.",
  noOrders: "لا توجد طلبات اختبار بعد.",
  deliveryTo: "التوصيل إلى",
  footer: "متجر BORVAT التجريبي · الأسعار باليورو",
  footerNote: "هذه الواجهة التجريبية غير متصلة بخدمات المخزون والمحاسبة.",
  workbench: "مساحة البائع والإدارة التجريبية",
  pageNotFound: "الصفحة غير موجودة",
};
export const dictionaries = { nl, de, fr, en, ar };
export const countryNames = {
  NL: "Nederland",
  DE: "Duitsland",
  BE: "België",
  FR: "Frankrijk",
} as const;
export const languageNames = {
  nl: "Nederlands",
  de: "Deutsch",
  fr: "Français",
  en: "English",
  ar: "العربية",
} as const;
export function useShopLanguage() {
  return useContext(ShopLanguageContext);
}
function useLocale() {
  return useShopLanguage() + "-" + useContext(CountryContext);
}
export function useShopMoney() {
  const formatter = new Intl.NumberFormat(useLocale(), { style: "currency", currency: "EUR" });
  return (cents: number) => formatter.format(cents / 100);
}
export function useShopDate() {
  const country = useContext(CountryContext);
  const city = { NL: "Amsterdam", BE: "Brussels", DE: "Berlin", FR: "Paris" }[country];
  return new Intl.DateTimeFormat(useLocale(), {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/" + city,
  });
}
const dutchStatuses: Record<string, string> = {
  guest: "Gast",
  seller: "Verkoper",
  admin: "Beheerder",
  approved: "Goedgekeurd",
  suspended: "Opgeschort",
  review: "Ter beoordeling",
  pending: "In behandeling",
  not_started: "Niet gestart",
  succeeded: "Geslaagd",
  failed: "Mislukt",
  cancelled: "Geannuleerd",
  refunded: "Terugbetaald",
  refund_pending: "Terugbetaling in behandeling",
  pending_reservation: "Reservering in behandeling",
  reservation_rejected: "Reservering geweigerd",
  reserved: "Gereserveerd",
  picked: "Verzameld",
  packed: "Verpakt",
  partially_shipped: "Gedeeltelijk verzonden",
  shipped: "Leverbon geboekt",
  invoiced: "Factuur geboekt",
  receipted: "Ontvangst geboekt",
  return_requested: "Nieuwe retour gemeld",
  returned: "Retour ontvangen",
  credited: "Creditnota geboekt",
  refund_recorded: "Terugbetaling geboekt",
  "feedback-submit": "Review ontvangen",
  "feedback-decision": "Review bijgewerkt",
  "product-recall": "Terugroepactie",
  "recall-seen": "Gelezen door de koper",
  "offer-price": "Prijswijziging",
  "command-check": "Bevestiging opgevraagd",
  "command-result": "Resultaat van controle vastgelegd",
  "delivery-propose": "Verzendtarief voorgesteld",
  "delivery-approve": "Verzendtarief goedgekeurd",
  "delivery-decline": "Tariefvoorstel afgewezen",
  "delivery-withdraw": "Tariefvoorstel ingetrokken",
  "offer-publish": "Aanbod gepubliceerd",
  "offer-submit": "Ter beoordeling ingediend",
  "offer-return": "Terug naar concept",
  "seller-review": "Winkel beoordeeld",
  "order-created": "Bestelling aangemaakt",
  "simulator-payment": "Betaling gesimuleerd",
  "provider-refund": "Testterugbetaling bevestigd",
  "provider-refund-total": "Volledige terugbetaling",
  "payment-intent": "Betaling gestart",
  "provider-payment": "Betaalstatus bijgewerkt",
  inspect: "Retourcontrole",
  "test-shipment": "Pakketstatus bijgewerkt",
  "payment-exception": "Betaalverschil",
  "application-accepted": "Winkel toegelaten",
  "application-submitted": "Aanvraag ingediend",
  "application-changes": "Aanpassing gevraagd",
  "payment-review-claim": "Controle toegewezen",
  "payment-review-escalate": "Nader onderzoek nodig",
  "payment-review-verify": "Betaling gecontroleerd",
  "test-day-bank": "Bankstuk gekoppeld",
  "test-day-provider": "Gecorrigeerde opgave aanvaard",
  "test-day-close": "Dagcontrole afgerond",
  "withdrawal-received": "Herroeping ontvangen",
  "withdrawal-seen": "Herroeping bekeken",
  "return-notice": "Retour gemeld",
  "return-notice-seen": "Retourmelding bekeken",
  login: "Aangemeld",
  initialize: "Ingesteld",
};
export function copyFor(source: string, language: MarketLanguage) {
  if (language === "nl" && Object.hasOwn(dutchStatuses, source)) return dutchStatuses[source];
  return translated(storefrontCopy, source, language) ?? catalogText(source, language);
}
export function useShopCopy() {
  const language = useShopLanguage();
  return (source: string) => copyFor(source, language);
}
export function useShopText(destination?: BuyerCountry): ShopText {
  const language = useShopLanguage(),
    country = useContext(CountryContext);
  const text = dictionaries[language];
  return {
    ...text,
    vatIncluded: CONNECTED_TEST_COMMERCE
      ? copyFor("Testcatalogus zonder btw", language)
      : text.vatIncluded.replace("21", String(vatRate(destination ?? country))),
    footerNote: CONNECTED_TEST_COMMERCE
      ? copyFor(
          "Testserver voor voorraad en boekhouding. Betaling gesimuleerd, zonder vervoerder.",
          language,
        )
      : text.footerNote,
  };
}

export function usePaymentCopy() {
  const t = useShopText(),
    copy = useShopCopy();
  return {
    "test-ideal": [t.testIdeal, t.testIdealHint],
    "test-card": [t.testCard, t.testCardHint],
    "test-bancontact": ["Bancontact " + copy("(test)"), t.testIdealHint],
    "test-transfer": [copy("Bankoverschrijving (test)"), t.testIdealHint],
  } as const;
}
