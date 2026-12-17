import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { ApprovedOfferSnapshot } from "@/lib/reels/domain";
import { useIsolatedCommerceAdapter } from "@/components/commercial/use-isolated-commerce";
import { createSellerUploadReel, listOwnCommerceSellerIds } from "@/lib/reels/repository";

export const Route = createFileRoute("/_authenticated/seller/reels")({
  head: () => ({ meta: [{ title: "BORVAT Reels — Seller" }] }),
  component: SellerReelsPage,
});

function SellerReelsPage() {
  const adapter = useIsolatedCommerceAdapter();
  const snapshot = useSyncExternalStore(
    adapter.subscribe,
    adapter.getSnapshot,
    adapter.getServerSnapshot,
  );
  const [commerceSellerIds, setCommerceSellerIds] = useState<string[]>([]);
  const offers = snapshot.offers.filter(
    (offer) => offer.state === "published" && commerceSellerIds.includes(offer.sellerId),
  );
  const [sellerId, setSellerId] = useState("");
  const [offerId, setOfferId] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [rightsConsent, setRightsConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setSellerId(data.user?.id ?? ""));
    void listOwnCommerceSellerIds()
      .then(setCommerceSellerIds)
      .catch(() => setCommerceSellerIds([]));
  }, []);
  useEffect(() => {
    if (!offerId && offers[0]) setOfferId(offers[0].id);
  }, [offerId, offers]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const offer = offers.find((item) => item.id === offerId);
    const productRow = snapshot.products.find((item) => item.id === offer?.productId);
    if (!offer || !productRow || !sellerId) return;
    const product: ApprovedOfferSnapshot = {
      id: offer.productId,
      sellerId,
      commerceSellerId: offer.sellerId,
      offerId: offer.id,
      skuId: offer.skuId,
      variantName: offer.variant,
      packQuantity: offer.packQuantity,
      offerState: offer.state,
      title: productRow.title,
      priceCents: offer.priceCents,
      stock: offer.availabilityExample,
      isActive: offer.state === "published",
      highlights: [offer.variant],
      approvedClaims: [offer.variant],
    };
    setBusy(true);
    try {
      await createSellerUploadReel({
        actorSellerId: sellerId,
        product,
        title,
        caption,
        mediaUrl,
        rightsConsent,
      });
      toast.success("Reel ingediend voor controle (pending review)");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Reel creation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-3 py-6">
      <header>
        <h1 className="text-2xl font-bold">BORVAT Reels</h1>
        <p className="text-muted-foreground">
          ارفع ريلز عمودياً لعرض محدد. يدخل الريلز مراجعة خادمية قبل أي نشر.
        </p>
      </header>
      {commerceSellerIds.length === 0 && (
        <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
          حسابك غير مربوط بعد بهوية بائع تجارية معتمدة من الخادم، لذلك لا تظهر عروض قابلة للربط
          بالريلز.
        </p>
      )}
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Offer / variant</span>
          <select
            value={offerId}
            onChange={(e) => setOfferId(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
            required
          >
            {offers.map((offer) => (
              <option key={offer.id} value={offer.id}>
                {snapshot.products.find((p) => p.id === offer.productId)?.title ?? offer.productId}{" "}
                — {offer.variant} · €{(offer.priceCents / 100).toFixed(2)}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
            required
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Caption</span>
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
            required
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Vertical video URL</span>
          <input
            type="url"
            value={mediaUrl}
            onChange={(e) => setMediaUrl(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
            required
          />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={rightsConsent}
            onChange={(e) => setRightsConsent(e.target.checked)}
            required
          />
          <span>
            أؤكد أن لدي حقوق استخدام الفيديو والموسيقى والصور، وأوافق على عرض BORVAT للريلز وإعادة
            نشره ترويجياً.
          </span>
        </label>
        <button
          disabled={busy || offers.length === 0}
          className="rounded-xl bg-brand px-4 py-3 font-bold text-brand-foreground disabled:opacity-50"
        >
          {busy ? "…" : "إنشاء الريلز"}
        </button>
      </form>
    </main>
  );
}
