import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { ApprovedProductSnapshot } from "@/lib/reels/domain";
import { createSellerUploadReel } from "@/lib/reels/repository";

export const Route = createFileRoute("/_authenticated/seller/reels")({
  head: () => ({ meta: [{ title: "BORVAT Reels — Seller" }] }),
  component: SellerReelsPage,
});

type ProductRow = {
  id: string;
  seller_id: string;
  title: string;
  description: string | null;
  price_cents: number;
  stock: number;
  is_active: boolean;
  image_url: string | null;
  highlights: string[] | null;
};

function SellerReelsPage() {
  const [sellerId, setSellerId] = useState("");
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [productId, setProductId] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [rightsConsent, setRightsConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      setSellerId(auth.user.id);
      const { data } = await supabase
        .from("products")
        .select("id,seller_id,title,description,price_cents,stock,is_active,image_url,highlights")
        .eq("seller_id", auth.user.id)
        .order("created_at", { ascending: false });
      setProducts((data ?? []) as ProductRow[]);
      setProductId(data?.[0]?.id ?? "");
    })();
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const row = products.find((product) => product.id === productId);
    if (!row || !sellerId) return;
    const product: ApprovedProductSnapshot = {
      id: row.id,
      sellerId: row.seller_id,
      title: row.title,
      description: row.description,
      priceCents: row.price_cents,
      stock: row.stock,
      isActive: row.is_active,
      imageUrl: row.image_url,
      highlights: row.highlights ?? [],
      approvedClaims: row.highlights ?? [],
    };
    setBusy(true);
    try {
      const reel = await createSellerUploadReel({
        actorSellerId: sellerId,
        product,
        title,
        caption,
        mediaUrl,
        rightsConsent,
      });
      toast.success(reel.status === "published" ? "Reel published" : `Reel rejected: ${reel.moderationReasons.join(", ")}`);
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
          ارفع ريلز عمودياً لمنتجك. الفحص التلقائي يتحقق من الحقوق والمخزون والسعر والتواصل الخارجي قبل النشر.
        </p>
      </header>
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Product</span>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2" required>
            {products.map((product) => (
              <option key={product.id} value={product.id}>{product.title}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2" required />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Caption</span>
          <textarea value={caption} onChange={(e) => setCaption(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2" required />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Vertical video URL</span>
          <input type="url" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2" required />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={rightsConsent} onChange={(e) => setRightsConsent(e.target.checked)} required />
          <span>أؤكد أن لدي حقوق استخدام الفيديو والموسيقى والصور، وأوافق على عرض BORVAT للريلز وإعادة نشره ترويجياً.</span>
        </label>
        <button disabled={busy || products.length === 0} className="rounded-xl bg-brand px-4 py-3 font-bold text-brand-foreground disabled:opacity-50">
          {busy ? "…" : "إنشاء الريلز"}
        </button>
      </form>
    </main>
  );
}
