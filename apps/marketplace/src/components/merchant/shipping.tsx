import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight, PackageCheck, Truck } from "lucide-react";
import { useActiveSellerWorkspace, workspaceKey } from "@/hooks/useSellerData";
import { localDispatch } from "@/lib/shipping/dispatch-profile";
import { BorvatMark } from "../commercial/shop/brand";
import { field, action, panel } from "./frame";
import { formats, type Formats, type Lang } from "./formats";
import { LanguageField } from "./language-field";
import { StoreShipping } from "./store-shipping";
import { DispatchPanel } from "./dispatch";

type Data = ReturnType<typeof useActiveSellerWorkspace>;
function ShippingViews({ d, actor, f }: { d: Data; actor: string; f: Formats }) {
  const [external, choose] = useState(false);
  const [chosen, setCompany] = useState("");
  const lab = localDispatch();
  const { t } = f;
  const companies = new Map(d.workspaces.map((w) => [w.company_id, w.company_name]));
  const company = companies.has(chosen) ? chosen : "";
  const active = d.active;
  return (
    <>
      {lab && (
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label={t("Bron", "Quelle", "Source", "Source", "المصدر")}
        >
          {([false, true] as const).map((remote) => (
            <button
              key={String(remote)}
              type="button"
              aria-pressed={remote === external}
              className={
                action + (remote === external ? " border-brand bg-blue-50 ring-1 ring-brand" : "")
              }
              onClick={() => {
                if (remote !== external) {
                  choose(remote);
                  setCompany("");
                }
              }}
            >
              {remote
                ? t("bol · oefening", "bol · Test", "bol · essai", "bol · trial", "bol · تجربة")
                : t(
                    "BORVAT-winkels",
                    "BORVAT-Shops",
                    "Boutiques BORVAT",
                    "BORVAT stores",
                    "متاجر BORVAT",
                  )}
            </button>
          ))}
        </div>
      )}
      {lab && external ? (
        <div className="space-y-4">
          <div className="grid items-center gap-4 rounded-2xl bg-brand p-4 text-white sm:grid-cols-2 sm:p-5">
            <label className="min-w-0 text-sm font-bold">
              {t(
                "Bedrijf voor de oefening",
                "Unternehmen für den Test",
                "Entreprise de l’essai",
                "Company for trial",
                "شركة التجربة",
              )}
              <select
                className={field + " focus-visible:outline-white"}
                value={company}
                onChange={(e) => setCompany(e.currentTarget.value)}
              >
                <option value="" disabled>
                  {t(
                    "Kies een bedrijf",
                    "Unternehmen wählen",
                    "Choisir une entreprise",
                    "Choose a company",
                    "اختر شركة",
                  )}
                </option>
                {Array.from(companies, ([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-sm leading-relaxed text-blue-50">
              {t(
                "Testgegevens van het bedrijf. Deze accounts staan los van je BORVAT-winkels. Je verstuurt hier niets.",
                "Testdaten des Unternehmens. Diese Konten sind von deinen BORVAT-Shops getrennt. Hier wird nichts versendet.",
                "Données d’essai de l’entreprise. Ces comptes sont distincts de vos boutiques BORVAT. Aucun envoi depuis cet écran.",
                "Company test data. These accounts are separate from your BORVAT stores. Nothing is sent from here.",
                "بيانات اختبار للشركة. هذه الحسابات منفصلة عن متاجر BORVAT. لا يُرسل شيء من هنا.",
              )}
            </p>
          </div>
          {company && (
            <DispatchPanel
              key={actor + company}
              f={f}
              actor={actor}
              company={company}
              name={companies.get(company)!}
            />
          )}
        </div>
      ) : (
        <>
          <div className="grid items-center gap-4 rounded-2xl bg-brand p-4 text-white sm:grid-cols-2 sm:p-5">
            <label className="min-w-0 text-sm font-bold">
              {t(
                "Bedrijf en winkel",
                "Unternehmen und Shop",
                "Entreprise et boutique",
                "Company and store",
                "الشركة والمتجر",
              )}
              <select
                className={field + " focus-visible:outline-white"}
                value={active ? workspaceKey(active) : ""}
                onChange={(e) => {
                  const w = d.workspaces.find((c) => workspaceKey(c) === e.currentTarget.value);
                  if (w) d.select(w);
                }}
              >
                <option value="" disabled>
                  {t(
                    "Kies je werkruimte",
                    "Arbeitsbereich auswählen",
                    "Choisir un espace",
                    "Choose a workspace",
                    "اختر مساحة العمل",
                  )}
                </option>
                {d.workspaces.map((w) => (
                  <option key={workspaceKey(w)} value={workspaceKey(w)}>
                    {w.company_name} ·{" "}
                    {w.store_name ??
                      t("Geen winkel", "Kein Shop", "Sans boutique", "No store", "لا يوجد متجر")}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-sm leading-relaxed text-blue-50">
              {t(
                "Scan één artikel. Controleer de winkelinstellingen voor Nederland, België, Duitsland en Frankrijk.",
                "Scanne einen Artikel. Prüfe die Shopeinstellungen für die Niederlande, Belgien, Deutschland und Frankreich.",
                "Scannez un article pour vérifier la configuration de la boutique aux Pays-Bas, en Belgique, en Allemagne et en France.",
                "Scan one item to check the store settings for the Netherlands, Belgium, Germany and France.",
                "امسح رمز صنف واحد لمراجعة إعدادات المتجر في هولندا وبلجيكا وألمانيا وفرنسا.",
              )}
            </p>
          </div>
          {active && active.store_status === "active" && active.store_id ? (
            <StoreShipping
              key={actor + workspaceKey(active)}
              f={f}
              member={active}
              scope={{ actor, company: active.company_id, store: active.store_id }}
            />
          ) : (
            active && (
              <p role="status" className={panel}>
                {t(
                  "Kies een actieve winkel.",
                  "Wähle einen aktiven Shop.",
                  "Choisissez une boutique active.",
                  "Select an active store.",
                  "اختر متجراً نشطاً.",
                )}
              </p>
            )
          )}
        </>
      )}
    </>
  );
}
export function Shipping() {
  const [lang, change] = useState<Lang>("nl");
  const f = formats(lang);
  const { t } = f;
  const d = useActiveSellerWorkspace();
  return (
    <section
      className="min-h-screen bg-[#f3f6fb] pb-16 text-slate-900 [overflow-wrap:anywhere] [--bv-spark:#f96647]"
      lang={lang}
      dir={lang === "ar" ? "rtl" : "ltr"}
      aria-labelledby="shipping-title"
    >
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-7">
          <Link
            className="inline-flex min-h-11 items-center gap-2 font-bold text-brand [&_svg:last-child]:w-24"
            to="/seller/manager"
          >
            <ArrowLeft size={17} aria-hidden className="rtl:rotate-180" />
            <span className="sr-only">
              {t(
                "Bedrijfsbeheer",
                "Unternehmensverwaltung",
                "Gestion de l’entreprise",
                "Company workspace",
                "إدارة الشركة",
              )}
            </span>
            <BorvatMark />
          </Link>
          <LanguageField f={f} change={change} />
        </div>
      </header>
      <div className="mx-auto max-w-6xl space-y-4 px-4 pt-4 sm:px-7 sm:pt-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1
            className="flex items-center gap-3 text-2xl font-extrabold tracking-tight sm:text-4xl"
            id="shipping-title"
          >
            <Truck size={30} className="text-brand" aria-hidden />
            {t("Verzending", "Versand", "Expédition", "Shipping", "الشحن")}
          </h1>
          <Link className={action} to="/seller/orders">
            <PackageCheck size={18} aria-hidden />
            {t(
              "BORVAT-bestellingen",
              "BORVAT-Bestellungen",
              "Commandes BORVAT",
              "BORVAT orders",
              "طلبات BORVAT",
            )}
            <ChevronRight className="rtl:rotate-180" size={16} aria-hidden />
          </Link>
        </div>
        {d.isLoading || d.checking ? (
          <p role="status">
            {t(
              "Bedrijven controleren…",
              "Unternehmen werden geprüft…",
              "Vérification des entreprises…",
              "Checking companies…",
              "جارٍ التحقق من الشركات…",
            )}
          </p>
        ) : d.error || !d.actor ? (
          <div className={panel}>
            <p role="alert">
              {t(
                "Toegang kon niet worden gecontroleerd.",
                "Zugriff nicht bestätigt.",
                "Accès non confirmé.",
                "Could not verify access.",
                "تعذّر التحقق من الوصول.",
              )}
            </p>
            <button type="button" className={action + " mt-3"} onClick={() => void d.refresh()}>
              {t("Opnieuw proberen", "Erneut versuchen", "Réessayer", "Retry", "إعادة المحاولة")}
            </button>
          </div>
        ) : !d.workspaces.length ? (
          <Link className={action} to="/seller/onboarding">
            {t(
              "Bekijk je bedrijfsaanmelding",
              "Anmeldung ansehen",
              "Voir la demande d’inscription",
              "View your company application",
              "عرض طلب تسجيل الشركة",
            )}
          </Link>
        ) : (
          <ShippingViews key={d.actor} actor={d.actor} d={d} f={f} />
        )}
      </div>
    </section>
  );
}
