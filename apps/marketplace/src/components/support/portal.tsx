import { lazy, Suspense, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useStoreMarket } from "@/hooks/use-store-market";
import { ArrowLeft, Headphones, Languages, LockKeyhole } from "lucide-react";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import {
  isStaff,
  isShop,
  languages,
  type Audience,
  type HelpSearch,
  type Language,
} from "@/lib/support/contract";
import { localSupport } from "@/lib/support/mode";
import { formatHelp, languageNames, type FormatHelp } from "./words";
import { action, field, nav, panel } from "./style";

const Exercise = lazy(() => import("./workspace"));
type Props = { role: Audience; ticket?: string; start?: HelpSearch };
const note = {
  buyer: "subtitleBuyer",
  seller: "subtitleSeller",
  merchant: "subtitleMerchant",
  customers: "subtitleCustomers",
  merchants: "subtitleMerchants",
} as const;

export function SupportPortal({ role, ticket, start }: Props) {
  const actor = useVerifiedBuyer();
  const client = useQueryClient();
  const navigate = useNavigate();
  const market = useStoreMarket();
  const languageKey = ["help-language", actor.id, role] as const;
  const [deskLanguage, set] = useState<Language>(
    () => client.getQueryData<Language>(languageKey) ?? "nl",
  );
  const language: Language = role === "buyer" ? market.language : deskLanguage;
  const f = useMemo(() => formatHelp(language), [language]);
  const t = f.text;
  const staff = isStaff(role);
  const shop = isShop(role);
  const enabled = localSupport();
  const back = staff ? "/" : shop ? "/seller/dashboard" : "/account";
  const waiting = (
    <p className={panel} role="status">
      {t("loading")}
    </p>
  );
  return (
    <section
      lang={language}
      dir={language === "ar" ? "rtl" : "ltr"}
      className="min-h-[65vh] bg-slate-50 text-slate-950 [overflow-wrap:anywhere]"
      aria-labelledby="help-title"
    >
      <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Link to={back} className={nav + " text-sm"}>
            <ArrowLeft size={17} aria-hidden className="rtl:rotate-180" />
            {t(staff ? "backSite" : shop ? "backSeller" : "backBuyer")}
          </Link>
          <label className="inline-flex max-w-full items-center gap-2 text-sm font-bold">
            <Languages size={17} aria-hidden className="shrink-0" />
            <span className="sr-only">{t("language")}</span>
            <select
              className={field + " max-w-44"}
              value={language}
              data-testid="help-language"
              onChange={(e) => {
                const chosen = e.currentTarget.value as Language;
                if (!languages.includes(chosen)) return;
                if (role === "buyer") {
                  void navigate({
                    to: ".",
                    resetScroll: false,
                    search: () => ({
                      ...(ticket
                        ? {}
                        : start?.invalid
                          ? { invalid: true as const }
                          : start?.item
                            ? { item: start.item }
                            : start?.product
                              ? { product: start.product }
                              : {}),
                      country: market.country,
                      lang: chosen,
                    }),
                  });
                  return;
                }
                client.setQueryData<Language>(languageKey, chosen);
                set(chosen);
              }}
            >
              {languages.map((l) => (
                <option key={l} lang={l} value={l}>
                  {languageNames[l]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-brand p-4 text-brand-foreground sm:p-6">
          <div className="min-w-0 max-w-2xl flex-1 basis-72">
            <div className="mb-2 flex items-center gap-2 text-sm font-bold">
              <Headphones size={18} aria-hidden />
              BORVAT
              {enabled && (
                <span className="rounded-full bg-accent-yellow px-2 py-1 text-xs text-accent-foreground">
                  {t("brand")}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl" id="help-title">
              {t(role)}
            </h1>
            {enabled && <p className="mt-2 text-sm leading-6">{t(note[role])}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {shop && (
              <Link
                className={action}
                to={role === "merchant" ? "/seller/questions" : "/seller/messages"}
              >
                {t(role === "merchant" ? "seller" : "merchant")}
              </Link>
            )}
            {staff && (
              <Link
                className={action}
                to={role === "customers" ? "/support/inbox/merchants" : "/support/inbox/customers"}
              >
                {t(role === "customers" ? "merchants" : "customers")}
              </Link>
            )}
            {role === "buyer" && (
              <Link className={action} to="/orders">
                {t("ordersLink")}
              </Link>
            )}
          </div>
        </header>
        {enabled ? (
          <>
            <p className="flex items-start gap-2 text-sm text-slate-700">
              <LockKeyhole size={17} className="shrink-0" aria-hidden />
              {t("privacy")}
            </p>
            {!actor.id ? (
              actor.phase === "loading" ? (
                waiting
              ) : (
                <p role="alert" className={panel}>
                  {t("identity")}
                </p>
              )
            ) : (
              <Suspense fallback={waiting}>
                <Exercise
                  key={[actor.id, role, ticket, start?.item, start?.product, start?.invalid].join(
                    "/",
                  )}
                  role={role}
                  actor={actor.id}
                  ticket={ticket}
                  start={start}
                  f={f}
                />
              </Suspense>
            )}
          </>
        ) : (
          <Information f={f} role={role} />
        )}
      </div>
    </section>
  );
}

function Information({ f, role }: { f: FormatHelp; role: Audience }) {
  const t = f.text;
  return (
    <div data-testid="help-information" className="grid gap-4 sm:grid-cols-2">
      <section className={panel}>
        <h2 className="text-lg font-bold">{t("off")}</h2>
        <p className="mt-2 text-sm">{t("offDetail")}</p>
      </section>
      {role === "buyer" && (
        <section className={panel}>
          <h2 className="mb-1 text-lg font-bold">{t("guide")}</h2>
          <details className="border-b py-1">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-brand">
              {t("shippingGuide")}
            </summary>
            <p className="mb-3 text-sm">{t("shippingHelp")}</p>
          </details>
          <details className="py-1">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-brand">
              {t("privacyGuide")}
            </summary>
            <p className="text-sm">{t("privacyHelp")}</p>
          </details>
        </section>
      )}
      {isShop(role) && (
        <section className={panel}>
          <h2 className="text-lg font-bold">{t("guide")}</h2>
          <p className="mt-2 text-sm">{t("merchantHelp")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link className={action} to="/seller/orders">
              {t("orderLines")}
            </Link>
            <Link className={action} to="/seller/inventory">
              {t("inventoryLink")}
            </Link>
            <Link className={action} to="/seller/finances">
              {t("finances")}
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
