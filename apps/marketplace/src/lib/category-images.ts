/** Approved BORVAT assets replacing unrecovered historical category photos. */
const categoryImages: Record<string, string> = {
  beauty: "/demo/signature/gifts.webp",
  boeken: "/demo/signature/weekend.webp",
  elektronica: "/demo/signature/assortment.webp",
  games: "/demo/signature/play.webp",
  mode: "/demo/signature/weekend.webp",
  speelgoed: "/demo/signature/play.webp",
  sport: "/demo/signature/sports.webp",
  wonen: "/demo/v6/c1-wonen.jpg",
};

export function categoryImage(slug: string) {
  return categoryImages[slug] ?? "/demo/signature/weekend.webp";
}
