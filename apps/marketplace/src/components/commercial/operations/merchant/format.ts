import { useShopLanguage, useShopMoney, useShopDate } from "../../shop/i18n";
import { lexicon } from "./words";
const indices = { nl: 0, de: 1, fr: 2, en: 3, ar: 4 } as const;
export type MerchantWord = keyof typeof lexicon;
export function useMerchant() {
  const language = useShopLanguage(),
    money = useShopMoney(),
    instant = useShopDate();
  const calendar = (weekday = false) =>
    new Intl.DateTimeFormat(language, {
      timeZone: "Europe/Amsterdam",
      month: "short",
      day: "numeric",
      year: "numeric",
      ...(weekday ? { weekday: "long" as const } : {}),
    });
  const short = calendar(),
    long = calendar(true);
  return {
    language,
    money,
    t: (word: MerchantWord) => lexicon[word][indices[language]],
    time: (at: number) => instant.format(at),
    date: (value: string | number, weekday = false) =>
      (weekday ? long : short).format(
        typeof value === "number" ? value : new Date(value + "T12:00:00Z"),
      ),
  };
}
