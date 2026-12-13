import type { MarketLanguage } from "./index.mjs";
export type ProductContact = { name: string; address: string; email: string };
export type ProductSheet = {
  productId: string;
  model: string;
  restricted: boolean;
  manufacturer: ProductContact;
  responsible: ProductContact;
  instruction: Record<"nl" | "de" | "fr", string> &
    Partial<Record<MarketLanguage, string>>;
};
export function demoProduct(productId: string): ProductSheet;
