import { buyerHelpSearch } from "@/lib/support/buyer-route";
import { useId, useRef, useState } from "react";
import { useNavigate, useRouterState, useHydrated } from "@tanstack/react-router";
import { Globe2, X } from "lucide-react";
import { useStoreMarket } from "@/hooks/use-store-market";
import {
  countries,
  countryNames,
  isShoppingPath,
  selectCountry,
  localLanguage,
} from "@/lib/catalog/store-market";
import { LANGUAGES, isCountry, isLanguage } from "../../../../packages/markets/index.mjs";
import { navigation } from "@/lib/catalog/store-navigation";
import { internalDestination } from "@/lib/identity-screen";

const selector =
  "mt-1 h-12 w-full rounded-xl border border-slate-400 bg-white px-3 text-base font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-brand";
// A language edit keeps only route-owned state. A subsequent navigation
// receives only country and language via the router middleware.
function preserve(page: string, search: Record<string, unknown>) {
  if (page === "/auth")
    return typeof search.next === "string" ? { next: internalDestination(search.next) } : {};
  if (page === "/account/support" || page === "/account/support/") return buyerHelpSearch(search);
  const fields =
    page === "/search" || page.startsWith("/c/")
      ? ["q", "order", "max", "stock", "cat", "page", "invalid"]
      : page.startsWith("/product/")
        ? ["offer", "reel", "blocked"]
        : page === "/orders"
          ? ["order"]
          : [];
  return Object.fromEntries(
    fields.filter((key) => Object.hasOwn(search, key)).map((key) => [key, search[key]]),
  );
}

export function StoreMarketPicker() {
  const market = useStoreMarket();
  const interactive = useHydrated();
  const page = useRouterState({ select: (s) => s.location.pathname });
  const publicSeller = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === "/seller/$id"),
  });
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [chosen, setChosen] = useState(market);
  const current = navigation[market.language];
  if (!publicSeller && !isShoppingPath(page)) return null;
  function dismiss() {
    dialog.current?.close();
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <>
      <button
        type="button"
        ref={trigger}
        data-testid="shop-market"
        disabled={!interactive}
        aria-haspopup="dialog"
        aria-label={
          current.preferences +
          " · " +
          countryNames[market.language][market.country] +
          " · " +
          localLanguage[market.language]
        }
        className="flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-bold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white sm:px-3"
        onClick={() => {
          setChosen(market);
          dialog.current?.showModal();
        }}
      >
        <Globe2 aria-hidden className="size-4" />
        <bdi dir="ltr" className="whitespace-nowrap">
          {market.country} · {market.language.toUpperCase()}
        </bdi>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={id}
        onCancel={(event) => {
          event.preventDefault();
          dismiss();
        }}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(calc(100%-1.25rem),30rem)] max-w-none overflow-auto rounded-3xl border-0 bg-white p-0 text-start text-slate-950 shadow-xl backdrop:bg-slate-950/60"
      >
        <form
          className="space-y-5 p-5 sm:p-7"
          onSubmit={(event) => {
            event.preventDefault();
            dismiss();
            void navigate({
              to: ".",
              resetScroll: false,
              search: (previous) => ({
                ...preserve(page, previous),
                country: chosen.country,
                lang: chosen.language,
              }),
            });
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id={id} className="text-xl font-extrabold">
              {current.preferences}
            </h2>
            <button
              type="button"
              aria-label={current.close}
              onClick={dismiss}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-slate-100"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <label className="block text-sm font-semibold">
            {current.market}
            <select
              className={selector}
              data-testid="shop-country"
              value={chosen.country}
              onChange={(event) => {
                const country = event.currentTarget.value;
                if (isCountry(country)) setChosen(selectCountry(country, chosen.language));
              }}
            >
              {countries.map((country) => (
                <option key={country} value={country}>
                  {countryNames[market.language][country]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            {current.language}
            <select
              className={selector}
              data-testid="shop-language"
              value={chosen.language}
              onChange={(event) => {
                const language = event.currentTarget.value;
                if (isLanguage(language))
                  setChosen({ ...chosen, language, locale: language + "-" + chosen.country });
              }}
            >
              {LANGUAGES.map((language) => (
                <option
                  key={language}
                  value={language}
                  lang={language}
                  dir={language === "ar" ? "rtl" : "ltr"}
                >
                  {localLanguage[language]}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm leading-relaxed text-slate-700">{current.preferenceNote}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className="min-h-12 rounded-xl border border-slate-400 px-4 font-bold text-brand"
              onClick={dismiss}
            >
              {current.cancel}
            </button>
            <button
              type="submit"
              className="min-h-12 rounded-xl bg-brand px-4 font-bold text-white"
              data-testid="shop-apply"
            >
              {current.apply}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
