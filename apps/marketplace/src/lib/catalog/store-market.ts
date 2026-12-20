import {
  COUNTRIES,
  isCountry,
  isLanguage,
  MARKETS,
  type BuyerCountry,
  type MarketLanguage,
} from "../../../../../packages/markets/index.mjs";
import { internalDestination } from "../identity-screen";

export const countries = COUNTRIES;
export type StoreQuery = { country?: BuyerCountry; lang?: MarketLanguage };
export type StoreMarket = { country: BuyerCountry; language: MarketLanguage; locale: string };
export function marketQuery(raw: object): StoreQuery {
  const values = raw as Record<string, unknown>;
  return {
    ...(isCountry(values.country) ? { country: values.country } : {}),
    ...(isLanguage(values.lang) ? { lang: values.lang } : {}),
  };
}
export function readMarket(raw: object): StoreMarket {
  const preferred = marketQuery(raw);
  const country = preferred.country ?? "NL";
  const language = preferred.lang ?? MARKETS[country].language;
  return { country, language, locale: language + "-" + country };
}
export function marketKey(raw: object) {
  const { country, language } = readMarket(raw);
  return country + "-" + language;
}
export function selectCountry(country: BuyerCountry, current: MarketLanguage) {
  return readMarket({
    country,
    lang: country === "BE" && current === "fr" ? "fr" : MARKETS[country].language,
  });
}

// Only this deliberately small pair follows internal links. Always let the
// next route control its own filters. Default links stay free of query noise.
export function marketSearch<T extends object>({
  search,
  next,
}: {
  search: T;
  next: (value: T) => T;
}): T {
  const result = next(search);
  const { country, lang, ...rest } = { ...marketQuery(search), ...result };
  return { ...rest, ...marketQuery({ country, lang }) } as T;
}

const shopper =
  /^\/(?:(?:cart|account|orders|search|wishlist|checkout|reels)(?:\/)?|account\/support(?:\/[^/]+)?\/?|(?:store|product|c)\/[^/]+\/?)?$/;
export function isShoppingPath(path: string) {
  return shopper.test(path) || path === "/auth";
}
export function storeTarget(raw: unknown, market: StoreQuery) {
  const target = internalDestination(raw);
  const prefs = marketQuery(market);
  if (!prefs.country && !prefs.lang) return target;
  const url = new URL(target, "https://store.invalid");
  if (!shopper.test(url.pathname)) return target;
  url.searchParams.delete("country");
  url.searchParams.delete("lang");
  for (const [key, value] of Object.entries(prefs)) url.searchParams.set(key, value);
  return internalDestination(url.pathname + url.search + url.hash);
}

export const localLanguage = {
  nl: "Nederlands",
  de: "Deutsch",
  fr: "Français",
  en: "English",
  ar: "العربية",
} as const;
export type Translations = Record<string, readonly [string, string, string, string, string]>;
export function labels<T extends Translations>(source: T) {
  type Messages = { readonly [K in keyof T]: string };
  function at(i: number): Messages {
    return Object.freeze(
      Object.fromEntries(Object.entries(source).map(([key, row]) => [key, row[i]])),
    ) as Messages;
  }
  return { nl: at(0), de: at(1), fr: at(2), en: at(3), ar: at(4) };
}
export const countryNames = labels({
  NL: ["Nederland", "Niederlande", "Pays-Bas", "Netherlands", "هولندا"],
  DE: ["Duitsland", "Deutschland", "Allemagne", "Germany", "ألمانيا"],
  BE: ["België", "Belgien", "Belgique", "Belgium", "بلجيكا"],
  FR: ["Frankrijk", "Frankreich", "France", "France", "فرنسا"],
});
export function storeMoney(cents: number, market: StoreMarket) {
  return new Intl.NumberFormat(market.locale, { style: "currency", currency: "EUR" }).format(
    cents / 100,
  );
}
