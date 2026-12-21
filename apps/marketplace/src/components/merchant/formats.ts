export const languages = {
  nl: "Nederlands",
  de: "Deutsch",
  fr: "Français",
  en: "English",
  ar: "العربية",
};
export type Lang = keyof typeof languages;
export type Words = [nl: string, de: string, fr: string, en: string, ar: string];
export function formats(lang: Lang) {
  const locale = { nl: "nl-NL", de: "de-DE", fr: "fr-FR", en: "en-IE", ar: "ar" }[lang];
  const euro = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Amsterdam",
  });
  const index = { nl: 0, de: 1, fr: 2, en: 3, ar: 4 }[lang];
  return {
    lang,
    t: (...w: Words) => w[index],
    amount: (n: number) => euro.format(n / 100),
    num: (n: number) => number.format(n),
    time: (n: string | number) => date.format(new Date(n)),
  };
}
export type Formats = ReturnType<typeof formats>;
