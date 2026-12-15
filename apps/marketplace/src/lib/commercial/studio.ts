import type { DemoOffer, DemoSnapshot, DemoProduct } from "./demo-adapter";
import type { BuyerCountry } from "./buyer-discovery";
import { soldIn } from "./product-listing";
import { listItem, type ListItem } from "./shopping-lists";

export type Scene = "weekend" | "kitchen" | "sports" | "play";
type Point = { productId: string; skuId: string; variant: string; x: number; y: number };
type Story = { id: Scene; city: string; title: string; description: string; points: Point[] };
function point(
  productId: string,
  x: number,
  y: number,
  suffix = "",
  variant = "Voorbeeldvariant",
): Point {
  return { productId, skuId: "sku-" + productId + suffix, variant, x, y };
}
// Coordinates follow the original, uncropped photograph, also in right-to-left languages.
// No catalogue names, offer IDs, prices, lead times or inventory come from the artwork.
const stories: Story[] = [
  {
    id: "weekend",
    city: "Delft",
    title: "Een weekend in Delft",
    description: "Een koffer, camera, rugzak en koptelefoon aan de gracht.",
    points: [
      point("prd_027", 18, 55),
      point("prd_018", 41, 50),
      point("prd_026", 64, 33),
      point("prd_015", 88, 41),
    ],
  },
  {
    id: "kitchen",
    city: "Brussel",
    title: "Koffie in Brussel",
    description: "Een waterkoker, espressomachine, speaker en plantenpot bij het keukenraam.",
    points: [
      point("prd_030", 16, 52),
      point("prd_028", 52, 31),
      point("prd_017", 71, 69),
      point("prd_006", 83, 43, "-medium", "Medium (30 cm)"),
    ],
  },
  {
    id: "sports",
    city: "Berlijn",
    title: "Hardlopen in Berlijn",
    description: "Een yogamat, telefoon, drinkfles en hardloopschoenen op de atletiekbaan.",
    points: [
      point("prd_024", 29, 47),
      point("prd_016", 45, 71),
      point("prd_025", 59, 31),
      point("prd_023", 81, 68),
    ],
  },
  {
    id: "play",
    city: "Parijs",
    title: "Speeltijd in Parijs",
    description: "Een gele kiepwagen en een houten regenboog voor een zandbeige bank.",
    points: [
      point("prd_022", 26, 66),
      point("prd_021", 79, 68),
      point("prd_002", 53, 34, "-zandbeige", "Zandbeige"),
    ],
  },
];
export const localStory: Record<BuyerCountry, Scene> = {
  NL: "weekend",
  BE: "kitchen",
  DE: "sports",
  FR: "play",
};
export type StudioArticle = Point & { product: DemoProduct; offers: DemoOffer[] };
export type StudioStory = Omit<Story, "points"> & { articles: StudioArticle[] };

function fits(offer: DemoOffer, p: Point, country: BuyerCountry) {
  return (
    offer.productId === p.productId &&
    offer.skuId === p.skuId &&
    offer.variant === p.variant &&
    offer.packQuantity === 1 &&
    soldIn(offer, country) &&
    offer.availabilityExample > 0
  );
}

/** A withdrawn, substituted or out-of-market SKU retires the entire illustration.
 * Only the rehearsal catalogue may opt into these synthetic campaigns. The
 * last async projection may lag a withdrawal, so check the latest snapshot too. */
export function studioStories(
  snapshot: DemoSnapshot,
  country: BuyerCountry,
  catalog: Pick<DemoSnapshot, "offers" | "products"> = snapshot,
) {
  if (
    snapshot.operator ||
    snapshot.connectionError ||
    (snapshot.mode === "connected-test" && !snapshot.collections)
  )
    return [];
  const publications = new Map(catalog.offers.map((o) => [o.id, o]));
  const result: StudioStory[] = [];
  for (const { points, ...story } of stories) {
    const articles: StudioArticle[] = [];
    for (const p of points) {
      const product = catalog.products.find((item) => item.id === p.productId);
      if (
        !product ||
        !snapshot.products.some((item) => item.id === p.productId && item.title === product.title)
      )
        break;
      const offers = snapshot.offers
        .filter((o) => {
          if (!fits(o, p, country)) return false;
          const projected = publications.get(o.id);
          return projected && fits(projected, p, country) && projected.sellerId === o.sellerId;
        })
        .sort((a, b) => a.priceCents - b.priceCents || a.id.localeCompare(b.id));
      if (!offers.length) break;
      articles.push({ ...p, product, offers });
    }
    if (articles.length === points.length) result.push({ ...story, articles });
  }
  // Preserve a stable order in the city picker while leading with the local story.
  return result.sort(
    (a, b) => Number(b.id === localStory[country]) - Number(a.id === localStory[country]),
  );
}

export type StudioDraft = Record<string, { offerId: string; sellerId: string; picked: boolean }>;
export function pickOffer(offer: DemoOffer, picked: boolean) {
  return { offerId: offer.id, sellerId: offer.sellerId, picked };
}
/** Never silently switch sellers on a returning buyer. Explicitly flag old choices. */
export function studioSelection(story: StudioStory, draft: StudioDraft) {
  const entries: ListItem[] = [];
  const rows = story.articles.map((article) => {
    const saved = draft[article.skuId];
    const found =
      saved && article.offers.find((o) => o.id === saved.offerId && o.sellerId === saved.sellerId);
    if (found && saved.picked) entries.push(listItem(found, 1));
    return {
      article,
      offer: found ?? article.offers[0],
      picked: !!(found && saved.picked),
      stale: !!(saved?.picked && !found),
    };
  });
  return { rows, entries, stale: rows.some((row) => row.stale) };
}
