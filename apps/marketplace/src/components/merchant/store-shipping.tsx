import { useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ScanBarcode, RefreshCw, PackageOpen } from "lucide-react";
import { warehouse, type RegisterItem } from "@/lib/catalog/warehouse-register";
import { sameStore } from "@/lib/catalog/workspace-access";
import {
  shippingItem,
  storeCheck,
  type Lookup,
  type StoreChecks,
} from "@/lib/shipping/store-check";
import { supabase } from "@/integrations/supabase/client";
import { action, primary, field, panel, type Choice } from "./frame";
import type { Formats, Words } from "./formats";
import type { Destination } from "@/lib/catalog/store-facts";

const countries: Record<Destination, Words> = {
  NL: ["Nederland", "Niederlande", "Pays-Bas", "Netherlands", "هولندا"],
  BE: ["België", "Belgien", "Belgique", "Belgium", "بلجيكا"],
  DE: ["Duitsland", "Deutschland", "Allemagne", "Germany", "ألمانيا"],
  FR: ["Frankrijk", "Frankreich", "France", "France", "فرنسا"],
};
type Shop = Choice & { f: Formats };
type Request = { item: RegisterItem; method: Lookup; needle: string };
function Reload({ f, run }: { f: Formats; run: () => void }) {
  return (
    <button type="button" className={action} onClick={run}>
      <RefreshCw size={17} aria-hidden />
      {f.t(
        "Opnieuw controleren",
        "Erneut prüfen",
        "Vérifier à nouveau",
        "Check again",
        "تحقّق من جديد",
      )}
    </button>
  );
}
function Country({ row, f }: { row: StoreChecks[number]; f: Formats }) {
  const { country, observed, price, until, conflict, tax, assignments } = row;
  const { t, amount, time } = f;
  const missing = t(
    "Niet bevestigd",
    "Nicht bestätigt",
    "Non confirmé",
    "Unconfirmed",
    "غير مؤكّد",
  );
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="flex flex-wrap items-center gap-2 text-base font-extrabold">
        <span className="rounded-lg bg-blue-50 px-2 py-1 text-sm text-brand">{country}</span>
        {t(...countries[country])}
      </h3>
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="text-slate-600">
            {t("Artikelprijs", "Artikelpreis", "Prix de l’article", "Item price", "سعر الصنف")}
          </dt>
          <dd
            className={
              "mt-0.5 text-base font-extrabold " +
              (price === null ? "text-amber-900" : "text-slate-900")
            }
          >
            {conflict ? (
              t(
                "Prijzen overlappen",
                "Preisüberschneidung",
                "Prix en conflit",
                "Conflicting prices",
                "تعارض بالأسعار",
              )
            ) : price === null ? (
              missing
            ) : (
              <bdi>{amount(price)}</bdi>
            )}
          </dd>
          {until && (
            <dd>
              {t("Tot", "Bis", "Jusqu’au", "Until", "حتى")} <bdi>{time(until)}</bdi>
            </dd>
          )}
        </div>
        <div>
          <dt className="text-slate-600">
            {t(
              "Btw-indeling",
              "USt.-Einstufung",
              "Classe de TVA",
              "VAT classification",
              "تصنيف ضريبة القيمة المضافة",
            )}
          </dt>
          <dd className="font-bold">
            {tax ? t("Goedgekeurd", "Freigegeben", "Approuvée", "Approved", "معتمد") : missing}
          </dd>
        </div>
        <div>
          <dt className="text-slate-600">
            {t(
              "Verzendinstelling",
              "Versandeinstellung",
              "Configuration d’envoi",
              "Shipping setup",
              "إعداد الشحن",
            )}
          </dt>
          <dd className="font-bold">
            {assignments.length
              ? assignments.map(({ mode, origin }, i) => (
                  <div className="mt-1" key={i}>
                    <bdi>
                      {origin ??
                        t(
                          "Locatie afgeschermd",
                          "Standort geschützt",
                          "Lieu masqué",
                          "Location hidden",
                          "الموقع محجوب",
                        )}
                    </bdi>
                    <div className="text-xs font-medium text-slate-700">
                      {mode === "merchant_fulfilled"
                        ? t(
                            "Door verkoper",
                            "Durch Verkäufer",
                            "Par le vendeur",
                            "By seller",
                            "بواسطة البائع",
                          )
                        : t(
                            "Door BORVAT",
                            "Durch BORVAT",
                            "Par BORVAT",
                            "By BORVAT",
                            "بواسطة BORVAT",
                          )}
                    </div>
                  </div>
                ))
              : missing}
          </dd>
        </div>
      </dl>
      <p className="mt-auto border-t border-slate-100 pt-2 text-xs font-medium text-slate-600">
        <bdi>{time(observed)}</bdi> · Amsterdam
      </p>
    </article>
  );
}
function Inspection({ f, member, scope, request }: { request: Request } & Shop) {
  const { item, needle, method } = request;
  const { t } = f;
  const q = useQuery({
    queryKey: ["merchant", "shipping", scope, item.sku, method, request.needle],
    queryFn: () => storeCheck(supabase, scope, member, item, method, needle),
    gcTime: 0,
    retry: false,
  });
  const again = () => void q.refetch();
  if (q.isFetching || q.isPending)
    return (
      <p role="status">
        {t(
          "Winkel en landen controleren…",
          "Shop und Länder werden geprüft…",
          "Vérification de la boutique et des pays…",
          "Checking store and countries…",
          "جارٍ التحقق من المتجر والبلدان…",
        )}
      </p>
    );
  return (
    <section className="space-y-3" aria-labelledby="shipping-item">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="status">
          <h2 id="shipping-item" className="text-xl font-extrabold">
            <bdi>{item.title}</bdi>
          </h2>
          <p className="text-sm">
            <bdi>{member.store_name}</bdi> · <bdi>{item.code}</bdi>
            {method === "barcode" && (
              <>
                {" "}
                · GTIN <bdi dir="ltr">{needle}</bdi>
              </>
            )}
          </p>
        </div>
        <Reload f={f} run={again} />
      </div>
      {q.isSuccess ? (
        <>
          <p className="text-sm text-slate-700">
            {t(
              "Momentopname per land. Een verzendinstelling bevestigt geen bestemming, verzendkosten of bezorgdatum.",
              "Einzelaufnahme je Land. Die Einstellung bestätigt weder Liefergebiet noch Versandkosten oder Liefertermin.",
              "Relevé distinct par pays. Ce réglage ne confirme ni la zone desservie, ni le tarif de livraison, ni la date d’arrivée.",
              "Separate snapshot per country. A setting does not confirm destination coverage, shipping charges or arrival date.",
              "قراءة منفصلة لكل بلد. إعداد الشحن لا يؤكّد تغطية الوجهة أو تكلفة الشحن أو تاريخ الوصول.",
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {q.data.map((row) => (
              <Country key={row.country} row={row} f={f} />
            ))}
          </div>
        </>
      ) : (
        <p className={panel} role="alert">
          {t(
            "Niet alle landen konden worden gecontroleerd. De winkelservice is mogelijk niet beschikbaar. Controleer het artikel opnieuw.",
            "Nicht alle Länder konnten geprüft werden. Der Shopdienst ist eventuell nicht verfügbar. Artikel erneut prüfen.",
            "Vérification incomplète. Le service de la boutique est peut-être indisponible. Vérifiez à nouveau l’article.",
            "Couldn’t check every country. The store service may be unavailable. Check the item again.",
            "تعذّر فحص جميع البلدان. قد تكون خدمة المتجر غير متاحة. تحقّق من الصنف مجدداً.",
          )}
        </p>
      )}
    </section>
  );
}

export function StoreShipping({ scope, member, f }: Shop) {
  const { t } = f;
  const [method, choose] = useState<Lookup>("barcode");
  const [query, change] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [request, open] = useState<Request | null>(null);
  const [warning, warn] = useState(false);
  const registration = useQuery({
    queryKey: ["merchant", "shipping-register", scope],
    queryFn: () => warehouse(supabase, scope, false),
    gcTime: 0,
    retry: false,
  });
  const register = registration.data;
  if (registration.isFetching || registration.isPending)
    return (
      <p role="status">
        {t(
          "Catalogus ophalen…",
          "Katalog wird geladen…",
          "Chargement du catalogue…",
          "Loading catalogue…",
          "جارٍ تحميل الكتالوج…",
        )}
      </p>
    );
  if (registration.isError || !register || !sameStore(member, register.shop))
    return (
      <div className={panel + " space-y-3"}>
        <p role="alert">
          {t(
            "Catalogus niet beschikbaar. Controleer je toegang.",
            "Katalog nicht verfügbar. Berechtigung prüfen.",
            "Catalogue indisponible. Vérifiez vos droits.",
            "Catalogue unavailable. Check your permissions.",
            "الكتالوج غير متاح. راجع الصلاحيات.",
          )}
        </p>
        <Reload f={f} run={() => void registration.refetch()} />
      </div>
    );
  const matched = request && shippingItem(register, request.method, request.needle);
  const current = request && matched && JSON.stringify(matched) === JSON.stringify(request.item);
  const reset = () => {
    warn(false);
    open(null);
  };
  return (
    <>
      <section className={panel + " space-y-3"} aria-labelledby="shipping-search">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold" id="shipping-search">
            <PackageOpen aria-hidden size={21} />
            {t(
              "Artikel controleren",
              "Artikel prüfen",
              "Vérifier un article",
              "Check an item",
              "فحص صنف",
            )}
          </h2>
          <Link
            to="/seller/catalog"
            className="inline-flex min-h-11 items-center text-sm font-bold text-brand underline underline-offset-4"
          >
            {t(
              "Naar catalogus",
              "Zum Katalog",
              "Vers le catalogue",
              "Open catalogue",
              "فتح الكتالوج",
            )}
          </Link>
        </div>
        {!register.items.length ? (
          <p role="status">
            {t(
              "Geen artikelen in deze catalogus.",
              "Keine Artikel in diesem Katalog.",
              "Ce catalogue est vide.",
              "No items in this catalogue.",
              "لا توجد أصناف في الكتالوج.",
            )}
          </p>
        ) : (
          <form
            className="grid items-end gap-3 sm:grid-cols-[minmax(9rem,0.6fr)_minmax(12rem,1.3fr)_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              const item = shippingItem(register, method, query);
              warn(!item);
              open(item ? { item, method, needle: query.trim() } : null);
              input.current?.select();
            }}
          >
            <label className="min-w-0 text-sm font-bold">
              {t("Zoeken met", "Suchen mit", "Rechercher par", "Look up by", "البحث بواسطة")}
              <select
                className={field}
                value={method}
                onChange={(e) => {
                  choose(e.currentTarget.value === "sku" ? "sku" : "barcode");
                  change("");
                  reset();
                }}
              >
                <option value="barcode">GTIN / EAN</option>
                <option value="sku">SKU</option>
              </select>
            </label>
            <label className="min-w-0 text-sm font-bold">
              {method === "barcode"
                ? t(
                    "Scan of typ de barcode",
                    "Barcode scannen oder eingeben",
                    "Scannez ou saisissez le code-barres",
                    "Scan or enter barcode",
                    "امسح الباركود أو أدخله",
                  )
                : t(
                    "Volledige SKU",
                    "Vollständige SKU",
                    "SKU complet",
                    "Complete SKU",
                    "رمز SKU الكامل",
                  )}
              <input
                ref={input}
                dir="ltr"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                inputMode={method === "barcode" ? "numeric" : "text"}
                maxLength={method === "barcode" ? 40 : 500}
                aria-invalid={warning}
                aria-describedby={warning ? "shipping-code" : undefined}
                value={query}
                className={field}
                onChange={(e) => {
                  change(e.currentTarget.value);
                  reset();
                }}
              />
            </label>
            <button type="submit" className={primary + " min-h-12"}>
              <ScanBarcode size={18} aria-hidden />
              {t("Controleren", "Prüfen", "Vérifier", "Check", "تحقّق")}
            </button>
          </form>
        )}
        {(warning || (!!request && !current)) && (
          <p role="alert" id="shipping-code" className="text-sm font-bold text-red-800">
            {t(
              "Geen uniek actief artikel gevonden. Controleer de code, de verpakking en het gekozen type.",
              "Kein eindeutiger aktiver Artikel. Code, Verpackung und Suchtyp prüfen.",
              "Aucun article actif unique. Vérifiez le code, l’emballage et le type choisi.",
              "No unique active item. Check the code, pack and selected type.",
              "لم نجد صنفاً نشطاً واحداً مطابقاً. راجع الرمز والعبوة ونوع البحث.",
            )}
          </p>
        )}
      </section>
      {request && current && <Inspection f={f} scope={scope} member={member} request={request} />}
    </>
  );
}
