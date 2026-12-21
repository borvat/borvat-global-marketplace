import { Languages } from "lucide-react";
import { languages, type Lang, type Formats } from "./formats";
import { field } from "./frame";

export function LanguageField({ f, change }: { f: Formats; change: (value: Lang) => void }) {
  const { lang, t } = f;
  return (
    <label className="flex max-w-full items-center gap-2">
      <Languages aria-hidden size={18} />
      <span className="sr-only">{t("Taal", "Sprache", "Langue", "Language", "اللغة")}</span>
      <select
        value={lang}
        onChange={(e) => change(e.currentTarget.value as Lang)}
        className={field + " mt-0"}
      >
        {Object.entries(languages).map(([v, name]) => (
          <option key={v} lang={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
