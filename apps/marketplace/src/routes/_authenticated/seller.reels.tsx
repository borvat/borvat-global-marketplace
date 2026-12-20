import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { formatEur } from "@/lib/format";
import type { ApprovedOfferSnapshot } from "@/lib/reels/domain";
import { scriptPreview, type ScriptLanguage } from "@/lib/reels/script-preview";
import { REEL_UPLOAD_LIMITS } from "@/lib/reels/media";
import { listOwnClipPage, queueVipGeneration, uploadSellerReel } from "@/lib/reels/repository";
import { VipGenerateButton } from "@/components/reels/vip-generate-button";

export const Route = createFileRoute("/_authenticated/seller/reels")({
  head: () => ({ meta: [{ title: "Productvideo's voor verkopers · BORVAT" }] }),
  component: SellerReelsPage,
});
type Results = Awaited<ReturnType<typeof listOwnClipPage>>;
type Phase = "loading" | "ready" | "unavailable" | "expired";
const field = "w-full rounded-lg border border-border bg-background px-3 py-2";
const action = "rounded-xl border px-4 py-2 font-semibold disabled:opacity-50";

function SellerReelsPage() {
  const { user } = Route.useRouteContext();
  return <SellerClips key={user.id} sellerId={user.id} />;
}

function SellerClips({ sellerId }: { sellerId: string }) {
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);
  const [phase, setPhase] = useState<Phase>("loading");
  const [data, setData] = useState<Results | null>(null);
  const [id, choose] = useState("");
  const [busy, working] = useState(false);
  const [notice, setNotice] = useState("");
  const [queued, remember] = useState<string[]>([]);
  const active = useRef(false);
  const running = useRef(false);

  useEffect(() => {
    let cancelled = false;
    active.current = true;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled && session?.user.id !== sellerId) {
        active.current = false;
        setData(null);
        choose("");
        setPhase("expired");
        setNotice("");
      }
    });
    void listOwnClipPage(sellerId, page)
      .then((result) => {
        if (cancelled || !active.current) return;
        setData(result);
        setPhase("ready");
      })
      .catch(() => {
        if (!cancelled && active.current) setPhase("unavailable");
      });
    return () => {
      cancelled = true;
      active.current = false;
      listener.subscription.unsubscribe();
    };
  }, [sellerId, page, revision]);
  function load(n: number) {
    setPhase("loading");
    choose("");
    setData(null);
    setPage(n);
    refresh((v) => v + 1);
  }
  const offer = data?.offers.find((o) => o.offerId === id);
  async function send(task: () => Promise<unknown>, vip: boolean) {
    if (!offer || running.current || !active.current) return;
    running.current = true;
    working(true);
    setNotice("");
    try {
      await task();
      if (!active.current) return;
      if (vip) remember((old) => [...old, offer.offerId]);
      setNotice(
        vip
          ? "Je aanvraag staat in de wachtrij."
          : "De video staat in quarantaine voor controle. Je video is nog niet gepubliceerd.",
      );
      load(page);
    } catch {
      if (active.current)
        setNotice(
          "Je opdracht kon niet worden bevestigd. Controleer het bestand en het aanbod of vernieuw de lijst.",
        );
    } finally {
      running.current = false;
      working(false);
    }
  }
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-7">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Productvideo’s</h1>
        <p>
          Maak een tekstvoorbeeld of voeg een eigen video toe. Alleen je goedgekeurde aanbiedingen
          met bevestigde voorraad zijn beschikbaar.
        </p>
      </header>
      <div role="status" aria-live="polite">
        {notice}
        {phase === "loading" && <p>Aanbod ophalen…</p>}
        {phase === "expired" && (
          <p>Je account is gewijzigd. Open deze pagina opnieuw vanuit je eigen verkopersaccount.</p>
        )}
        {phase === "unavailable" && <p>Aanbiedingen zijn tijdelijk niet beschikbaar.</p>}
        {data && !data.connected && <p>Er is geen actieve winkel gekoppeld aan dit account.</p>}
        {data?.connected && !data.offers.length && (
          <p>Op deze pagina staat geen geschikt aanbod.</p>
        )}
      </div>
      {phase !== "expired" && phase !== "loading" && (
        <div className="flex flex-wrap gap-2">
          {page > 0 && (
            <button type="button" disabled={busy} className={action} onClick={() => load(page - 1)}>
              Vorige
            </button>
          )}
          {data?.more && (
            <button type="button" disabled={busy} className={action} onClick={() => load(page + 1)}>
              Volgende
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            className={action}
            onClick={() => {
              setNotice("");
              load(page);
            }}
          >
            Vernieuwen
          </button>
        </div>
      )}
      {data && data.offers.length > 0 && (
        <label className="block space-y-2">
          <span className="font-bold">Winkel, product en verpakking</span>
          <select
            value={id}
            disabled={busy}
            onChange={(e) => {
              choose(e.target.value);
              setNotice("");
            }}
            data-testid="clip-selection"
            className={field}
          >
            <option value="">Kies een aanbod</option>
            {data.offers.map((o) => (
              <option key={o.offerId} value={o.offerId}>
                {o.commerceSellerId} · {o.title} · {o.variantName} · ×{o.packQuantity} ·{" "}
                {formatEur(o.priceCents)} · {o.skuId}
              </option>
            ))}
          </select>
        </label>
      )}
      {offer && (
        <Editor
          key={offer.offerId}
          offer={offer}
          busy={busy}
          vip={!!data?.vip && !queued.includes(offer.offerId)}
          send={send}
        />
      )}
    </main>
  );
}

function Editor({
  offer,
  busy,
  vip,
  send,
}: {
  offer: ApprovedOfferSnapshot;
  busy: boolean;
  vip: boolean;
  send: (task: () => Promise<unknown>, vip: boolean) => Promise<void>;
}) {
  const [lang, change] = useState<ScriptLanguage>("nl");
  const [file, setFile] = useState<File | null>(null);
  const [rights, setRights] = useState(false);
  const [warning, warn] = useState("");
  const [title, setTitle] = useState(offer.title);
  const [caption, setCaption] = useState("");
  const preview = (() => {
    try {
      return scriptPreview(offer, lang);
    } catch {
      return null;
    }
  })();
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!file || !rights || !title.trim() || !caption.trim()) return;
    void send(
      () =>
        uploadSellerReel({
          actorSellerId: offer.sellerId,
          product: offer,
          title: title.trim(),
          caption: caption.trim(),
          file,
          rightsConsent: rights,
        }),
      false,
    );
  }
  return (
    <>
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-xl font-bold">Drie ideeën voor je video</h2>
        <p>
          Dit voorbeeld maakt geen video en gebruikt geen tegoed. De productnaam, uitvoering en
          gecontroleerde kenmerken blijven in de oorspronkelijke taal.
        </p>
        <label className="block space-y-1">
          Taal van de voorbeeldtekst
          <select
            className={field}
            disabled={busy}
            value={lang}
            data-testid="preview-language"
            onChange={(e) => change(e.target.value as ScriptLanguage)}
          >
            <option value="nl">Nederlands</option>
            <option value="de">Deutsch</option>
            <option value="fr">Français</option>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
        </label>
        {preview ? (
          <ol className="space-y-3" data-testid="clip-preview">
            {preview.map(({ text, key }, index) => (
              <li className="rounded-xl bg-muted p-3" key={key}>
                <strong>{["Kennismaking", "In gebruik", "Vraag voor de aankoop"][index]}</strong>
                <p className="my-2 break-words" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
                  {text}
                </p>
                <button
                  className={action}
                  type="button"
                  disabled={busy}
                  onClick={() => setCaption(text)}
                >
                  Als bijschrift gebruiken
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p>Dit aanbod heeft geen geschikte voorbeeldtekst.</p>
        )}
        {lang === "ar" && preview && vip && (
          <VipGenerateButton
            offer={offer}
            busy={busy}
            onConfirm={(choice) => void send(() => queueVipGeneration(offer, choice), true)}
          />
        )}
      </section>
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-xl font-bold">Eigen video laten controleren</h2>
        <label className="block space-y-1">
          Titel
          <input
            className={field}
            dir="auto"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={busy}
          />
        </label>
        <label className="block space-y-1">
          Bijschrift zonder contactgegevens
          <textarea
            className={field}
            rows={4}
            dir="auto"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            required
            disabled={busy}
          />
        </label>
        <label className="block space-y-2">
          Verticale video · MP4, MOV of WebM · 5–60 seconden · maximaal 100 MiB
          <input
            type="file"
            className={field}
            accept={REEL_UPLOAD_LIMITS.contentTypes.join(",")}
            required
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              setRights(false);
              if (
                f &&
                (!REEL_UPLOAD_LIMITS.contentTypes.some((v) => v === f.type) ||
                  f.size <= 0 ||
                  f.size > REEL_UPLOAD_LIMITS.maxBytes)
              ) {
                setFile(null);
                e.target.value = "";
                warn("Controleer het bestandstype en de grootte.");
                return;
              }
              setFile(f ?? null);
              warn("");
            }}
          />
        </label>
        {warning && <p role="alert">{warning}</p>}
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            required
            disabled={busy || !file}
            checked={rights}
            onChange={(e) => setRights(e.target.checked)}
          />
          Ik heb de rechten op deze video, muziek en afbeeldingen en stem in met weergave en
          promotioneel hergebruik door BORVAT.
        </label>
        <button
          className="rounded-xl bg-brand px-4 py-3 font-bold text-brand-foreground disabled:opacity-50"
          disabled={busy || !file || !rights || !title.trim() || !caption.trim()}
          type="submit"
        >
          {busy ? "Bezig…" : "Naar controle"}
        </button>
      </form>
    </>
  );
}
