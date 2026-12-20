import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle, ImagePlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useVerifiedBuyer } from "@/hooks/use-verified-buyer";
import { useLocalUrl } from "@/hooks/use-listing-photo";
import { ProductThumbnail } from "./catalogue-photo";
import { preparePhoto, sendPhoto } from "@/lib/catalog/seller-photos";
import {
  listingForm,
  readListingForm,
  mayPublish,
  readListing,
  saveListing,
  type Listing,
} from "@/lib/catalog/seller-listings";
import { assertSellerAccount } from "@/lib/catalog/seller-fields";
import { Button } from "./ui/button";
import { formatEur } from "@/lib/format";

type Category = { id: string; name: string };
async function editorData(seller: string, id?: string) {
  await assertSellerAccount(supabase, seller);
  const [original, eligible, groups] = await Promise.all([
    id ? readListing(supabase, seller, id) : null,
    mayPublish(supabase, seller),
    supabase.from("categories").select("id,name").order("sort_order").order("id"),
  ]);
  if (groups.error || !groups.data) throw Error("unavailable");
  await assertSellerAccount(supabase, seller);
  return { original, eligible, groups: groups.data };
}

export function ProductForm({ productId }: { productId?: string }) {
  const actor = useVerifiedBuyer();
  const seller = actor.id;
  const data = useQuery({
    enabled: !!seller,
    queryKey: ["article-editor", seller, productId],
    queryFn: () => editorData(seller!, productId),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return (
    <section className="container mx-auto max-w-3xl space-y-4 px-4 py-6" lang="nl">
      <Link to="/seller/products" className="text-sm font-bold text-brand underline">
        Mijn producten
      </Link>
      <h1 className="text-2xl font-bold">{productId ? "Product bewerken" : "Nieuw product"}</h1>
      {actor.phase === "loading" || (seller && data.isPending) ? (
        <p role="status">Artikel controleren…</p>
      ) : !seller || data.isError || !data.data ? (
        <p role="alert" data-testid="article-unavailable">
          Dit artikel of je account kon niet worden gecontroleerd.{" "}
          {seller && (
            <Button variant="link" onClick={() => void data.refetch()}>
              Opnieuw proberen
            </Button>
          )}
        </p>
      ) : (
        <Editor key={seller + "/" + (productId ?? "new")} seller={seller} {...data.data} />
      )}
    </section>
  );
}
const field =
  "mt-1 block min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 font-normal";
const errors: Record<string, string> = {
  title: "Geef een titel van 3 tot 200 tekens, zonder links of contactgegevens.",
  description:
    "Gebruik 3 tot 4.000 tekens zonder contactgegevens of links. Je kunt de beschrijving ook leeg laten.",
  category: "Kies een geldige categorie.",
  price: "Geef een prijs tussen € 0,01 en € 999.999,99 op, met maximaal twee decimalen.",
  stock: "Vul een geheel aantal in tussen 0 en 999.999.",
  approval: "Publicatie kon niet worden bevestigd. Ga terug en sla het artikel op als concept.",
  changed:
    "Het artikel is gewijzigd of de opslag is niet bevestigd. Controleer de nieuwste versie in Mijn producten voordat je opnieuw bewerkt.",
  upload_unconfirmed: "De foto is niet bevestigd. Controleer de foto en probeer het opnieuw.",
};
function Editor({
  seller,
  original,
  eligible,
  groups,
}: {
  seller: string;
  original: Listing | null;
  eligible: boolean;
  groups: Category[];
}) {
  const [form, set] = useState(() => ({
    ...listingForm(original),
    live: eligible && listingForm(original).live,
  }));
  const [id] = useState(() => original?.id ?? crypto.randomUUID());
  const navigate = useNavigate();
  const [error, warn] = useState("");
  const [photoError, photoWarn] = useState(false);
  const [busy, working] = useState(false);
  const [photo, attach] = useState<Blob | null>();
  const [uploaded, store] = useState<string>();
  const [review, check] = useState<ReturnType<typeof readListingForm>>();
  const [held, report] = useState(false);
  const lock = useRef(false);
  const section = useRef<HTMLHeadingElement>(null);
  const alive = useRef(true);
  const url = useLocalUrl(photo ?? undefined);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (review) section.current?.focus();
  }, [review]);
  const input =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      warn("");
      set({ ...form, [key]: e.target.value });
    };
  async function pick(file: File) {
    if (lock.current) return;
    lock.current = true;
    working(true);
    photoWarn(false);
    warn("");
    try {
      const normalized = await preparePhoto(file);
      if (alive.current) {
        attach(normalized);
        store(undefined);
      }
    } catch {
      photoWarn(true);
    } finally {
      lock.current = false;
      working(false);
    }
  }
  function next() {
    try {
      if (photoError) throw Error("photo");
      check(readListingForm(form));
      warn("");
    } catch (e) {
      warn(errors[e instanceof Error ? e.message : ""] ?? "Controleer de invoer.");
    }
  }
  async function save() {
    if (!review || lock.current || !alive.current || held) return;
    lock.current = true;
    working(true);
    warn("");
    try {
      let ref = uploaded;
      if (photo && !ref) {
        ref = await sendPhoto(supabase, seller, photo);
        if (!alive.current) return;
        store(ref);
      }
      const saved = await saveListing(
        supabase,
        seller,
        id,
        original,
        review,
        photo === null ? null : ref,
      );
      if (!alive.current) return;
      if (review.is_active && !saved.is_active) {
        report(true);
        return;
      }
      toast.success(saved.is_draft ? "Concept opgeslagen" : "Artikel opgeslagen");
      void navigate({ to: "/seller/products" });
    } catch (e) {
      if (alive.current)
        warn(
          errors[e instanceof Error ? e.message : ""] ??
            "Geen bevestiging ontvangen. Controleer Mijn producten voordat je het opnieuw probeert.",
        );
    } finally {
      lock.current = false;
      working(false);
    }
  }
  if (held)
    return (
      <div data-testid="article-held" role="status" className="space-y-3 rounded-xl bg-muted p-4">
        <h2 className="font-bold">Opgeslagen als concept</h2>
        <p>
          De publicatie is niet bevestigd. Het artikel is verborgen. Controleer de goedkeuring van
          je verkoopaccount.
        </p>
        <Link to="/seller/products" className="font-bold text-brand underline">
          Naar mijn producten
        </Link>
      </div>
    );
  const preview =
    photo && url ? (
      <img
        data-testid="article-preview"
        src={url}
        className="size-28 rounded-xl border border-border object-contain"
        alt="Gekozen productfoto"
      />
    ) : photo === undefined && original?.image_url ? (
      <ProductThumbnail src={original.image_url} seller={seller} small />
    ) : null;
  const category = groups.find((g) => g.id === form.category)?.name;
  return (
    <form
      className="space-y-5 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !review) next();
      }}
    >
      {review ? (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-4 [overflow-wrap:anywhere]">
          <h2
            className="text-xl font-bold"
            data-testid="article-review"
            ref={section}
            tabIndex={-1}
          >
            Controleer je artikel
          </h2>
          <div className="flex flex-wrap items-center gap-4">
            {preview}
            <strong className="min-w-0 flex-1 text-lg">{review.title}</strong>
          </div>
          {review.description && <p className="whitespace-pre-line">{review.description}</p>}
          <dl className="divide-y divide-border">
            {[
              [
                "Prijs incl. btw",
                original ? formatEur(original.price_cents) : "",
                formatEur(review.price_cents),
              ],
              ["Voorraad", original ? String(original.stock) : "", String(review.stock)],
              [
                "Categorie",
                original ? groups.find((g) => g.id === original.category_id)?.name : "",
                category ?? "Geen categorie",
              ],
              [
                "Zichtbaarheid",
                original ? (original.is_active && !original.is_draft ? "Actief" : "Verborgen") : "",
                review.is_active ? "Publicatie aanvragen" : "Concept",
              ],
            ].map(([label, old, val]) => (
              <div key={label} className="flex flex-wrap justify-between gap-2 py-3">
                <dt>{label}</dt>
                <dd className="font-semibold">
                  {old && old !== val && (
                    <span className="mr-2 font-normal text-muted-foreground">{old} →</span>
                  )}
                  {val}
                </dd>
              </div>
            ))}
          </dl>
          {original && original.title !== review.title && <p>Vorige titel · {original.title}</p>}
          {photo === null && <p>De huidige foto wordt losgekoppeld.</p>}
          <p className="rounded-lg bg-muted p-3">
            {review.is_active
              ? "Een goedgekeurd artikel kan direct zichtbaar worden. De server controleert of je mag publiceren."
              : "Als concept is dit artikel niet zichtbaar voor kopers."}
          </p>
        </section>
      ) : (
        <>
          <p>
            Beheer één artikel van dit account. Aanbiedingen, verpakkingen en magazijnvoorraad
            worden apart beheerd.
          </p>
          <fieldset
            disabled={busy}
            className="grid min-w-0 gap-4 rounded-2xl border border-border bg-card p-4 font-semibold sm:grid-cols-2"
          >
            <label className="min-w-0 sm:col-span-2">
              Titel
              <input
                required
                data-testid="field-title"
                autoComplete="off"
                maxLength={200}
                value={form.title}
                onChange={input("title")}
                className={field}
              />
            </label>
            <label className="min-w-0 sm:col-span-2">
              Beschrijving (optioneel)
              <textarea
                data-testid="field-description"
                value={form.description}
                rows={4}
                maxLength={4000}
                onChange={input("description")}
                className={field}
              />
            </label>
            <label className="min-w-0">
              Prijs in euro, incl. btw
              <input
                data-testid="field-price"
                required
                inputMode="decimal"
                maxLength={9}
                placeholder="0,00"
                value={form.price}
                onChange={input("price")}
                className={field}
              />
            </label>
            <label className="min-w-0">
              Voorraad
              <input
                data-testid="field-stock"
                required
                inputMode="numeric"
                maxLength={6}
                value={form.stock}
                onChange={input("stock")}
                className={field}
              />
            </label>
            <label className="min-w-0 sm:col-span-2">
              Categorie (optioneel)
              <select
                data-testid="field-category"
                value={form.category}
                onChange={input("category")}
                className={field}
              >
                <option value="">Geen categorie</option>
                {form.category && !category && (
                  <option value={form.category}>Huidige categorie</option>
                )}
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <section className="space-y-3 rounded-2xl border border-border p-4">
            <h2 className="flex items-center gap-2 text-base font-bold">
              <ImagePlus aria-hidden size={19} />
              Productfoto
            </h2>
            <p>
              JPG, PNG of WebP tot 8 MB en 25 megapixel. Bekijk eerst de kopie zonder
              bestandsgegevens. Bij bevestiging gaat deze naar de productopslag. Gebruik ook voor
              concepten alleen foto’s die openbaar mogen zijn.
            </p>
            {preview}
            <label className="block font-semibold">
              Foto kiezen
              <input
                data-testid="field-photo"
                disabled={busy}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void pick(f);
                }}
                className="mt-2 block w-full min-w-0 rounded-lg border border-input p-2 text-sm file:mr-2 file:cursor-pointer file:rounded-md file:bg-muted file:p-2"
              />
            </label>
            {photoError && (
              <p data-testid="photo-error" role="alert">
                Kies een geldige JPG, PNG of WebP binnen de limieten.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {(photoError || photo !== undefined) && (
                <Button
                  type="button"
                  disabled={busy}
                  variant="outline"
                  onClick={() => {
                    attach(undefined);
                    store(undefined);
                    photoWarn(false);
                  }}
                >
                  Keuze wissen
                </Button>
              )}
              {original?.image_url && photo === undefined && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => attach(null)}
                >
                  Foto loskoppelen
                </Button>
              )}
            </div>
          </section>
          {eligible ? (
            <label className="flex gap-3 rounded-xl border border-border p-4">
              <input
                type="checkbox"
                className="size-5 shrink-0"
                data-testid="field-live"
                checked={form.live}
                disabled={busy}
                onChange={(e) => set({ ...form, live: e.target.checked })}
              />
              <span>
                <b>Publicatie aanvragen</b>
                <br />
                Laat dit uit voor een verborgen concept.
              </span>
            </label>
          ) : (
            <p className="rounded-xl bg-muted p-4">
              Alleen opslaan als concept. Publicatie is beschikbaar na bevestigde goedkeuring van de
              verkoper.
            </p>
          )}
        </>
      )}
      {error && (
        <p
          data-testid="article-error"
          role="alert"
          className="rounded-xl border border-amber-400 bg-amber-50 p-3 font-semibold text-amber-950"
        >
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        {review ? (
          <>
            <Button
              type="button"
              disabled={busy}
              data-testid="article-back"
              variant="outline"
              onClick={() => {
                warn("");
                check(undefined);
              }}
            >
              Terug
            </Button>
            <Button type="button" disabled={busy} data-testid="article-save" onClick={save}>
              <CheckCircle aria-hidden size={16} />
              {busy ? "Opslaan…" : review.is_active ? "Bevestigen" : "Concept opslaan"}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void navigate({ to: "/seller/products" })}
            >
              Annuleren
            </Button>
            <Button type="submit" disabled={busy || photoError} data-testid="article-next">
              {busy ? "Foto controleren…" : "Controleren"}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
