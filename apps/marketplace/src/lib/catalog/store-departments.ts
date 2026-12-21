import { labels, type StoreMarket } from "./store-market";
// Dutch, German, French, English and optional Arabic.
export const departments = labels({
  boeken: ["Boeken", "Bücher", "Livres", "Books", "كتب"],
  elektronica: ["Elektronica", "Elektronik", "Électronique", "Electronics", "إلكترونيات"],
  speelgoed: ["Speelgoed", "Spielzeug", "Jouets", "Toys", "ألعاب أطفال"],
  wonen: ["Wonen", "Wohnen", "Maison", "Home", "المنزل"],
  tuin: ["Tuin", "Garten", "Jardin", "Garden", "الحديقة"],
  verlichting: ["Verlichting", "Beleuchtung", "Éclairage", "Lighting", "الإنارة"],
  textiel: ["Textiel", "Textilien", "Textile", "Textiles", "منسوجات"],
  koken: ["Koken", "Kochen", "Cuisine", "Cooking", "الطبخ"],
  opbergen: ["Opbergen", "Aufbewahrung", "Rangement", "Storage", "التخزين"],
  mode: ["Mode", "Mode", "Mode", "Fashion", "أزياء"],
  sport: ["Sport", "Sport", "Sport", "Sport", "رياضة"],
  beauty: ["Beauty", "Beauty", "Beauté", "Beauty", "الجمال"],
  games: ["Games", "Spiele", "Jeux", "Games", "ألعاب"],
  wonenKoken: [
    "Wonen & Koken",
    "Wohnen und Kochen",
    "Maison et cuisine",
    "Home and cooking",
    "المنزل والمطبخ",
  ],
  sportVrij: [
    "Sport & Vrije tijd",
    "Sport und Freizeit",
    "Sport et loisirs",
    "Sport and leisure",
    "الرياضة والترفيه",
  ],
  beautyZorg: [
    "Beauty & Verzorging",
    "Beauty und Pflege",
    "Beauté et soins",
    "Beauty and care",
    "الجمال والعناية",
  ],
  gamesFilms: [
    "Games & Films",
    "Spiele und Filme",
    "Jeux et films",
    "Games and films",
    "الألعاب والأفلام",
  ],
});

// Category names are translated only for an exact, reviewed slug and label.
// A merchant's item, brand or differently named department stays as supplied.
const alternate: Record<string, keyof typeof departments.nl> = {
  wonen: "wonenKoken",
  sport: "sportVrij",
  beauty: "beautyZorg",
  games: "gamesFilms",
};
export function department(market: StoreMarket, category: { slug: string; name: string }) {
  const { slug, name } = category;
  const standard = slug as keyof typeof departments.nl;
  const second = Object.hasOwn(alternate, slug) ? alternate[slug] : undefined;
  const names = departments[market.language];
  if (second && name === departments.nl[second]) return names[second];
  return Object.hasOwn(names, slug) && name === departments.nl[standard] ? names[standard] : name;
}
