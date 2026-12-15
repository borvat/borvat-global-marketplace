// Four fixed catalogue values independent of account and daily statement code.
export function testSalesCatalog() {
  const offers = [
    ["15", "demo-a", 6995, "prd_015"],
    ["6-medium", "demo-b", 2995, "prd_006"],
    ["21", "demo-a", 2295, "prd_021"],
    ["24", "demo-b", 2495, "prd_024"],
  ];
  return {
    version: "borvat.catalog.v1",
    mode: "synthetic-memory-only",
    products: offers.map(([, , , id]) => ({
      id,
      title: "Demo " + id,
      category: "Tuin",
      media: [],
    })),
    skus: offers.map(([id, , , productId]) => ({
      id: "sku-" + id,
      productId,
      variant: "Test",
      packQuantity: 1,
      references: [],
    })),
    stores: ["demo-a", "demo-b"].map((id) => ({
      id,
      companyId: "company-" + id,
      name: "Winkel " + id,
    })),
    offers: offers.map(([id, storeId, priceCents]) => ({
      id: "demo-offer-" + id,
      storeId,
      skuId: "sku-" + id,
      priceCents,
      availabilityExample: 10,
      state: "published",
      countries: ["NL", "BE", "FR", "DE"],
    })),
  };
}
