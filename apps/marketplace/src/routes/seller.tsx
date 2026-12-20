import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useRef } from "react";
import { ArrowRight, Building2, ShieldCheck, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  controlStyle,
  inputStyle,
  useIntakeLanguage,
  type Translate,
} from "@/components/intake-language";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import {
  enableSeller,
  sellerAccess,
  savePublicName,
  type SellerAccess,
} from "@/hooks/useSellerData";
import { publicSellerName } from "@/lib/catalog/public-product-claims";
import { validCopy } from "@/lib/catalog/seller-fields";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/seller")({
  head: () => ({
    meta: [
      { title: "Verkopen op BORVAT" },
      {
        name: "description",
        content: "Koppel je bedrijf, volg je aanvraag en beheer je openbare winkelnaam.",
      },
      { property: "og:title", content: "Verkopen op BORVAT" },
    ],
  }),
  component: SellerLayout,
});
function SellerLayout() {
  const shop = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === "/seller/$id"),
  });
  return shop ? <Outlet /> : <Seller />;
}
function Seller() {
  const actor = useVerifiedBuyer();
  const { selector, t, lang } = useIntakeLanguage();
  const heading = t(
    "Verkopen op BORVAT",
    "Auf BORVAT verkaufen",
    "Vendre sur BORVAT",
    "Sell on BORVAT",
  );
  return (
    <div lang={lang} className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-sm md:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight">{heading}</h1>
        {selector}
      </div>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-3xl border bg-card p-5 shadow-sm md:p-8">
          {actor.id ? (
            <SellerGate key={actor.id} actor={actor.id} t={t} />
          ) : actor.phase === "loading" ? (
            <p role="status">
              {t(
                "Account controleren…",
                "Konto wird geprüft…",
                "Vérification du compte…",
                "Checking account…",
              )}
            </p>
          ) : (
            <div className="space-y-5">
              <Store aria-hidden className="text-brand" size={38} />
              <h2 className="text-2xl font-bold">
                {t(
                  "Aan de slag met je bedrijf",
                  "Mit deinem Unternehmen starten",
                  "Inscrire votre entreprise",
                  "Get started with your business",
                )}
              </h2>
              <p className="text-base leading-relaxed">
                {t(
                  "Log in om je bedrijf te koppelen of je aanvraag verder in te vullen.",
                  "Melde dich an, um dein Unternehmen zu verknüpfen oder deinen Antrag fortzusetzen.",
                  "Connectez-vous pour rattacher votre entreprise ou poursuivre votre demande.",
                  "Sign in to link a business or resume your application.",
                )}
              </p>
              <Button className={controlStyle} asChild>
                <Link to="/auth" search={{ next: "/seller/onboarding" }}>
                  {t(
                    "Inloggen of registreren",
                    "Anmelden oder registrieren",
                    "Se connecter ou créer un compte",
                    "Sign in or register",
                  )}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </div>
          )}
        </section>
        <aside className="space-y-6 rounded-3xl bg-[#102e69] p-6 text-white md:p-8">
          <div className="flex items-center gap-3">
            <Building2 aria-hidden />
            <h2 className="text-lg font-bold">
              {t(
                "Wat heb je nodig?",
                "Was brauchst du?",
                "Que faut-il préparer ?",
                "What will you need?",
              )}
            </h2>
          </div>
          <p className="leading-relaxed">
            {t(
              "Voor deze proef vragen we je bedrijfsnaam, adres, inschrijving, btw-nummer en contactgegevens.",
              "Für den Test benötigen wir Firmenname, Anschrift, Registerangaben, USt-IdNr. und Kontaktdaten.",
              "Pour cet essai, préparez la raison sociale, l’adresse, l’immatriculation, le numéro de TVA et les coordonnées.",
              "For this pilot, prepare your legal name, address, registration, VAT number and contact details.",
            )}
          </p>
          <div className="border-t border-white/30 pt-5">
            <p className="mb-2 flex items-center gap-2 text-base font-bold">
              <ShieldCheck aria-hidden />
              {t(
                "Controle vóór publicatie",
                "Prüfung vor Veröffentlichung",
                "Contrôle avant publication",
                "Review before publication",
              )}
            </p>
            <p className="leading-relaxed">
              {t(
                "Een medewerker beoordeelt je aanvraag. Met een concept zet je niets te koop.",
                "Dein Antrag wird geprüft. Ein Entwurf stellt keine Angebote online.",
                "Une personne examine votre demande. Un brouillon ne met aucun article en vente.",
                "A reviewer checks your application. Saving a draft does not publish an offer.",
              )}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function SellerGate({ actor, t }: { actor: string; t: Translate }) {
  const [revision, reload] = useState(0);
  const access = useQuery({
    queryKey: ["seller-access", actor, revision],
    queryFn: () => sellerAccess(supabase, actor),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (access.isError)
    return (
      <div className="space-y-4">
        <p role="alert">
          {t(
            "Je verkoopstatus is niet beschikbaar.",
            "Der Verkaufsstatus ist derzeit nicht verfügbar.",
            "Statut vendeur indisponible.",
            "Seller status is unavailable.",
          )}
        </p>
        <Button className={controlStyle} onClick={() => reload((v) => v + 1)}>
          {t("Opnieuw proberen", "Erneut versuchen", "Réessayer", "Retry")}
        </Button>
        <ApplicationLink t={t} />
      </div>
    );
  if (!access.data)
    return (
      <p role="status">
        {t("Gegevens ophalen…", "Daten werden geladen…", "Chargement…", "Loading…")}
      </p>
    );
  return (
    <AccessActions
      key={revision}
      initial={access.data}
      actor={actor}
      t={t}
      reload={() => reload((v) => v + 1)}
    />
  );
}

function ApplicationLink({ t }: { t: Translate }) {
  return (
    <Button className={controlStyle} variant="outline" asChild>
      <Link to="/seller/onboarding">
        {t("Naar mijn aanvraag", "Zu meinem Antrag", "Ma demande", "My application")}
        <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
}

function AccessActions({
  actor,
  initial,
  t,
  reload,
}: {
  actor: string;
  initial: SellerAccess;
  t: Translate;
  reload: () => void;
}) {
  const [current, setCurrent] = useState(initial);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState<"saved" | "active" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const profile = current.profile;
  const clean = publicSellerName(name);
  const valid =
    clean && clean.length <= 80 && validCopy(clean, "title") && clean !== profile?.seller_shop_name;
  async function apply() {
    if (lock.current || !current.approved || (current.seller && (!preview || !profile))) return;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result =
        profile && preview
          ? await savePublicName(supabase, profile, preview)
          : await enableSeller(supabase, actor);
      setCurrent(result);
      setNotice(profile ? "saved" : "active");
      setName("");
      setPreview(null);
    } catch {
      setNotice("failed");
      setPreview(null);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <Store size={32} className="text-brand" aria-hidden />
      {profile ? (
        <>
          <h2 className="text-xl font-bold">
            {t(
              "Mijn verkoopaccount",
              "Mein Verkäuferkonto",
              "Mon compte vendeur",
              "My seller account",
            )}
          </h2>
          <Button asChild className={controlStyle}>
            <Link to="/seller/dashboard">
              {t("Verkoopcentrum", "Verkaufsübersicht", "Espace vendeur", "Seller centre")}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
          <div className="space-y-3 border-t pt-4">
            <p className="font-bold">
              {t(
                "Openbare winkelnaam",
                "Öffentlicher Shopname",
                "Nom public de la boutique",
                "Public shop name",
              )}
            </p>
            <p className="break-words [overflow-wrap:anywhere]">
              {publicSellerName(profile.seller_shop_name) ??
                t("Nog niet gekozen", "Noch nicht ausgewählt", "À définir", "Not set yet")}
            </p>
            <p className="leading-relaxed text-muted-foreground">
              {t(
                "Deze naam is zichtbaar bij alle artikelen van dit account. Gebruik 3 tot 80 tekens, zonder contactgegevens.",
                "Dieser Name erscheint bei allen Artikeln des Kontos. 3 bis 80 Zeichen, ohne Kontaktdaten.",
                "Ce nom apparaît sur tous les articles du compte. Utilisez 3 à 80 caractères, sans coordonnées.",
                "This name appears on all items for this account. Use 3 to 80 characters without contact details.",
              )}
            </p>
            {preview ? (
              <div className="space-y-3 rounded-xl bg-accent p-4">
                <p className="font-semibold [overflow-wrap:anywhere]">
                  {t("Verkocht door", "Verkauft von", "Vendu par", "Sold by")} {preview}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button className={controlStyle} disabled={busy} onClick={apply}>
                    {t(
                      "Naam publiceren",
                      "Namen veröffentlichen",
                      "Publier le nom",
                      "Publish name",
                    )}
                  </Button>
                  <Button
                    className={controlStyle}
                    variant="outline"
                    disabled={busy}
                    onClick={() => setPreview(null)}
                  >
                    {t("Terug", "Zurück", "Retour", "Back")}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <label className="block font-semibold">
                  {t("Nieuwe winkelnaam", "Neuer Shopname", "Nouveau nom", "New shop name")}
                  <input
                    className={inputStyle}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setNotice(null);
                    }}
                    maxLength={80}
                  />
                </label>
                <Button
                  className={controlStyle}
                  variant="outline"
                  disabled={!valid || busy}
                  onClick={() => {
                    setPreview(clean);
                    setNotice(null);
                  }}
                >
                  {t("Voorbeeld bekijken", "Vorschau", "Aperçu", "Preview")}
                </Button>
              </>
            )}
          </div>
        </>
      ) : current.approved ? (
        <>
          <h2 className="text-xl font-bold">
            {t(
              "Verkoperstoegang activeren",
              "Verkäuferzugang aktivieren",
              "Activer l’accès vendeur",
              "Enable seller access",
            )}
          </h2>
          <p>
            {t(
              "De aanvraag is goedgekeurd. Activeer de verkopersrol voor dit account.",
              "Der Antrag wurde genehmigt. Aktiviere die Verkäuferrolle für dieses Konto.",
              "Votre demande est acceptée. Activez le rôle vendeur sur ce compte.",
              "Your application was approved. Activate the seller role for this account.",
            )}
          </p>
          <Button className={controlStyle} disabled={busy} onClick={apply}>
            {t("Toegang activeren", "Zugang aktivieren", "Activer l’accès", "Enable access")}
          </Button>
        </>
      ) : (
        <>
          <h2 className="text-xl font-bold">
            {t("Mijn aanvraag", "Mein Antrag", "Ma demande", "My application")}
          </h2>
          <p>
            {t(
              "Begin met je bedrijfsgegevens of bekijk de voortgang van je aanvraag.",
              "Beginne mit den Firmendaten oder prüfe den Stand deines Antrags.",
              "Renseignez votre entreprise ou consultez l’avancement de votre demande.",
              "Enter your business details or track your application.",
            )}
          </p>
        </>
      )}
      {notice === "failed" ? (
        <div className="space-y-2">
          <p role="alert">
            {t(
              "Niet bevestigd. Controleer de huidige status voor je het opnieuw probeert.",
              "Nicht bestätigt. Prüfe zuerst den aktuellen Stand.",
              "Action non confirmée. Vérifiez le statut actuel.",
              "Not confirmed. Check the current status before retrying.",
            )}
          </p>
          <Button variant="outline" className={controlStyle} onClick={reload}>
            {t("Status vernieuwen", "Status aktualisieren", "Actualiser", "Refresh")}
          </Button>
        </div>
      ) : notice ? (
        <p role="status">
          {notice === "active"
            ? t("Toegang bevestigd.", "Zugang bestätigt.", "Accès confirmé.", "Access confirmed.")
            : t("Naam gepubliceerd.", "Name veröffentlicht.", "Nom publié.", "Name published.")}
        </p>
      ) : null}
      <ApplicationLink t={t} />
    </div>
  );
}
