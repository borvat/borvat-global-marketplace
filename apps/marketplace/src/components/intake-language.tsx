import { useState } from "react";
import { Languages } from "lucide-react";

const names = { nl: "Nederlands", de: "Deutsch", fr: "Français", en: "English" };
export type IntakeLanguage = keyof typeof names;
export type Words = [nl: string, de: string, fr: string, en: string];
export const controlStyle =
  "h-auto min-h-11 whitespace-normal rounded-xl py-2.5 text-center font-semibold leading-snug";
export const inputStyle =
  "mt-1.5 block min-h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 py-2 text-base font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed";
export function useIntakeLanguage() {
  const [lang, setLang] = useState<IntakeLanguage>("nl");
  const t = (...texts: Words) =>
    texts[lang === "nl" ? 0 : lang === "de" ? 1 : lang === "fr" ? 2 : 3];
  return {
    t,
    lang,
    selector: (
      <label className="flex items-center gap-2 font-semibold">
        <Languages aria-hidden size={18} />
        <span className="sr-only">{t("Taal", "Sprache", "Langue", "Language")}</span>
        <select
          className="min-h-11 rounded-xl border bg-card px-2 font-semibold"
          value={lang}
          onChange={(e) => setLang(e.target.value as IntakeLanguage)}
        >
          {Object.entries(names).map(([code, name]) => (
            <option key={code} lang={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
    ),
  };
}
export type Translate = ReturnType<typeof useIntakeLanguage>["t"];
