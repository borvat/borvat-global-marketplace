import { useState, useRef, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { ScanBarcode, RefreshCw, PackageOpen, ClipboardCheck, Info } from "lucide-react";
import {
  shippingKey,
  storeCheck,
  shippingRemaining,
  type Lookup,
  type StoreCheck,
} from "@/lib/shipping/store-check";
import { watchShipping } from "./watch-shipping";
import { shippingStep } from "./shipping-steps";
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
type Request = Choice & { method: Lookup; needle: string; serial: number };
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
function Country({ row, f }: { row: StoreCheck["markets"][number]; f: Formats }) {
  const { country, price, until, conflict, tax, step } = row;
  const { t, amount, time } = f;
  const missing = t(
    "Niet bevestigd",
    "Nicht bestätigt",
    "Non confirmé",
    "Unconfirmed",
    "غير مؤكّد",
  );
  return (
    <article
      id={"market-" + country}
      tabIndex={-1}
      aria-labelledby={"country-" + country}
      className="scroll-mt-32 flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4"
    >
      <h3
        id={"country-" + country}
        className="flex flex-wrap items-center gap-2 text-base font-extrabold"
      >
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
        <div
          className={
            "rounded-lg p-2 " +
            (step === "configured" ? "bg-blue-50 text-blue-950" : "bg-amber-50 text-amber-950")
          }
        >
          <dt className="flex gap-1 items-center">
            {step === "configured" ? (
              <ClipboardCheck size={17} aria-hidden />
            ) : (
              <Info size={17} aria-hidden />
            )}
            {t(
              "Verzendinstelling",
              "Versandeinstellung",
              "Configuration d’envoi",
              "Shipping setup",
              "إعداد الشحن",
            )}
          </dt>
          <dd className="font-bold">{t(...shippingStep[step])}</dd>
        </div>
      </dl>
    </article>
  );
}

type Status =
  | { state: "reading" | "expired" | "unavailable" }
  | { state: "ready"; view: StoreCheck };
function focus(el: HTMLElement | null, block: ScrollLogicalPosition = "start") {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block, behavior: "instant" });
}
function Inspection({
  f,
  request,
  again,
  next,
}: {
  f: Formats;
  request: Request;
  again: () => void;
  next: () => void;
}) {
  const { t, time } = f;
  const [status, set] = useState<Status>({ state: "reading" });
  const anchor = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const { scope, member, method, needle } = request;
    const close = (state: "expired" | "unavailable") => set({ state });
    return watchShipping(
      (signal) => storeCheck(supabase, scope, member, method, needle, signal),
      shippingRemaining,
      (view) => set({ state: "ready", view }),
      close,
      (error) =>
        close(
          error instanceof Error && error.message === "shipping_expired"
            ? "expired"
            : "unavailable",
        ),
    );
  }, [request]);

  useEffect(() => {
    if (status.state !== "ready" || !status.view.item || !anchor.current) return;
    // Do not steal focus after the person has moved to other controls.
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#shipping-scan")) return;
    const result = document.getElementById("market-NL");
    if (
      window.innerWidth < 640 ||
      (result && result.getBoundingClientRect().top > window.innerHeight - 118)
    )
      focus(anchor.current);
  }, [status]);

  if (status.state === "reading")
    return (
      <p role="status">
        {t(
          "Vier landen controleren…",
          "Vier Länder werden geprüft…",
          "Vérification de quatre pays…",
          "Checking four countries…",
          "جارٍ التحقق من أربعة بلدان…",
        )}
      </p>
    );
  const repeat = <Reload f={f} run={again} />;
  if (status.state !== "ready" || !status.view.item)
    return (
      <div className={panel + " space-y-3"}>
        <p role="alert">
          {status.state === "expired"
            ? t(
                "Controle verlopen. Controleer het artikel opnieuw.",
                "Prüfung abgelaufen. Artikel erneut prüfen.",
                "Résultat expiré. Vérifiez à nouveau l’article.",
                "The result expired. Check the item again.",
                "انتهت صلاحية النتيجة. تحقّق من الصنف مجدداً.",
              )
            : status.state === "ready"
              ? t(
                  "Geen uniek actief artikel gevonden. Controleer de code, de verpakking en het gekozen type.",
                  "Kein eindeutiger aktiver Artikel. Code, Packung und Suchart prüfen.",
                  "Aucun article actif unique. Vérifiez le code, l’emballage et le type choisi.",
                  "No unique active item. Check the code, pack and selected type.",
                  "لم نجد صنفاً نشطاً واحداً مطابقاً. راجع الرمز والعبوة ونوع البحث.",
                )
              : t(
                  "Controle niet beschikbaar. Controleer je toegang of probeer het later opnieuw.",
                  "Prüfung nicht verfügbar. Zugriff prüfen oder später erneut versuchen.",
                  "Vérification indisponible. Vérifiez vos accès ou réessayez plus tard.",
                  "Check unavailable. Verify access or try again later.",
                  "الفحص غير متاح. راجع صلاحياتك أو أعد المحاولة لاحقاً.",
                )}
        </p>
        {repeat}
      </div>
    );

  const { item, markets, observed } = status.view;
  return (
    <section className="space-y-3" aria-labelledby="shipping-item">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="status" className="min-w-0 [overflow-wrap:anywhere]">
          <h2
            className="scroll-mt-32 text-xl font-extrabold"
            id="shipping-item"
            tabIndex={-1}
            ref={anchor}
          >
            <bdi>{item.title}</bdi>
          </h2>
          <p className="text-sm">
            <bdi>{request.member.store_name}</bdi> · <bdi dir="ltr">{item.code}</bdi>
            {request.method === "barcode" && (
              <>
                {" "}
                · GTIN <bdi dir="ltr">{request.needle}</bdi>
              </>
            )}
          </p>
        </div>
        <button type="button" className={action} onClick={next}>
          <ScanBarcode size={17} aria-hidden />
          {t("Volgend artikel", "Nächster Artikel", "Article suivant", "Next item", "الصنف التالي")}
        </button>
      </div>
      <p className="text-sm text-slate-700">
        {t(
          "Alleen instellingen. Bezorging, verzendkosten en aankomstdatum zijn niet bevestigd.",
          "Nur Einstellungen. Zustellung, Versandkosten und Ankunftsdatum sind unbestätigt.",
          "Paramètres uniquement. Livraison, frais d’envoi et date d’arrivée restent à confirmer.",
          "Settings only. Delivery coverage, shipping charges and arrival date are unconfirmed.",
          "هذه إعدادات فقط. إمكانية التوصيل وأجرة الشحن وموعد الوصول غير مؤكدة.",
        )}
      </p>
      <div className="grid grid-cols-4 gap-1 sm:hidden">
        {markets.map((m) => (
          <button
            type="button"
            key={m.country}
            className={action + " justify-center"}
            aria-label={m.country + " · " + t(...countries[m.country])}
            onClick={() => focus(document.getElementById("market-" + m.country))}
          >
            {m.country}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {markets.map((row) => (
          <Country key={row.country} row={row} f={f} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-700">
          <bdi>{time(observed)}</bdi> · Amsterdam
        </p>
        {repeat}
      </div>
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
  const serial = useRef(0);
  const reset = () => {
    warn(false);
    open(null);
  };
  function inspect() {
    const key = shippingKey(method, query);
    warn(!key);
    open(key ? { scope, member, needle: query.trim(), method, serial: ++serial.current } : null);
    input.current?.select();
  }
  function next() {
    reset();
    change("");
    focus(input.current, "center");
  }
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
        <form
          id="shipping-scan"
          className="grid items-end gap-3 sm:grid-cols-[minmax(9rem,0.6fr)_minmax(12rem,1.3fr)_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            inspect();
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
              maxLength={method === "barcode" ? 40 : 121}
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
        {warning && (
          <p role="alert" id="shipping-code" className="text-sm font-bold text-red-800">
            {method === "barcode"
              ? t(
                  "Controleer de barcode en het controlecijfer. Kies SKU voor een eigen artikelcode.",
                  "Barcode und Prüfziffer prüfen. Für eigene Artikelcodes SKU wählen.",
                  "Vérifiez le code-barres et sa clé. Sélectionnez SKU pour votre propre référence.",
                  "Check the barcode and check digit. Choose SKU for an internal code.",
                  "راجع الباركود ورقم التحقق. اختر SKU لرمز الصنف الداخلي.",
                )
              : t(
                  "Gebruik maximaal 120 letters (A–Z), cijfers en . / _ -. Begin met een letter of cijfer.",
                  "Maximal 120 Zeichen (A–Z, Ziffern und . / _ -). Mit Buchstabe oder Ziffer beginnen.",
                  "120 caractères maximum (A–Z, chiffres et . / _ -). Commencez par une lettre ou un chiffre.",
                  "Use up to 120 letters (A–Z), digits and . / _ -. Start with a letter or digit.",
                  "استخدم حتى ١٢٠ حرفاً لاتينياً أو رقماً أو . / _ - وابدأ بحرف أو رقم.",
                )}
          </p>
        )}
      </section>
      {request && (
        <Inspection f={f} key={request.serial} request={request} again={inspect} next={next} />
      )}
    </>
  );
}
