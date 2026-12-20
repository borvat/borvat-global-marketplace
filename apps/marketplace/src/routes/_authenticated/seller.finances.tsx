import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import {
  ArrowLeft,
  Calculator,
  ChartNoAxesCombined,
  FileText,
  Languages,
  ReceiptText,
} from "lucide-react";
import { ProfitabilityDashboard } from "@/components/profitability/profitability-dashboard";
import {
  FinanceLanguage,
  financeLanguages,
  useFinance,
  type Language,
} from "@/components/profitability/finance-labels";

const PaymentPractice = lazy(() => import("@/components/profitability/payout-lab"));
const Issuance = lazy(() => import("@/components/profitability/invoice-study"));
const Samples = lazy(() => import("@/components/profitability/sample-history"));

export const Route = createFileRoute("/_authenticated/seller/finances")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Financiën · BORVAT" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: SellerFinances,
});
function SellerFinances() {
  const [lang, change] = useState<Language>("nl");
  return (
    <FinanceLanguage.Provider value={lang}>
      <Account onLanguage={change} />
    </FinanceLanguage.Provider>
  );
}
const choices = [
  ["actual", ChartNoAxesCombined],
  ["simulate", Calculator],
  ["invoices", ReceiptText],
  ["samples", FileText],
] as const;
type Panel = (typeof choices)[number][0];

function Account({ onLanguage }: { onLanguage: (value: Language) => void }) {
  const { t, lang } = useFinance();
  const [panel, set] = useState<Panel>("actual");
  return (
    <section
      aria-labelledby="account-finance"
      lang={lang}
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="min-h-screen bg-slate-50 text-slate-950 [overflow-wrap:anywhere]"
    >
      <div className="mx-auto max-w-7xl space-y-5 px-3 pb-16 pt-3 sm:px-7 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            className="inline-flex min-h-11 items-center gap-2 font-bold text-brand underline underline-offset-4"
            to="/seller/dashboard"
          >
            <ArrowLeft size={17} className="rtl:rotate-180" aria-hidden />
            {t("back")}
          </Link>
          <label className="inline-flex max-w-full items-center gap-2">
            <Languages size={18} aria-hidden />
            <span className="sr-only">{t("language")}</span>
            <select
              data-testid="finance-language"
              value={lang}
              className="min-h-11 min-w-0 rounded-xl border border-slate-400 bg-white px-3 text-base"
              onChange={(e) => onLanguage(e.target.value as Language)}
            >
              {Object.entries(financeLanguages).map(([v, name]) => (
                <option key={v} lang={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl" id="account-finance">
          {t("heading")}
        </h1>
        <div
          className="grid items-start gap-4 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:grid-cols-[minmax(12rem,auto)_1fr] lg:gap-6"
          role="group"
          aria-label={t("panels")}
        >
          {(["account", "exercise"] as const).map((part, i) => (
            <div key={part} className="min-w-0 space-y-2">
              <p className="px-1 text-xs font-bold text-slate-700">{t(part)}</p>
              <div className="flex flex-wrap gap-2">
                {choices
                  .filter(([name]) => (i === 0 ? name === "actual" : name !== "actual"))
                  .map(([name, Icon]) => (
                    <button
                      type="button"
                      aria-pressed={name === panel}
                      data-testid={"finance-" + name}
                      key={name}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-start text-sm font-bold text-brand hover:bg-accent aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white max-sm:flex-auto"
                      onClick={() => set(name)}
                    >
                      <Icon aria-hidden className="shrink-0" size={17} />
                      {t(name)}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
          {panel === "actual" ? (
            <ProfitabilityDashboard />
          ) : panel === "simulate" ? (
            <PaymentPractice />
          ) : panel === "invoices" ? (
            <Issuance />
          ) : (
            <Samples />
          )}
        </Suspense>
      </div>
    </section>
  );
}
