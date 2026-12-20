import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, RefreshCw, Languages } from "lucide-react";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { action, field, panel } from "./frame";

const languages = { nl: "Nederlands", de: "Deutsch", fr: "Français", en: "English", ar: "العربية" };
type Lang = keyof typeof languages;
type Words = [nl: string, de: string, fr: string, en: string, ar: string];
function formats(lang: Lang) {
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
export function SellerReport<T>({
  title,
  scope,
  load,
  children,
}: {
  title: Words;
  scope: string;
  load: (owner: string) => Promise<T>;
  children: (data: T, f: Formats) => ReactNode;
}) {
  const [lang, change] = useState<Lang>("nl");
  const f = formats(lang),
    { t } = f;
  const actor = useVerifiedBuyer();
  const q = useQuery({
    queryKey: ["seller-info", scope, actor.id],
    enabled: !!actor.id,
    retry: false,
    gcTime: 0,
    queryFn: () => {
      if (!actor.id) throw Error("account");
      return load(actor.id);
    },
  });
  const text = t(...title);
  return (
    <section
      className="min-h-screen bg-slate-50 text-slate-900 [overflow-wrap:anywhere]"
      dir={lang === "ar" ? "rtl" : "ltr"}
      lang={lang}
      aria-labelledby="report-name"
    >
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/seller/dashboard"
            className="inline-flex min-h-11 items-center gap-2 font-bold text-brand underline underline-offset-4"
          >
            <ArrowLeft aria-hidden size={16} className="rtl:rotate-180" />
            {t(
              "Verkoopaccount",
              "Verkaufskonto",
              "Compte vendeur",
              "Seller account",
              "حساب البائع",
            )}
          </Link>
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
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 id="report-name" className="text-3xl font-extrabold tracking-tight">
            {text}
          </h1>
          <button
            type="button"
            className={action}
            disabled={q.isFetching || !actor.id}
            onClick={() => void q.refetch()}
          >
            <RefreshCw size={17} aria-hidden />
            {t("Vernieuwen", "Aktualisieren", "Actualiser", "Refresh", "تحديث")}
          </button>
        </div>
        {actor.phase === "loading" || q.isFetching ? (
          <p role="status">
            {t(
              "Gegevens controleren…",
              "Daten werden geprüft…",
              "Vérification en cours…",
              "Checking access and data…",
              "جارٍ التحقق من البيانات…",
            )}
          </p>
        ) : !actor.id || !q.isSuccess ? (
          <p role="alert" className={panel}>
            {t(
              "Dit overzicht kan niet worden opgehaald. Controleer je verkoopaccount en probeer het opnieuw.",
              "Die Übersicht konnte nicht geladen werden. Prüfe dein Verkaufskonto und versuche es erneut.",
              "Ce rapport est indisponible. Vérifiez votre compte vendeur et réessayez.",
              "This report is unavailable. Check your seller account and try again.",
              "تعذّر تحميل التقرير. تحقّق من حساب البائع وحاول مجدداً.",
            )}
          </p>
        ) : (
          <div key={actor.id} className="space-y-5">
            {children(q.data, f)}
          </div>
        )}
      </div>
    </section>
  );
}

export function Segment<T>({
  rows,
  f,
  children,
}: {
  rows: T[];
  f: Formats;
  children: (slice: T[]) => ReactNode;
}) {
  const [requested, go] = useState(0);
  const count = 12,
    page = Math.min(requested, Math.max(0, Math.ceil(rows.length / count) - 1)),
    start = page * count;
  const { t, num } = f;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span role="status" dir={rows.length ? "ltr" : undefined} className="text-sm font-bold">
          {rows.length
            ? `${num(start + 1)} – ${num(Math.min(start + count, rows.length))} / ${num(rows.length)}`
            : t(
                "Geen resultaten",
                "Keine Ergebnisse",
                "Aucun résultat",
                "No results",
                "لا توجد نتائج",
              )}
        </span>
        {rows.length > count && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={action} disabled={!page} onClick={() => go(page - 1)}>
              {t("Vorige", "Zurück", "Précédent", "Previous", "السابق")}
            </button>
            <button
              type="button"
              className={action}
              disabled={start + count >= rows.length}
              onClick={() => go(page + 1)}
            >
              {t("Volgende", "Weiter", "Suivant", "Next", "التالي")}
            </button>
          </div>
        )}
      </div>
      {children(rows.slice(start, start + count))}
    </>
  );
}
