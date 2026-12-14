/** Synthetic restricted-circulation test labels only. No supplier or GS1
 * record is fetched or asserted. The extra physical units belong solely to
 * their receiving company and initially have no sales listing. */
const options = [
  ["sku-prd_006", "prd_006", "TEST-PRD-006", "XL (45 cm)", 1, "2098406000012"],
  [
    "sku-prd_006-medium",
    "prd_006",
    "TEST-PRD-006",
    "Medium (30 cm)",
    1,
    "2098406000029",
  ],
  [
    "sku-prd_001",
    "prd_001",
    "TEST-PRD-001",
    "Voorbeeldvariant",
    1,
    "2098406000036",
  ],
  [
    "sku-pack-2-prd_001",
    "prd_001",
    "TEST-PRD-001",
    "Voorbeeldvariant",
    2,
    "2098406000043",
  ],
];
export function stockCards(merchant = false) {
  const labels = merchant
    ? [
        ...options,
        [
          "sku-prd_025",
          "prd_025",
          "TEST-PRD-025",
          "Voorbeeldvariant",
          1,
          "2098406000050",
        ],
        [
          "sku-prd_015",
          "prd_015",
          "TEST-PRD-015",
          "Voorbeeldvariant",
          1,
          "2098406000067",
        ],
      ]
    : options;
  const items = labels.map(([sku, product, model, variant, pack, gtin], i) => ({
    sku,
    product,
    model,
    variant,
    pack,
    gtin,
    source: "TEST-CARD-0" + (i + 1),
    countries: ["NL", "BE", "DE", "FR"],
  }));
  const receipts = [
    {
      id: "LAB-PLANT",
      reference: "TEST-IN-01",
      seller: "demo-a",
      company: "company-demo-a",
      sku: items[1].sku,
    },
    {
      id: "LAB-PAIR",
      reference: "TEST-IN-02",
      seller: "demo-b",
      company: "company-demo-b",
      sku: items[3].sku,
    },
  ];
  const stock = receipts.map(({ company, sku }, i) => ({
    company,
    sku,
    pack: items.find((item) => item.sku === sku).pack,
    units: i === 0 ? 5 : 6,
  }));
  return { items, receipts, stock };
}
