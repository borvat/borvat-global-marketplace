import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, ShieldCheck, ScanBarcode } from "lucide-react";
import {
  dispatchGroups,
  dispatchSize,
  dispatchCode,
  type Dispatch,
  type DispatchPage,
  type DispatchSelection,
} from "@/lib/shipping/dispatch";
import { useDispatch } from "./use-dispatch";
import { groups, stateLabels, checks, problems } from "./dispatch-guide";
import { action, primary, field, panel } from "./frame";
import type { Formats } from "./formats";

type Read = (p?: DispatchSelection) => void;
function Entry({ x, f }: { x: DispatchPage["entries"][number]; f: Formats }) {
  const { t, num, time } = f;
  const guide = checks[x.state];
  const state = t(...stateLabels[x.state]);
  return (
    <li className="grid min-w-0 items-start gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(12rem,1.1fr)_minmax(12rem,1fr)_minmax(15rem,1.6fr)]">
      <div>
        <p className="flex flex-wrap gap-1 text-sm font-bold">
          {t("Regel", "Position", "Ligne", "Line", "البند")}{" "}
          <bdi dir="ltr" className="font-mono">
            …{x.line.slice(-8)}
          </bdi>
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {t("Besteld", "Bestellt", "Commande", "Ordered", "تاريخ الطلب")} ·{" "}
          <bdi>{time(x.ordered)}</bdi>
        </p>
        <details className="mt-1 text-sm">
          <summary className="min-h-10 cursor-pointer py-2 font-semibold text-brand underline underline-offset-4">
            {t(
              "Interne nummers",
              "Interne Nummern",
              "Références internes",
              "Internal references",
              "المراجع الداخلية",
            )}
          </summary>
          <dl className="space-y-1">
            <dt>{t("Bestelling", "Bestellung", "Commande", "Order", "الطلب")}</dt>
            <dd className="select-all rounded bg-slate-100 p-1 font-mono" dir="ltr">
              {x.order}
            </dd>
            <dt>{t("Regel", "Position", "Ligne", "Line", "البند")}</dt>
            <dd className="select-all rounded bg-slate-100 p-1 font-mono" dir="ltr">
              {x.line}
            </dd>
          </dl>
        </details>
      </div>
      <div className="text-sm">
        {x.ean ? (
          <p className="font-bold">
            GTIN ·{" "}
            <bdi className="font-mono" dir="ltr">
              {x.ean}
            </bdi>
          </p>
        ) : (
          <p className="text-slate-600">
            {t(
              "Geen bevestigd GTIN",
              "Keine bestätigte GTIN",
              "GTIN non confirmé",
              "No confirmed GTIN",
              "لا يوجد GTIN مؤكّد",
            )}
          </p>
        )}
        <p className="mt-1 text-slate-700">
          {t(
            "Aantal besteld",
            "Bestellmenge",
            "Quantité commandée",
            "Quantity ordered",
            "الكمية المطلوبة",
          )}{" "}
          · <strong>{num(x.units)}</strong>
        </p>
      </div>
      <div>
        <p
          className={
            "inline-block rounded-xl px-2.5 py-1 text-sm font-bold " +
            {
              check: "bg-amber-100 text-amber-950",
              waiting: "bg-blue-50 text-brand",
              managed: "bg-teal-50 text-teal-950",
              closed: "bg-slate-100 text-slate-700",
            }[x.group]
          }
        >
          {state}
        </p>
        {guide && <p className="mt-2 text-sm leading-relaxed text-slate-700">{t(...guide)}</p>}
      </div>
    </li>
  );
}

function Filters({
  f,
  view,
  p,
  read,
}: {
  f: Formats;
  view: Dispatch;
  p: DispatchPage;
  read: Read;
}) {
  const { t, num } = f;
  const [query, change] = useState(p.gtin ?? "");
  const [bad, warn] = useState(false);
  return (
    <div className="space-y-4">
      {view.barcode && (
        <form
          className="flex min-w-0 flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const gtin = dispatchCode(query);
            if (!gtin) {
              warn(true);
              return;
            }
            read({ previous: view, account: p.account, group: "all", gtin, number: 1 });
          }}
        >
          <label className="min-w-0 flex-[1_1_15rem] text-sm font-bold">
            {t(
              "Filter op GTIN of EAN",
              "Nach GTIN oder EAN filtern",
              "Filtrer par GTIN ou EAN",
              "Filter by GTIN or EAN",
              "التصفية حسب GTIN أو EAN",
            )}
            <input
              type="text"
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              maxLength={40}
              aria-invalid={bad}
              aria-describedby={bad ? "bad-dispatch" : undefined}
              className={field}
              value={query}
              onChange={(e) => {
                change(e.currentTarget.value);
                warn(false);
              }}
            />
          </label>
          <button className={primary} type="submit">
            <ScanBarcode size={19} aria-hidden />
            {t("Zoeken", "Suchen", "Rechercher", "Search", "بحث")}
          </button>
          {p.gtin && (
            <button
              type="button"
              className={action}
              onClick={() =>
                read({ previous: view, account: p.account, group: "all", number: 1, gtin: null })
              }
            >
              {t(
                "Filter wissen",
                "Filter löschen",
                "Effacer le filtre",
                "Clear filter",
                "إلغاء التصفية",
              )}
            </button>
          )}
          {bad && (
            <p role="alert" className="basis-full text-sm font-bold text-red-800" id="bad-dispatch">
              {t(
                "Controleer het nummer en het controlecijfer. Gebruik 8, 12, 13 of 14 cijfers.",
                "Nummer und Prüfziffer prüfen. 8, 12, 13 oder 14 Ziffern eingeben.",
                "Vérifiez la clé de contrôle. Saisissez 8, 12, 13 ou 14 chiffres.",
                "Check the number and its check digit. Use 8, 12, 13 or 14 digits.",
                "تحقّق من الرقم وخانة التدقيق. استخدم ٨ أو ١٢ أو ١٣ أو ١٤ خانة.",
              )}
            </p>
          )}
        </form>
      )}
      {p.gtin && (
        <p className="text-sm font-bold">
          {t("Alleen voor", "Nur für", "Uniquement pour", "Only for", "المعروض فقط")} GTIN{" "}
          <bdi dir="ltr">{p.gtin}</bdi>
        </p>
      )}
      <div
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
        role="group"
        aria-label={t(
          "Regelstatus",
          "Positionsstatus",
          "État de la ligne",
          "Line status",
          "حالة البند",
        )}
      >
        {dispatchGroups.map((group) => (
          <button
            type="button"
            key={group}
            aria-pressed={p.group === group}
            onClick={() => {
              if (group !== p.group)
                read({ previous: view, account: p.account, number: 1, group, gtin: p.gtin });
            }}
            className={
              "flex min-w-0 flex-col justify-between rounded-xl border p-3 text-start font-semibold transition-colors " +
              (p.group === group
                ? "border-brand bg-brand text-white"
                : "border-slate-300 bg-white hover:bg-slate-50")
            }
          >
            <span className="text-sm">{t(...groups[group])}</span>
            <span className="mt-1 text-2xl font-extrabold tabular-nums">
              {num(p.counts[group])}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Results({
  view,
  p,
  f,
  read,
}: {
  view: Dispatch;
  p: DispatchPage;
  f: Formats;
  read: Read;
}) {
  const { num, t } = f;
  const from = (p.number - 1) * dispatchSize;
  const total = p.counts[p.group];
  const move = (number: number) =>
    read({ previous: view, account: p.account, number, group: p.group, gtin: p.gtin });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const pager = total > dispatchSize && (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={action}
        disabled={p.number === 1}
        onClick={() => move(p.number - 1)}
      >
        <ChevronLeft aria-hidden className="rtl:rotate-180" size={16} />
        {t("Vorige", "Zurück", "Précédent", "Previous", "السابق")}
      </button>
      <button
        type="button"
        className={action}
        disabled={from + p.entries.length >= total}
        onClick={() => move(p.number + 1)}
      >
        {t("Volgende", "Weiter", "Suivant", "Next", "التالي")}
        <ChevronRight aria-hidden className="rtl:rotate-180" size={16} />
      </button>
    </div>
  );
  return (
    <section className="space-y-4" aria-labelledby="dispatch-lines">
      <Filters f={f} view={view} read={read} p={p} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          ref={heading}
          id="dispatch-lines"
          tabIndex={-1}
          className="scroll-mt-3 rounded-sm text-lg font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {t(
            "Bestelregels",
            "Bestellpositionen",
            "Lignes de commande",
            "Order lines",
            "بنود الطلب",
          )}{" "}
          · {t(...groups[p.group])}{" "}
          <bdi dir="ltr" className="text-sm font-bold tabular-nums text-slate-600">
            {total ? `${num(from + 1)} – ${num(from + p.entries.length)} / ${num(total)}` : num(0)}
          </bdi>
        </h3>
        {pager}
      </div>
      {total ? (
        <ol
          start={from + 1}
          className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white"
        >
          {p.entries.map((x) => (
            <Entry f={f} x={x} key={x.line} />
          ))}
        </ol>
      ) : (
        <p role="status" className="rounded-xl bg-slate-100 p-4">
          {t(
            "Geen regels voor deze selectie.",
            "Keine Positionen für diese Auswahl.",
            "Aucune ligne pour cette sélection.",
            "No lines for this selection.",
            "لا توجد بنود لهذا الاختيار.",
          )}
        </p>
      )}
      {pager}
    </section>
  );
}
export function DispatchPanel({
  f,
  actor,
  company,
  name,
}: {
  f: Formats;
  actor: string;
  company: string;
  name: string;
}) {
  const { status, read } = useDispatch(actor, company);
  const { t, num, time } = f;
  if (status.state === "reading")
    return (
      <p className={panel} role="status">
        {t(
          "Toegang en meldingen controleren…",
          "Zugriff und Meldungen werden geprüft…",
          "Vérification des droits et des notifications…",
          "Checking access and notifications…",
          "جارٍ التحقق من الصلاحيات والإشعارات…",
        )}
      </p>
    );
  if (status.state === "closed")
    return (
      <div className={panel + " flex flex-wrap items-center justify-between gap-3"}>
        <p role="alert">{t(...problems[status.reason])}</p>
        <button type="button" className={action} onClick={() => read()}>
          {t(
            "Accounts opnieuw laden",
            "Konten neu laden",
            "Recharger les comptes",
            "Reload accounts",
            "إعادة تحميل الحسابات",
          )}
        </button>
      </div>
    );
  const view = status.view;
  const p = view.page;
  return (
    <section className={panel + " space-y-4"} aria-labelledby="dispatch-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="dispatch-title" className="text-lg font-extrabold">
          bol · <bdi>{name}</bdi>
        </h2>
        <button
          type="button"
          className={action}
          onClick={() =>
            read(
              p
                ? {
                    previous: view,
                    account: p.account,
                    number: 1,
                    group: p.group,
                    gtin: p.gtin,
                    restart: true,
                  }
                : undefined,
            )
          }
        >
          <RefreshCw size={17} aria-hidden />
          {t("Vernieuwen", "Aktualisieren", "Actualiser", "Refresh", "تحديث")}
        </button>
      </div>
      {!view.accounts.length ? (
        <p role="status">
          {t(
            "Geen actief account aan jou toegewezen.",
            "Dir ist kein aktives Konto zugewiesen.",
            "Aucun compte actif ne vous est attribué.",
            "No active account is assigned to you.",
            "لا يوجد حساب نشط مخصّص لك.",
          )}
        </p>
      ) : (
        <>
          <div className="grid items-end gap-3 sm:grid-cols-[minmax(12rem,1fr)_minmax(0,1.3fr)]">
            <label className="min-w-0 text-sm font-bold">
              {t(
                "Toegewezen bol-account",
                "Zugewiesenes bol-Konto",
                "Compte bol attribué",
                "Assigned bol account",
                "حساب bol المخصّص",
              )}
              <select
                className={field}
                value={p?.account ?? ""}
                onChange={(e) => {
                  const id = e.currentTarget.value;
                  if (view.accounts.some((item) => item.id === id))
                    read({ previous: view, account: id, group: "all", gtin: null, number: 1 });
                }}
              >
                <option value="" disabled>
                  {t(
                    "Kies één account",
                    "Konto auswählen",
                    "Choisir un compte",
                    "Choose an account",
                    "اختر حساباً",
                  )}
                </option>
                {view.accounts.map((o) => (
                  <option key={o.id} value={o.id}>
                    bol · {num(o.slot)}
                  </option>
                ))}
              </select>
            </label>
            <div className="text-sm text-slate-600">
              <div>
                {t("Gecontroleerd", "Geprüft", "Vérifié", "Checked", "تاريخ التحقق")} ·{" "}
                <bdi>{time(view.observed)}</bdi> · Amsterdam
              </div>
              <div>
                {t(
                  "Gesloten na maximaal één minuut of bij het verlaten van dit tabblad.",
                  "Schließt nach höchstens einer Minute oder beim Tabwechsel.",
                  "Fermeture au bout d’une minute au maximum ou en quittant cet onglet.",
                  "Closes after at most one minute or on leaving this tab.",
                  "تُغلق بعد دقيقة كحد أقصى أو عند مغادرة علامة التبويب.",
                )}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-sm leading-relaxed text-blue-950">
            <ShieldCheck className="mt-0.5 shrink-0" size={18} aria-hidden />
            <p>
              {t(
                "Alleen ingelezen meldingen. Een bezorgmelding bewijst geen ontvangst voor een uitbetaling door BORVAT.",
                "Nur eingelesene Meldungen. Eine Zustellmeldung belegt keinen Empfang für eine BORVAT-Auszahlung.",
                "Notifications importées uniquement. Un avis de livraison ne prouve pas la réception pour un versement BORVAT.",
                "Imported notices only. A delivery report does not prove receipt for a BORVAT payout.",
                "هذه إشعارات مستوردة فقط. بلاغ التوصيل لا يثبت استلام العميل لأغراض تسوية BORVAT.",
              )}
            </p>
          </div>
          {p && <Results f={f} view={view} p={p} read={read} />}
        </>
      )}
    </section>
  );
}
