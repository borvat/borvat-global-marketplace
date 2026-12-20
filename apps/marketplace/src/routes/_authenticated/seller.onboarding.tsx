import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ClipboardCheck,
  History,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  controlStyle,
  inputStyle,
  useIntakeLanguage,
  type Translate,
  type IntakeLanguage,
} from "@/components/intake-language";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import {
  useActiveSellerWorkspace,
  useCreateSellerCompany,
  workspaceKey,
  type SellerWorkspace,
} from "@/hooks/useSellerData";
import { memberIntake, useSellerIntake } from "@/hooks/useSellerApplication";
import {
  type IntakeSnapshot,
  type LegalDraft,
  type AppDraft,
  PartialIntakeError,
  appEditable,
  canReopen,
  reopenIntake,
  legalEditable,
  conflict,
  lockedIdentifier,
  applicationForm,
  identityForm,
  reviewEligibility,
  saveApplication,
  saveLegal,
  submitIntake,
  intakeMarkets,
  intakeProfile,
  entityTypes,
  validateApplication,
  validateIdentity,
} from "@/lib/seller-intake";

export const Route = createFileRoute("/_authenticated/seller/onboarding")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Verkopersaanvraag — BORVAT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Onboarding,
});
const box = "min-w-0 rounded-2xl border bg-card p-5 shadow-sm sm:p-6";
const retry = (t: Translate) => t("Opnieuw laden", "Neu laden", "Recharger", "Reload");
const loading = (t: Translate) =>
  t(
    "Gegevens controleren…",
    "Daten werden geprüft…",
    "Vérification en cours…",
    "Checking details…",
  );
const failure = (t: Translate) =>
  t(
    "We kunnen je gegevens niet bevestigen. Probeer het opnieuw.",
    "Die Daten konnten nicht bestätigt werden. Versuche es erneut.",
    "Impossible de confirmer vos données. Veuillez réessayer.",
    "We could not confirm your details. Please try again.",
  );
const decision = (t: Translate) =>
  t(
    "BORVAT beoordeelt je aanvraag. Pas na goedkeuring kun je een aanbod publiceren.",
    "BORVAT prüft deinen Antrag. Erst nach Freigabe kannst du ein Angebot veröffentlichen.",
    "BORVAT examine votre demande. Seule une approbation permet de publier des offres.",
    "Your seller approval is still granted by Borvat administrators and no offer becomes visible before that approval.",
  );
function Onboarding() {
  const actor = useVerifiedBuyer();
  const { selector, t, lang } = useIntakeLanguage();
  return (
    <div
      lang={lang}
      className="mx-auto max-w-5xl space-y-5 px-4 py-6 text-sm leading-relaxed md:py-9"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/seller"
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-brand hover:underline"
        >
          <ArrowLeft size={17} aria-hidden />
          {t(
            "Mijn verkoopaccount",
            "Mein Verkäuferkonto",
            "Mon compte vendeur",
            "My seller account",
          )}
        </Link>
        {selector}
      </div>
      <h1 className="text-3xl font-extrabold tracking-tight">
        {t("Verkopersaanvraag", "Verkaufsantrag", "Demande d’inscription", "Seller application")}
      </h1>
      {actor.id ? (
        <Companies key={actor.id} actor={actor.id} lang={lang} t={t} />
      ) : (
        <p role="status">{actor.phase === "loading" ? loading(t) : failure(t)}</p>
      )}
    </div>
  );
}
type Context = { actor: string; lang: IntakeLanguage; t: Translate };
function Companies({ actor, t, lang }: Context) {
  const { active, workspaces, select, isLoading, error, refresh } = useActiveSellerWorkspace();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  if (isLoading) return <p role="status">{loading(t)}</p>;
  if (error) return <Retry t={t} reload={refresh} />;
  if (!workspaces.length) return <FirstCompany t={t} actor={actor} />;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent p-4">
        <label className="min-w-0 flex-1 font-bold">
          {t(
            "Bedrijf en winkel",
            "Unternehmen und Shop",
            "Entreprise et boutique",
            "Business and shop",
          )}
          <select
            value={active ? workspaceKey(active) : ""}
            onChange={(e) => {
              const item = workspaces.find((w) => workspaceKey(w) === e.target.value);
              if (item && (!dirty || discard(t))) {
                setDirty(false);
                select(item);
              }
            }}
            disabled={busy}
            className={inputStyle}
          >
            <option value="" disabled>
              {t(
                "Kies een bedrijf",
                "Unternehmen wählen",
                "Choisir une entreprise",
                "Choose a business",
              )}
            </option>
            {workspaces.map((w) => (
              <option key={workspaceKey(w)} value={workspaceKey(w)}>
                {w.company_name}
                {w.store_name ? " · " + w.store_name : ""}
              </option>
            ))}
          </select>
        </label>
        <p className="max-w-sm text-sm">
          {t(
            "Eén aanvraag per bedrijf, ook als je meerdere winkels hebt.",
            "Ein Antrag pro Unternehmen, auch bei mehreren Shops.",
            "Une seule demande par entreprise, même avec plusieurs boutiques.",
            "One application per company, even with multiple shops.",
          )}
        </p>
      </div>
      {active ? (
        <Workspace
          key={workspaceKey(active)}
          workspace={active}
          actor={actor}
          t={t}
          lang={lang}
          onDirty={setDirty}
          onBusy={setBusy}
        />
      ) : (
        <p role="status">
          {t(
            "Selecteer het bedrijf waarvoor je wilt verkopen.",
            "Wähle das Unternehmen, für das du verkaufen möchtest.",
            "Choisissez l’entreprise pour laquelle vous souhaitez vendre.",
            "Choose the business you want to sell for.",
          )}
        </p>
      )}
    </>
  );
}

function FirstCompany({ actor, t }: Pick<Context, "actor" | "t">) {
  const create = useCreateSellerCompany();
  const [name, setName] = useState("");
  const request = useRef<{ requestId: string; name: string } | null>(null);
  const lock = useRef(false);
  return (
    <section className={box + " mx-auto max-w-2xl space-y-4"}>
      <Building2 size={32} className="text-brand" aria-hidden />
      <h2 className="text-xl font-bold">
        {t(
          "Begin met je bedrijf",
          "Starte mit deinem Unternehmen",
          "Votre entreprise",
          "Start with your business",
        )}
      </h2>
      <p>
        {t(
          "Geen uitnodiging nodig. Je bedrijfsnaam wordt niet automatisch je openbare winkelnaam.",
          "Keine Einladung nötig. Dein Firmenname wird nicht automatisch dein öffentlicher Shopname.",
          "Aucune invitation requise. Votre raison sociale ne devient pas automatiquement le nom public de la boutique.",
          "No invite is required. Linking a company does not make its name your public shop name.",
        )}
      </p>
      <p>{decision(t)}</p>
      <form
        autoComplete="off"
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (lock.current || create.isPending || !name.trim()) return;
          lock.current = true;
          try {
            if (request.current?.name !== name.trim())
              request.current = { name: name.trim(), requestId: crypto.randomUUID() };
            await create.mutateAsync({ actor, ...request.current });
          } catch {
            /* The error is shown below. Retrying reuses the id. */
          } finally {
            lock.current = false;
          }
        }}
      >
        <label className="block font-semibold">
          {t("Bedrijfsnaam", "Firmenname", "Nom de l’entreprise", "Company name")}
          <input
            className={inputStyle}
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={2}
            maxLength={120}
            required
            disabled={create.isPending}
          />
        </label>
        <Button
          type="submit"
          className={controlStyle}
          disabled={create.isPending || name.trim().length < 2 || create.isSuccess}
        >
          {create.isPending
            ? loading(t)
            : t(
                "Bedrijf aanmaken en koppelen",
                "Unternehmen anlegen und verknüpfen",
                "Créer et rattacher l’entreprise",
                "Create and link company",
              )}
          <ArrowRight aria-hidden />
        </Button>
        {create.isError && <p role="alert">{failure(t)}</p>}
        {create.isSuccess && (
          <p role="status">
            {t(
              "Bedrijf opgeslagen. Herlaad om je toegang te controleren.",
              "Unternehmen gespeichert. Prüfe deinen Zugriff durch Neuladen.",
              "Entreprise enregistrée. Rechargez pour vérifier votre accès.",
              "Company saved. Reload to verify access.",
            )}
          </p>
        )}
      </form>
    </section>
  );
}

function Retry({ t, reload }: { t: Translate; reload: () => void }) {
  return (
    <div className="space-y-3">
      <p role="alert">{failure(t)}</p>
      <Button className={controlStyle} variant="outline" type="button" onClick={() => reload()}>
        <RefreshCw aria-hidden />
        {retry(t)}
      </Button>
    </div>
  );
}
function discard(t: Translate) {
  return window.confirm(
    t(
      "Wil je niet-opgeslagen wijzigingen wissen?",
      "Ungespeicherte Änderungen verwerfen?",
      "Abandonner les modifications non enregistrées ?",
      "Discard unsaved changes?",
    ),
  );
}
type WorkspaceProps = Context & {
  workspace: SellerWorkspace;
  onDirty: (value: boolean) => void;
  onBusy: (value: boolean) => void;
};
function Workspace(props: WorkspaceProps) {
  const { workspace, t, actor } = props;
  const q = useSellerIntake(actor, workspace.company_id);
  const [refresh, key] = useState(0);
  if (q.isError) return <Retry t={t} reload={q.refetch} />;
  if (!q.data || q.isFetching) return <p role="status">{loading(t)}</p>;
  if (q.data.app?.store_id && q.data.app.store_id !== workspace.store_id)
    return (
      <p role="alert">
        {t(
          "De aanvraag hoort bij een andere winkel van dit bedrijf. Selecteer de juiste winkel.",
          "Dieser Antrag gehört zu einem anderen Shop des Unternehmens. Wähle den passenden Shop.",
          "Cette demande concerne une autre boutique de cette entreprise. Sélectionnez la bonne boutique.",
          "This application belongs to a different shop of this company. Select that shop.",
        )}
      </p>
    );
  return (
    <Editor
      {...props}
      key={refresh}
      initial={q.data}
      reload={() => {
        props.onDirty(false);
        key((v) => v + 1);
        void q.refetch();
      }}
    />
  );
}
function labels(t: Translate) {
  return {
    legal_name: t("Statutaire naam", "Eingetragener Name", "Raison sociale", "Registered name"),
    legal_entity_type: t("Rechtsvorm", "Rechtsform", "Forme juridique", "Legal form"),
    registration_country: t(
      "Land van inschrijving",
      "Registerland",
      "Pays d’immatriculation",
      "Country of registration",
    ),
    address_country: t("Land van adres", "Adressland", "Pays de l’adresse", "Address country"),
    address_line1: t(
      "Straat en huisnummer",
      "Straße und Hausnummer",
      "Adresse",
      "Street and number",
    ),
    address_line2: t("Toevoeging", "Adresszusatz", "Complément d’adresse", "Additional address"),
    postal_code: t("Postcode", "Postleitzahl", "Code postal", "Postal code"),
    city: t("Plaats", "Ort", "Ville", "City"),
    region: t("Regio", "Region", "Région", "Region"),
    business_email: t(
      "Zakelijk e-mailadres",
      "Firmen-E-Mail",
      "E-mail professionnel",
      "Business email",
    ),
    business_phone: t(
      "Zakelijk telefoonnummer",
      "Geschäftstelefon",
      "Téléphone professionnel",
      "Business phone",
    ),
    website_url: t("Website (https)", "Website (https)", "Site web (https)", "Website (https)"),
    register: t("KVK-nummer", "KVK-Nummer", "N° KVK", "KvK number"),
    vat: t("Btw-nummer", "USt-IdNr.", "Numéro de TVA", "VAT number"),
    contact_name: t("Contactpersoon", "Kontaktperson", "Nom du contact", "Contact name"),
    contact_email: t(
      "E-mailadres contactpersoon",
      "Kontakt-E-Mail",
      "E-mail du contact",
      "Contact email",
    ),
    contact_phone: t(
      "Telefoonnummer contactpersoon",
      "Telefon der Kontaktperson",
      "Téléphone du contact",
      "Contact phone",
    ),
    categories: t(
      "Productcategorieën",
      "Produktkategorien",
      "Catégories de produits",
      "Product categories",
    ),
    expected_monthly_orders: t(
      "Verwachte bestellingen per maand",
      "Erwartete Bestellungen pro Monat",
      "Commandes prévues par mois",
      "Expected monthly orders",
    ),
    business_summary: t(
      "Wat verkoop je?",
      "Was verkaufst du?",
      "Que vendez-vous ?",
      "What do you sell?",
    ),
    seller_note: t(
      "Toelichting voor BORVAT",
      "Hinweis für BORVAT",
      "Note à BORVAT",
      "Note for BORVAT",
    ),
    identity: t("Bedrijfsgegevens", "Firmendaten", "Identité de l’entreprise", "Legal identity"),
    application: t("Verkoopplan", "Verkaufsplan", "Activité commerciale", "Selling plan"),
    review: t(
      "Controleren en indienen",
      "Prüfen und einreichen",
      "Vérification et envoi",
      "Review and submit",
    ),
  };
}
function statusName(t: Translate, status: string) {
  const names: Record<string, string> = {
    draft: t("Concept", "Entwurf", "Brouillon", "Draft"),
    information_required: t(
      "Aanvulling gevraagd",
      "Rückfrage",
      "Informations demandées",
      "Information requested",
    ),
    submitted: t("Ingediend", "Eingereicht", "Demande envoyée", "Submitted"),
    under_review: t("In beoordeling", "In Prüfung", "En cours d’examen", "In review"),
    approved: t("Goedgekeurd", "Genehmigt", "Approuvée", "Approved"),
    rejected: t("Afgewezen", "Abgelehnt", "Refusée", "Rejected"),
    suspended: t("Opgeschort", "Gesperrt", "Suspendue", "Suspended"),
  };
  return names[status] ?? t("Bijgewerkt", "Aktualisiert", "Mise à jour", "Updated");
}

type Part = "identity" | "application" | "review";
type FieldName = keyof LegalDraft | keyof AppDraft;
type Notice = "saved" | "submitted" | "partial" | "clear" | "failed" | "stale" | "unavailable";
function Editor({
  initial,
  workspace,
  t,
  lang,
  onDirty,
  onBusy,
  reload,
}: WorkspaceProps & { initial: IntakeSnapshot; reload: () => void }) {
  const [saved, setSaved] = useState(initial);
  const [legal, setLegal] = useState(() => identityForm(initial.legal));
  const [plan, setPlan] = useState(() => applicationForm(initial.app));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [invalid, indicate] = useState<FieldName | null>(null);
  const [part, setPart] = useState<Part>(() =>
    !appEditable(initial.app) || canReopen(initial) || !reviewEligibility(initial)
      ? "review"
      : initial.legal.verification_status && !validateIdentity(identityForm(initial.legal))
        ? "application"
        : "identity",
  );
  const lock = useRef(false);
  const focus = useRef<HTMLHeadingElement>(null);
  const { app } = saved;
  const label = labels(t);
  const region = legal.registration_country;
  const profile = intakeProfile(region);
  if (region !== "NL")
    label.register =
      region === "DE"
        ? t("Handelsregister", "Registereintrag", "Registre allemand", "German register entry")
        : profile.label;
  const mayEdit = appEditable(app) && !canReopen(saved);
  const editable = mayEdit && legalEditable(saved.legal);
  const firstDirty = JSON.stringify(legal) !== JSON.stringify(identityForm(saved.legal));
  const secondDirty = JSON.stringify(plan) !== JSON.stringify(applicationForm(app));
  const dirty = firstDirty || secondDirty;
  const missing = reviewEligibility(saved);
  const reason =
    app?.status === "information_required"
      ? app.information_required_reason
      : canReopen(saved)
        ? app?.rejection_reason
        : app?.status === "suspended"
          ? app.suspension_reason
          : null;
  const unavailable = !!(notice === "unavailable" || notice === "stale");
  useEffect(() => {
    onDirty(dirty);
    if (!dirty && !busy) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, busy, onDirty]);
  const jump = (p: Part) => {
    setPart(p);
    if (!unavailable) setNotice(null);
    indicate(null);
    requestAnimationFrame(() => {
      focus.current?.focus({ preventScroll: true });
      focus.current?.scrollIntoView({ block: "start" });
    });
  };
  const messages = {
    saved: t(
      "Concept opgeslagen.",
      "Entwurf gespeichert.",
      "Brouillon enregistré.",
      "Draft saved.",
    ),
    submitted: t(
      "Ingediend voor beoordeling. Je aanbod is nog niet gepubliceerd.",
      "Zur Prüfung eingereicht. Noch kein Angebot veröffentlicht.",
      "Demande envoyée pour examen. Aucune offre publiée.",
      "Submitted for review. No offers have been published.",
    ),
    partial: t(
      "Een deel is opgeslagen. Controleer je gegevens en sla het ontbrekende deel opnieuw op.",
      "Teilweise gespeichert. Prüfe deine Angaben und speichere den fehlenden Teil erneut.",
      "Enregistrement partiel. Vérifiez vos données et réessayez pour la partie manquante.",
      "Partly saved. Check your details and retry to save the remaining fields.",
    ),
    clear: t(
      "Dit veld kan hier niet worden gewist. Herstel de waarde of vraag BORVAT om een correctie.",
      "Dieses Feld kann hier nicht gelöscht werden. Stelle es wieder her oder frage BORVAT.",
      "Ce champ ne peut pas être effacé ici. Rétablissez sa valeur ou contactez BORVAT.",
      "This field cannot be cleared here. Restore its value or ask BORVAT for a correction.",
    ),
    stale: t(
      "De gegevens zijn gewijzigd. Laad de actuele versie voor je verdergaat.",
      "Die Daten haben sich geändert. Lade die aktuelle Version.",
      "Ces données ont changé. Rechargez la version actuelle.",
      "Details changed. Reload the current version before continuing.",
    ),
    failed: failure(t),
    unavailable: t(
      "Geen bevestiging van de beoordelingsdienst. Laad de status opnieuw. Een concept geldt niet als ingediend.",
      "Keine Bestätigung der Prüfstelle. Aktualisiere den Status. Ein Entwurf gilt nicht als eingereicht.",
      "Aucune confirmation du service. Actualisez le statut. Un brouillon ne vaut pas envoi.",
      "No review confirmation. Reload the current status. A draft does not count as submitted.",
    ),
  };
  async function commit(action: Part | "reopen") {
    if (lock.current || unavailable) return;
    const error =
      action === "identity"
        ? validateIdentity(legal, false)
        : action === "application"
          ? validateApplication(plan, false)
          : null;
    if (error) {
      indicate(error);
      setNotice(null);
      const node = document.getElementById("intake-" + error);
      node?.focus({ preventScroll: true });
      node?.scrollIntoView({ block: "center" });
      return;
    }
    if (action === "review" && (missing || dirty)) return;
    lock.current = true;
    setBusy(true);
    onBusy(true);
    setNotice(null);
    indicate(null);
    try {
      const next =
        action === "identity"
          ? await saveLegal(memberIntake, saved, legal)
          : action === "application"
            ? await saveApplication(memberIntake, saved, plan, workspace.store_id)
            : action === "reopen"
              ? await reopenIntake(memberIntake, saved)
              : await submitIntake(memberIntake, saved);
      setSaved(next);
      if (action === "reopen") jump("identity");
      if (action === "identity") {
        setLegal(identityForm(next.legal));
        if (!validateIdentity(identityForm(next.legal))) jump("application");
      } else if (action === "application") {
        setPlan(applicationForm(next.app));
        if (!reviewEligibility(next) && !firstDirty) jump("review");
      }
      setNotice(action === "review" ? "submitted" : "saved");
    } catch (error) {
      if (error instanceof PartialIntakeError) {
        setSaved(error.confirmed);
        setNotice("partial");
      } else if (error instanceof Error && error.message === "clear") setNotice("clear");
      else if (error instanceof Error && ["stale", "scope", "actor"].includes(error.message))
        setNotice("stale");
      else setNotice(action === "review" || action === "reopen" ? "unavailable" : "failed");
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy(false);
      requestAnimationFrame(() => focus.current?.scrollIntoView({ block: "start" }));
    }
  }
  const edit = () => {
    indicate(null);
    if (!unavailable) setNotice(null);
  };
  const fields = (
    k: FieldName,
    props: {
      required?: boolean;
      hint?: string;
      children?: ReactNode;
      wide?: boolean;
      locked?: boolean;
    } = {},
  ) => {
    const long = k === "business_summary" || k === "seller_note";
    const propsOf = {
      id: "intake-" + k,
      value: k in legal ? legal[k as keyof LegalDraft] : plan[k as keyof AppDraft],
      className: inputStyle,
      disabled: !!props.locked,
      "aria-invalid": invalid === k || undefined,
      "aria-describedby": props.hint ? "hint-" + k : undefined,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
      ) => {
        edit();
        const value = e.target.value;
        if (k === "registration_country")
          setLegal({
            ...legal,
            registration_country: value,
            address_country: legal.address_country === region ? value : legal.address_country,
          });
        else if (k in legal)
          setLegal({ ...legal, [k]: k === "address_country" ? value.toUpperCase() : value });
        else setPlan({ ...plan, [k]: value });
      },
    };
    return (
      <div key={k} className={props.wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
        <label htmlFor={propsOf.id} className="font-semibold">
          {label[k]}
          {props.required ? <span aria-hidden>&nbsp;*</span> : null}
        </label>
        {props.children ? (
          <select {...propsOf}>{props.children}</select>
        ) : long ? (
          <textarea {...propsOf} rows={3} maxLength={k === "seller_note" ? 2000 : 4000} />
        ) : (
          <input
            {...propsOf}
            type={
              k.endsWith("_email")
                ? "email"
                : k.endsWith("_phone")
                  ? "tel"
                  : k === "website_url"
                    ? "url"
                    : "text"
            }
            inputMode={
              k === "expected_monthly_orders" || (k === "register" && region !== "DE")
                ? "numeric"
                : undefined
            }
            maxLength={
              k === "address_country"
                ? 2
                : k === "register" || k === "vat"
                  ? 64
                  : k === "expected_monthly_orders"
                    ? 8
                    : k === "categories"
                      ? 2500
                      : k === "website_url"
                        ? 263
                        : 256
            }
          />
        )}
        {props.hint && (
          <p id={"hint-" + k} className="mt-1 text-[13px] text-muted-foreground">
            {props.hint}
          </p>
        )}
      </div>
    );
  };
  const entities: Record<(typeof entityTypes)[number], string> = {
    sole_trader: t("Eenmanszaak", "Einzelunternehmen", "Entreprise individuelle", "Sole trader"),
    partnership: t(
      "Personenvennootschap",
      "Personengesellschaft",
      "Société de personnes",
      "Partnership",
    ),
    private_limited: t(
      "Besloten vennootschap",
      "Gesellschaft mit beschränkter Haftung",
      "Société à responsabilité limitée",
      "Private limited company",
    ),
    public_limited: t(
      "Naamloze vennootschap",
      "Aktiengesellschaft",
      "Société anonyme",
      "Public limited company",
    ),
    cooperative: t("Coöperatie", "Genossenschaft", "Coopérative", "Cooperative"),
    foundation: t("Stichting", "Stiftung", "Fondation", "Foundation"),
    association: t("Vereniging", "Verein", "Association", "Association"),
    branch: t("Bijkantoor", "Niederlassung", "Succursale", "Branch"),
    other: t("Anders", "Andere", "Autre", "Other"),
  };
  const complete = app?.status === "approved";
  const steps: Part[] = ["identity", "application", "review"];
  const problem =
    missing && missing !== "identity" && missing !== "application" ? label[missing] : null;
  const locked = saved.legal.identifiers.some((i) =>
    ["kvk", "company_registration", "vat"].includes(i.type),
  );
  const needsRegistry =
    conflict(saved.legal) ||
    saved.legal.identifiers.some(
      (i) =>
        ["kvk", "company_registration", "vat"].includes(i.type) &&
        i.verification_status === "rejected",
    );
  const help = t(
    "Controleer het gemarkeerde veld",
    "Prüfe das markierte Feld",
    "Vérifiez le champ signalé",
    "Check the highlighted field",
  );
  const req = t(
    "De velden met * zijn nodig voor de beoordeling. Je kunt tussendoor een concept opslaan.",
    "Für die Prüfung sind alle Felder mit * nötig. Ein Entwurf kann vorher gespeichert werden.",
    "Les champs marqués * sont requis pour l’examen. Vous pouvez enregistrer un brouillon.",
    "Fields with * are needed for review. You can save a draft as you go.",
  );
  const rows: [string, string][] = [
    ...Object.entries(identityForm(saved.legal)).map(([key, v]): [string, string] => [
      label[key as keyof LegalDraft],
      key === "legal_entity_type" ? (entities[v as keyof typeof entities] ?? v) : v,
    ]),
    ...Object.entries(applicationForm(app)).map(([key, v]): [string, string] => [
      label[key as keyof AppDraft],
      v,
    ]),
  ];
  return (
    <div className="grid items-start gap-5 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
      <aside className="space-y-4 md:sticky md:top-28 md:max-h-[calc(100dvh-8rem)] md:overflow-y-auto">
        <p className="flex items-center gap-2 font-semibold text-brand">
          <ShieldCheck aria-hidden size={19} />
          {statusName(t, app?.status ?? "draft")}
        </p>
        <nav
          aria-label={t(
            "Aanvraagstappen",
            "Antragsschritte",
            "Étapes de la demande",
            "Application steps",
          )}
          className="grid grid-cols-1 gap-1"
        >
          {steps.map((s, i) => {
            const done =
              s === "identity"
                ? !!saved.legal.verification_status &&
                  !firstDirty &&
                  !validateIdentity(legal) &&
                  !needsRegistry
                : s === "application"
                  ? !!app && !secondDirty && !validateApplication(plan)
                  : !!app && !mayEdit;
            return (
              <button
                key={s}
                className={
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-left font-semibold enabled:hover:underline " +
                  (s === part ? "bg-primary text-primary-foreground" : "bg-muted")
                }
                aria-current={s === part ? "step" : undefined}
                type="button"
                disabled={busy}
                onClick={() => jump(s)}
              >
                <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-current text-xs">
                  {done ? (
                    <Check size={15} aria-label={t("Voltooid", "Fertig", "Terminé", "Complete")} />
                  ) : (
                    i + 1
                  )}
                </span>
                {label[s]}
              </button>
            );
          })}
        </nav>
        <p className="text-muted-foreground">{decision(t)}</p>
        {dirty && (
          <p className="font-semibold">
            {t(
              "Er zijn niet-opgeslagen wijzigingen.",
              "Ungespeicherte Änderungen.",
              "Modifications non enregistrées.",
              "Unsaved changes.",
            )}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className={controlStyle}
          disabled={busy}
          onClick={() => {
            if (!dirty || discard(t)) reload();
          }}
        >
          <RefreshCw aria-hidden />
          {retry(t)}
        </Button>
      </aside>
      <section className={box + " space-y-4 [overflow-wrap:anywhere]"} aria-busy={busy}>
        <h2 className="scroll-mt-32 text-xl font-bold" ref={focus} tabIndex={-1}>
          {label[part]}
        </h2>
        {reason && <p className="rounded-xl border-l-4 border-brand bg-accent p-3">{reason}</p>}
        {notice && (
          <p
            role={notice === "saved" || notice === "submitted" ? "status" : "alert"}
            className="rounded-xl bg-accent p-3 font-semibold"
          >
            {messages[notice]}
          </p>
        )}
        {invalid && (
          <p role="alert" className="font-semibold">
            {help} · {label[invalid]}
          </p>
        )}
        {needsRegistry && (
          <p role="alert">
            {t(
              "De registratiegegevens vragen aandacht. Controleer afgewezen nummers of vraag BORVAT om een correctie bij tegenstrijdige gegevens.",
              "Prüfe abgelehnte Nummern. Bei widersprüchlichen Daten bitte BORVAT um Korrektur.",
              "Vérifiez les numéros refusés. En cas de conflit, demandez une correction à BORVAT.",
              "Check rejected numbers or ask BORVAT to correct conflicting records.",
            )}
          </p>
        )}
        {part === "identity" ? (
          <form
            autoComplete="off"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (editable) void commit("identity");
            }}
            className="space-y-5"
          >
            <p className="text-muted-foreground">{req}</p>
            <fieldset
              className="grid min-w-0 gap-4 sm:grid-cols-2"
              disabled={!editable || busy || unavailable}
            >
              <legend className="sr-only">{label.identity}</legend>
              {fields("registration_country", {
                required: true,
                locked: locked || !!legal.register || !!legal.vat,
                children: intakeMarkets.map((c) => (
                  <option key={c} value={c}>
                    {new Intl.DisplayNames(lang, { type: "region" }).of(c)}
                  </option>
                )),
              })}
              {fields("legal_entity_type", {
                required: true,
                children: (
                  <>
                    <option value="">
                      {t(
                        "Kies een rechtsvorm",
                        "Rechtsform wählen",
                        "Choisir une forme",
                        "Choose a legal form",
                      )}
                    </option>
                    {entityTypes.map((e) => (
                      <option key={e} value={e}>
                        {entities[e]}
                      </option>
                    ))}
                  </>
                ),
              })}
              {fields("legal_name", { required: true, wide: true })}
              {fields("register", {
                required: true,
                locked: lockedIdentifier(saved.legal, "register"),
                hint: region === "DE" ? profile.label + " · " + profile.hint : profile.hint,
              })}
              {fields("vat", {
                required: true,
                locked: lockedIdentifier(saved.legal, "vat"),
                hint:
                  region === "NL"
                    ? "NLXXXXXXXXXBXX"
                    : region === "BE"
                      ? "BE0XXXXXXXXX"
                      : region === "DE"
                        ? "DEXXXXXXXXX"
                        : "FRXX + SIREN",
              })}
              <p className="text-muted-foreground sm:col-span-2">
                {t(
                  "Deze controle kijkt alleen naar het formaat. Het btw-nummer is een voorwaarde voor deze proef. Wijzigingen van een vastgelegde registratie lopen via BORVAT.",
                  "Nur das Format wird geprüft. Für diesen Test ist die USt-IdNr. erforderlich. Wende dich bei Änderungen der hinterlegten Registrierung an BORVAT.",
                  "Seul le format est contrôlé. La TVA est requise pour cet essai. Contactez BORVAT pour corriger une immatriculation enregistrée.",
                  "This checks format only. A VAT number is required for this pilot. Contact BORVAT for changes to a recorded registration.",
                )}
              </p>
              {fields("address_line1", { required: true })}
              {fields("address_line2")}
              {fields("postal_code", { required: true })}
              {fields("city", { required: true })}
              {fields("region")}
              {fields("address_country", { required: true, hint: "NL · BE · DE · FR" })}
              {fields("business_email")}
              {fields("business_phone")}
              {fields("website_url", { wide: true })}
            </fieldset>
            {editable && (
              <Button className={controlStyle} type="submit" disabled={busy || unavailable}>
                {busy
                  ? loading(t)
                  : t(
                      "Bedrijfsgegevens opslaan",
                      "Firmendaten speichern",
                      "Enregistrer les données",
                      "Save legal identity",
                    )}
                <ArrowRight aria-hidden />
              </Button>
            )}
          </form>
        ) : part === "application" ? (
          <form
            className="space-y-5"
            autoComplete="off"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (mayEdit) void commit("application");
            }}
          >
            <p className="text-muted-foreground">{req}</p>
            <fieldset
              disabled={!mayEdit || busy || unavailable}
              className="grid min-w-0 gap-4 sm:grid-cols-2"
            >
              <legend className="sr-only">{label.application}</legend>
              {fields("contact_name", { required: true })}
              {fields("contact_email", { required: true })}
              {fields("contact_phone")}
              {fields("expected_monthly_orders", {
                hint: t(
                  "Geheel getal vanaf 0",
                  "Ganze Zahl ab 0",
                  "Nombre entier à partir de 0",
                  "Whole number from 0",
                ),
              })}
              {fields("categories", {
                wide: true,
                required: true,
                hint: t(
                  "Maximaal 20, gescheiden door komma’s",
                  "Bis zu 20, durch Kommas getrennt",
                  "20 au maximum, séparées par des virgules",
                  "Up to 20, separated by commas",
                ),
              })}
              {fields("business_summary", { wide: true })}
              {fields("seller_note", { wide: true })}
            </fieldset>
            {mayEdit && (
              <Button className={controlStyle} type="submit" disabled={busy || unavailable}>
                {busy
                  ? loading(t)
                  : t(
                      "Verkoopplan opslaan",
                      "Verkaufsplan speichern",
                      "Enregistrer l’activité",
                      "Save selling plan",
                    )}
                <ArrowRight aria-hidden />
              </Button>
            )}
          </form>
        ) : (
          <>
            <p className="font-semibold">
              {t(
                "Opgeslagen gegevens",
                "Gespeicherte Daten",
                "Données enregistrées",
                "Saved information",
              )}
            </p>
            <dl className="divide-y border-y">
              {rows
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="grid gap-1 py-2 sm:grid-cols-2 sm:gap-4">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="whitespace-pre-line font-semibold">{v}</dd>
                  </div>
                ))}
            </dl>
            {canReopen(saved) ? (
              <div className="space-y-2">
                <p>
                  {t(
                    "Open de gegevens en het verkoopplan opnieuw als concept. De eerdere beoordeling blijft bewaard.",
                    "Firmendaten und Antrag wieder als Entwurf öffnen. Die frühere Entscheidung bleibt erhalten.",
                    "Rouvrez les données et le dossier en brouillon. La décision précédente reste enregistrée.",
                    "Reopen the business details and selling plan as drafts. The earlier decision stays on record.",
                  )}
                </p>
                <Button
                  className={controlStyle}
                  type="button"
                  disabled={busy || unavailable}
                  onClick={() => commit("reopen")}
                >
                  {busy
                    ? loading(t)
                    : t(
                        "Als concept heropenen",
                        "Als Entwurf öffnen",
                        "Réouvrir en brouillon",
                        "Reopen as draft",
                      )}
                </Button>
              </div>
            ) : mayEdit ? (
              <div className="space-y-4">
                {(missing || dirty) && (
                  <div className="rounded-xl bg-accent p-4">
                    <p>
                      {dirty
                        ? t(
                            "Sla je wijzigingen op voor je de aanvraag indient.",
                            "Speichere deine Änderungen vor dem Einreichen.",
                            "Enregistrez avant d’envoyer la demande.",
                            "Save your changes before submitting.",
                          )
                        : t(
                            "Vul je aanvraag aan.",
                            "Vervollständige den Antrag.",
                            "Complétez la demande.",
                            "Complete your application.",
                          )}{" "}
                      {problem}
                    </p>
                    <button
                      className="min-h-11 font-bold text-brand underline"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        jump(
                          firstDirty ||
                            (!secondDirty &&
                              (missing === "identity" || (!!missing && missing in legal)))
                            ? "identity"
                            : "application",
                        )
                      }
                    >
                      {t("Aanpassen", "Bearbeiten", "Modifier", "Edit")}
                    </button>
                  </div>
                )}
                {saved.legal.registration_country && saved.legal.registration_country !== "NL" && (
                  <p>
                    {t(
                      "Buiten Nederland kun je alleen indienen als de beoordelingsdienst voor je land aanstaat. Je concept blijft bewaard.",
                      "Außerhalb der Niederlande ist die Einreichung nur für freigeschaltete Länder verfügbar. Der Entwurf bleibt gespeichert.",
                      "Hors des Pays-Bas, l’envoi dépend de l’activation du service local. Le brouillon reste enregistré.",
                      "Outside the Netherlands, submission requires review service activation for your country. Your draft stays saved.",
                    )}
                  </p>
                )}
                <Button
                  className={controlStyle}
                  type="button"
                  disabled={busy || dirty || !!missing || unavailable}
                  onClick={() => commit("review")}
                >
                  <ClipboardCheck aria-hidden />
                  {busy
                    ? loading(t)
                    : t(
                        "Indienen voor beoordeling",
                        "Zur Prüfung einreichen",
                        "Envoyer pour examen",
                        "Submit for review",
                      )}
                </Button>
              </div>
            ) : complete ? (
              <Button className={controlStyle} asChild>
                <Link to="/seller">
                  {t(
                    "Naar mijn verkoopaccount",
                    "Zum Verkäuferkonto",
                    "Mon compte vendeur",
                    "My seller account",
                  )}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            ) : (
              <p>{statusName(t, app?.status ?? "")}</p>
            )}
            {app && app.history.length > 0 && (
              <details>
                <summary className="cursor-pointer rounded-xl py-3 font-semibold">
                  <History className="mr-1 inline" aria-hidden size={16} />{" "}
                  {t(
                    "Verloop van de aanvraag",
                    "Verlauf des Antrags",
                    "Historique",
                    "Application history",
                  )}
                </summary>
                <ol className="space-y-2">
                  {app.history.map((event, i) => (
                    <li className="flex flex-wrap justify-between gap-2" key={i}>
                      <span>{statusName(t, event.to_status ?? "")}</span>
                      <time dateTime={event.occurred_at}>
                        {new Intl.DateTimeFormat(lang, {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Europe/Amsterdam",
                        }).format(new Date(event.occurred_at))}
                      </time>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        )}
      </section>
    </div>
  );
}
