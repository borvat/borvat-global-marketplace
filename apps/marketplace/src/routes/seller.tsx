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
  const [preview, setPreview] = useState<string | null | undefined>();
  const [notice, setNotice] = useState<"saved" | "active" | "removed" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const profile = current.profile;
  const clean = publicSellerName(name);
  const choice = current.choice;
  const canChoose = !!(current.approved && current.seller && choice?.eligible);
  const valid =
    canChoose &&
    clean &&
    validCopy(clean, "title") &&
    (clean !== profile?.seller_shop_name || clean !== choice?.chosen);
  async function apply() {
    if (
      lock.current ||
      (profile
        ? preview === undefined || (preview === null ? !choice?.chosen : !canChoose)
        : !current.approved || current.seller)
    )
      return;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result =
        profile && preview !== undefined
          ? await savePublicName(supabase, profile, preview)
          : await enableSeller(supabase, actor);
      setCurrent(result);
      setNotice(profile ? (preview === null ? "removed" : "saved") : "active");
      setName("");
      setPreview(undefined);
    } catch {
      setNotice("failed");
      setPreview(undefined);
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
          {current.seller && current.approved && (
            <Button asChild className={controlStyle}>
              <Link to="/seller/dashboard">
                {t("Verkoopcentrum", "Verkaufsübersicht", "Espace vendeur", "Seller centre")}
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          )}
          <div className="space-y-3 border-t pt-4 [overflow-wrap:anywhere]">
            <h3 className="font-bold">
              {t(
                "Openbare winkelnaam",
                "Öffentlicher Shopname",
                "Nom public de la boutique",
                "Public shop name",
              )}
            </h3>
            {!choice ? (
              <>
                <p role="status">
                  {t(
                    "De openbare naam kan nu niet worden gecontroleerd.",
                    "Der öffentliche Name kann gerade nicht geprüft werden.",
                    "Impossible de vérifier le nom public pour le moment.",
                    "The public name cannot be checked right now.",
                  )}
                </p>
                <Button variant="outline" className={controlStyle} onClick={reload}>
                  {t("Opnieuw proberen", "Erneut versuchen", "Réessayer", "Retry")}
                </Button>
              </>
            ) : (
              <>
                <div className="space-y-1 rounded-xl bg-muted p-3">
                  <p className="font-semibold">
                    {choice.visible
                      ? t(
                          "Zichtbaar bij je gepubliceerde artikelen",
                          "Bei deinen veröffentlichten Artikeln sichtbar",
                          "Visible sur vos articles publiés",
                          "Visible on your published listings",
                        )
                      : t(
                          "Nog niet openbaar",
                          "Noch nicht öffentlich",
                          "Pas encore public",
                          "Not public yet",
                        )}
                  </p>
                  {choice.chosen && (
                    <p>
                      <bdi>{choice.chosen}</bdi>
                    </p>
                  )}
                  {!choice.chosen && publicSellerName(profile.seller_shop_name) && (
                    <p>
                      {t(
                        "Eerder bewaard",
                        "Früher gespeichert",
                        "Ancien nom enregistré",
                        "Previously saved",
                      )}{" "}
                      · <bdi>{publicSellerName(profile.seller_shop_name)}</bdi>
                    </p>
                  )}
                </div>
                {canChoose ? (
                  <p className="leading-relaxed text-muted-foreground">
                    {t(
                      "Na je bevestiging gebruiken we deze handelsnaam voor alle gepubliceerde artikelen van dit account. Gebruik 3 tot 80 tekens, zonder persoonsnaam of contactgegevens.",
                      "Nach deiner Bestätigung steht dieser Handelsname bei allen veröffentlichten Artikeln des Kontos. 3 bis 80 Zeichen, ohne Personenname oder Kontaktdaten.",
                      "Ce nom commercial apparaîtra sur tous les articles publiés du compte après confirmation. 3 à 80 caractères, sans nom personnel ni coordonnées.",
                      "Once confirmed, this trading name appears on all published items for this account. Use 3 to 80 characters without personal names or contact details.",
                    )}
                  </p>
                ) : (
                  <p>
                    {t(
                      "Voor een nieuwe naam heb je goedkeuring en verkooptoegang nodig.",
                      "Für einen neuen Namen sind Freigabe und Verkäuferzugang erforderlich.",
                      "Un nouveau nom nécessite un agrément et un accès vendeur.",
                      "A new name requires approval and seller access.",
                    )}
                  </p>
                )}
                {preview !== undefined ? (
                  <div className="space-y-3 rounded-xl bg-accent p-4">
                    <p className="font-semibold">
                      {preview === null ? (
                        t(
                          "Je winkelnaam verdwijnt van alle artikelen van dit account. Artikelen blijven staan.",
                          "Dein Shopname wird bei allen Artikeln des Kontos entfernt. Die Artikel bleiben bestehen.",
                          "Le nom sera retiré de tous les articles de ce compte. Vos offres restent en place.",
                          "Your shop name will be removed from all items on this account. Listings stay in place.",
                        )
                      ) : (
                        <>
                          {t("Verkocht door", "Verkauft von", "Vendu par", "Sold by")}{" "}
                          <bdi>{preview}</bdi>
                        </>
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button className={controlStyle} disabled={busy} onClick={apply}>
                        {preview === null
                          ? t(
                              "Intrekken bevestigen",
                              "Entfernen bestätigen",
                              "Confirmer le retrait",
                              "Confirm removal",
                            )
                          : t(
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
                        onClick={() => setPreview(undefined)}
                      >
                        {t("Terug", "Zurück", "Retour", "Back")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {canChoose && (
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
                            aria-invalid={name !== "" && !valid}
                            aria-describedby={name && !valid ? "name-check" : undefined}
                          />
                        </label>
                        {name && !valid && (
                          <p id="name-check" className="text-sm">
                            {t(
                              "Kies een andere naam met letters, eventueel cijfers en gewone leestekens. Geen URL of platformnaam.",
                              "Wähle einen anderen Namen mit Buchstaben, optional Ziffern und einfacher Zeichensetzung. Keine URL oder Plattformnamen.",
                              "Choisissez un autre nom en lettres avec, si besoin, des chiffres et une ponctuation simple. Sans URL ni nom de plateforme.",
                              "Choose a different name using letters, optional numbers and simple punctuation. No URL or platform name.",
                            )}
                          </p>
                        )}
                        <Button
                          className={controlStyle}
                          variant="outline"
                          disabled={!valid || busy}
                          onClick={() => {
                            if (clean) setPreview(clean);
                            setNotice(null);
                          }}
                        >
                          {t("Voorbeeld bekijken", "Vorschau", "Aperçu", "Preview")}
                        </Button>
                      </>
                    )}
                    {choice.chosen && (
                      <div>
                        <Button
                          className={controlStyle}
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setPreview(null);
                            setNotice(null);
                          }}
                        >
                          {t("Naam intrekken", "Namen entfernen", "Retirer le nom", "Remove name")}
                        </Button>
                      </div>
                    )}
                  </>
                )}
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
            : notice === "removed"
              ? t("Naam ingetrokken.", "Name entfernt.", "Nom retiré.", "Name removed.")
              : choice?.visible
                ? t("Naam gepubliceerd.", "Name veröffentlicht.", "Nom publié.", "Name published.")
                : t("Naam vastgelegd.", "Name gespeichert.", "Nom enregistré.", "Name saved.")}
        </p>
      ) : null}
      <ApplicationLink t={t} />
    </div>
  );
}
