import { acceptsPhone, type MarketLanguage } from "../../../../packages/markets/index.mjs";

// These are public entry pages, not carrier integrations. No tracking code,
// postcode or account identifier is ever embedded in the target. An unknown
// or unverified carrier keeps the reference but gets no clickable destination.
export const carriers = [
  "PostNL",
  "DHL",
  "DPD",
  "UPS",
  "GLS",
  "bpost",
  "La Poste",
  "Anders",
] as const;
export type Carrier = (typeof carriers)[number];
const directory: Partial<Record<Carrier, Partial<Record<MarketLanguage, string>>>> = {
  PostNL: { nl: "https://www.postnl.nl/tracktrace/" },
  DHL: {
    nl: "https://www.dhl.com/nl-nl/home/traceren.html",
    de: "https://www.dhl.com/de-de/home/sendungsverfolgung.html",
    fr: "https://www.dhl.com/fr-fr/home/suivi.html",
    en: "https://www.dhl.com/nl-en/home/tracking.html",
  },
  DPD: {
    nl: "https://www.dpd.com/nl/nl/ontvangen/volgen/",
    de: "https://www.dpd.com/de/de/empfangen/sendungsverfolgung-und-live-tracking/",
    fr: "https://www.dpd.com/be/fr/recevoir-colis/suivre-votre-colis/",
  },
  GLS: { nl: "https://www.gls-info.nl/tracking" },
  bpost: { nl: "https://track.bpost.cloud/btr/web/#/home" },
  "La Poste": { fr: "https://www.laposte.fr/outils/suivre-vos-envois" },
};

export function carrierName(value: unknown): Carrier | null {
  if (typeof value !== "string" || value.length > 50) return null;
  const name = value.trim().toLowerCase();
  return carriers.find((k) => k.toLowerCase() === name) ?? null;
}

// Structured carrier identifiers can include a long digit string. A generic
// message filter would discard those. Keep only a single short ASCII token.
// Carrier ownership of a given reference requires separate provider evidence.
export function trackingCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const code = value.trim();
  if (
    !/^[a-zA-Z0-9][a-zA-Z0-9-]{2,46}[a-zA-Z0-9]$/.test(code) ||
    code.includes("--") ||
    acceptsPhone(code, "DE")
  )
    return null;
  return code;
}

export function publicTracking(name: unknown, reference: unknown, language: MarketLanguage = "nl") {
  const carrier = carrierName(name);
  const code = trackingCode(reference);
  const pages = carrier && code ? directory[carrier] : undefined;
  const link = pages?.[language] ?? pages?.nl ?? pages?.fr ?? null;
  return { carrier, code, link };
}

// The render-only preview has a reserved first-party .test fixture. No live
// site or persisted seller URL is eligible. Compare with a constructed path.
// A valid reference remains readable when a link is withheld.
export function previewTrackingLink(
  siteUrl: string,
  value: string | undefined,
  code: string | null,
) {
  if (!code || !value || !URL.canParse(siteUrl)) return null;
  const site = new URL(siteUrl);
  if (
    site.protocol !== "https:" ||
    !site.hostname.endsWith(".test") ||
    site.port ||
    site.username ||
    site.password
  )
    return null;
  const canonical = "https://post." + site.hostname + "/track/" + code;
  return value === canonical ? canonical : null;
}
