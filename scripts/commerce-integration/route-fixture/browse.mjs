// Public, synthetic listing data. The local promotional photos are exercise
// material for the route and are never assigned to real catalogue entries.
export function browseSample(s) {
  s.browse = true;
  s.tables.categories = [
    ["wonen", "Wonen"],
    ["tuin", "Tuin"],
    ["verlichting", "Verlichting"],
    ["textiel", "Textiel"],
    ["koken", "Koken"],
    ["opbergen", "Opbergen"],
  ].map(([slug, name], i) => ({
    id: "category-" + i,
    slug,
    name,
    sort_order: i,
  }));
  const data = [
    ["tafel", "Eettafel van eikenhout", 0],
    ["bank", "Bank met chaise longue", 0],
    ["tuinset", "Tuinset met zes stoelen", 1],
    ["pot", "Terracotta pot", 1],
    ["vloerlamp", "Vloerlamp in mat zwart", 2],
    ["tafellamp", "Tafellamp met linnen kap", 2],
    ["vloerkleed", "Geweven vloerkleed", 3],
    ["plaid", "Wollen plaid", 3],
    ["servies", "Keramisch servies", 4],
    ["braadpan", "Gietijzeren braadpan", 4],
    ["kast", "Eikenhouten wandkast", 5],
    ["mand", "Gevlochten mand", 5],
  ];
  s.tables.products = Array.from({ length: 59 }, (_, i) => {
    const [slug, title, category] = data[i % 12];
    const version = `2026-10-${String(27 - Math.floor(i / 3)).padStart(2, "0")}T09:00:00Z`;
    return {
      id: "sample-" + String(i).padStart(2, "0"),
      image_url: `/demo/v6/p${String((i % 12) + 1).padStart(2, "0")}-${slug}.jpg`,
      title:
        i === 52
          ? "Linnen 100%_test"
          : i === 53
            ? "Linnen 100CCtest"
            : title + (i < 12 ? "" : " " + (i + 1)),
      price_cents: 1295 + (i % 6) * 425,
      brand: i % 2 ? "Noord" : "Linde",
      specs: {
        Materiaal: i % 2 ? "Metaal" : "Hout",
        Serie: "Thuis",
        Contact: "sample@example.invalid",
        nested: { x: 1 },
      },
      category_id: "category-" + category,
      seller_id: i % 2 ? "seller-a" : "seller-b",
      stock: i === 2 ? 0 : 4,
      is_active: i !== 57,
      is_draft: i === 58,
      created_at: version,
      updated_at: version,
    };
  });
  s.tables.wishlist_items = [];
}
