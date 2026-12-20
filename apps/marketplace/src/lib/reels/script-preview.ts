import type { ApprovedOfferSnapshot, ReelVariant } from "./domain";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";

/** Local storyboard, distinct from the existing rendering/queue contract.
 * Product copy is quoted verbatim. Templates contain no price, delivery
 * deadline, medical benefit or unsupported feature. */
const wording = {
  nl: [
    "Ontdek",
    "Bekijk deze uitvoering in gebruik",
    "Wat zit er in de verpakking?",
    "Bekijk de details bij BORVAT.",
  ],
  de: [
    "Entdecke",
    "Sieh dir diese Variante im Einsatz an",
    "Was ist in der Packung enthalten?",
    "Alle Details bei BORVAT.",
  ],
  fr: [
    "Découvrez",
    "Voyez ce modèle en situation",
    "Que contient le lot ?",
    "Voir les détails sur BORVAT.",
  ],
  en: ["Discover", "See this version in use", "What comes in the pack?", "View details on BORVAT."],
  ar: [
    "تعرّف على",
    "شاهد هالخيار أثناء الاستخدام",
    "شو بتحتوي العبوة؟",
    "شوف التفاصيل على BORVAT.",
  ],
} as const;
export type ScriptLanguage = keyof typeof wording;
export type PreviewLine = { key: ReelVariant; text: string };
export function scriptPreview(
  offer: ApprovedOfferSnapshot,
  language: ScriptLanguage,
): PreviewLine[] {
  const claims = offer.approvedClaims ?? [];
  if (
    !Object.hasOwn(wording, language) ||
    offer.isActive !== true ||
    offer.offerState !== "published" ||
    !Number.isSafeInteger(offer.stock) ||
    offer.stock < 1 ||
    !Number.isSafeInteger(offer.packQuantity) ||
    offer.packQuantity < 1 ||
    !Array.isArray(claims) ||
    ![offer.title, offer.variantName, ...claims].every(
      (t) =>
        typeof t === "string" &&
        t.trim() &&
        !hasContact(t) &&
        !/[<>\u202a-\u202e\u2066-\u2069]/u.test(t),
    )
  )
    throw new Error("preview_input_unavailable");
  const [intro, demo, question, close] = wording[language];
  const identity = `${offer.title} · ${offer.variantName} · ×${offer.packQuantity}`;
  const fact = claims[0]?.trim();
  const detail = fact ? fact + (/[.!?؟]$/u.test(fact) ? " " : ". ") : "";
  return [
    { key: "introduction", text: `${intro} ${identity}. ${close}` },
    {
      key: "real_use",
      text: `${demo} · ${identity}. ${detail}${close}`,
    },
    { key: "pre_purchase_question", text: `${question} ${identity}. ${close}` },
  ];
}
