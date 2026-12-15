export const COUNTRIES: readonly ["NL", "DE", "BE", "FR"];
export const LANGUAGES: readonly ["nl", "de", "fr", "en", "ar"];
export type BuyerCountry = (typeof COUNTRIES)[number];
export type MarketLanguage = (typeof LANGUAGES)[number];
export const MARKETS: Readonly<
  Record<
    BuyerCountry,
    {
      language: MarketLanguage;
      postalExample: string;
      postal: RegExp;
      testVat: number;
    }
  >
>;
export function isCountry(input: unknown): input is BuyerCountry;
export function isLanguage(input: unknown): input is MarketLanguage;
export function marketFromParams(params: URLSearchParams): {
  country: BuyerCountry;
  language: MarketLanguage;
  locale: string;
};
export function acceptsPostalCode(country: BuyerCountry, code: string): boolean;
export function acceptsPhone(phone: string, country: BuyerCountry): boolean;
export function streetLine(input: {
  country: BuyerCountry;
  street: string;
  houseNumber: string;
  addition: string;
}): string;
