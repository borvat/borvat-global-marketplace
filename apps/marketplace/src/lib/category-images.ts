/** Approved BORVAT assets replacing unrecovered historical category photos. */
const categoryImages: Record<string, string> = {
  wonen: "/demo/v6/c1-wonen.jpg",
  tuin: "/demo/v6/c2-tuin.jpg",
  verlichting: "/demo/v6/c3-verlichting.jpg",
  textiel: "/demo/v6/c4-textiel.jpg",
  koken: "/demo/v6/c5-koken.jpg",
  opbergen: "/demo/v6/c6-opbergen.jpg",
};

export function categoryImage(slug: string) {
  return Object.hasOwn(categoryImages, slug) ? categoryImages[slug] : null;
}
