/** Offline field-level interoperability rehearsal for UCP Catalog (2026-08-25).
 * No HTTP service, profile fetching, tool registration, transaction or export.
 * Input and output of each operation are checked separately from provider access.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { launchViews, reviewDiscovery } from "../../src/lib/commercial/discovery-review";
import { shoppingDesk, shoppingInputs } from "../../src/lib/commercial/shopping-assistant";
import { listProducts } from "../../src/lib/commercial/product-listing";
import { catalogText } from "../../src/lib/commercial/catalog-locale";

export const version = "2026-08-25";
export const fixtureProfile = "https://agent.example.test/profiles/borvat.json";
const meta = z.strictObject({
  "ucp-agent": z.strictObject({ profile: z.literal(fixtureProfile) }),
});
const cents = z.int().min(0).max(100_000_000);
const range = z
  .strictObject({ min: cents.optional(), max: cents.optional() })
  .refine(
    (p) => (p.min !== undefined || p.max !== undefined) && (p.min ?? 0) <= (p.max ?? 100_000_000),
  );
const filters = z
  .strictObject({
    price: range.optional(),
    categories: z.array(z.string().trim().min(1).max(80)).min(1).max(8).optional(),
  })
  .refine((f) => !!f.price || !!f.categories);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const cost = (amount: number) => ({ amount, currency: "EUR" });
const wire = (method: "search" | "lookup") => ({
  version,
  capabilities: { ["dev.ucp.shopping.catalog." + method]: [{ version }] },
});
type Source = Parameters<typeof reviewDiscovery>[0] & Parameters<typeof shoppingDesk>[1];
type Config = {
  reference: Parameters<typeof shoppingDesk>[0];
  source: Source;
  view: (typeof launchViews)[number];
  evidence?: Parameters<typeof reviewDiscovery>[2];
  registry?: Parameters<typeof reviewDiscovery>[3];
  at: number;
};
const invalid = (): never => {
  throw Error("INVALID_CATALOGUE_EXAMPLE");
};
function decode<T>(schema: z.ZodType<T>, input: unknown) {
  const q = z.strictObject({ meta, catalog: schema }).safeParse(input);
  if (!q.success) return invalid();
  return q.data.catalog as T;
}

export function previewCatalog({ reference, source, view, evidence, registry, at }: Config) {
  const checked = reviewDiscovery(source, view, evidence, registry);
  if (
    checked.submissionEnabled ||
    !Number.isSafeInteger(at) ||
    source.mode !== "synthetic-memory-only"
  )
    return invalid();
  const context = z.strictObject({
    address_country: z.literal(view.country),
    language: z.literal(view.language + "-" + view.country),
    currency: z.literal("EUR"),
  });
  const shared = { context, filters: filters.optional() };
  const desk = shoppingDesk(reference, source, at);
  const items = checked.rows.flatMap((row) => {
    if (!row.preview) return [];
    const detail = desk.product({ ...view, offerId: row.offerId }).selected;
    const sourceOffer = source.offers.find((o) => o.id === row.offerId);
    const group = source.products.find((p) => p.id === row.productId);
    if (!detail?.estimatedArrival || !detail.shopCode || !sourceOffer || !group) return [];
    const category = catalogText(group.category, view.language);
    const shipping = {
      method: "standard",
      price: cost(detail.deliveryCents),
      total: cost(detail.deliveredCents),
      estimate: { ...detail.estimatedArrival },
    };
    const data = row.preview.google;
    // The purchasable identifier in BORVAT is an offer. A seller can
    // change on the same commercial SKU, so sku alone cannot be this ID.
    const variant = {
      id: row.offerId,
      sku: row.skuId,
      title: row.title,
      description: { plain: detail.description },
      url: data.link,
      price: cost(detail.packCents),
      availability: { available: true, status: "in_stock" },
      media: [{ type: "image", url: data.image_link, alt_text: row.title }],
      seller: { name: detail.seller },
      ...("gtin" in data && data.gtin ? { barcodes: [{ type: "GTIN", value: data.gtin }] } : {}),
      metadata: {
        borvat: {
          example: true,
          pack_quantity: detail.packQuantity,
          selection: detail.shopCode,
          delivery: shipping,
        },
      },
    };
    return [{ group, sourceOffer, detail, category, variant }];
  });
  type Item = (typeof items)[number];
  const index = new Map(items.map((item) => [item.variant.id, item]));
  const productIds = new Set(items.map((item) => item.group.id));
  if (index.size !== items.length || [...index.keys()].some((k) => productIds.has(k)))
    return invalid();
  function candidates(f?: z.infer<typeof filters>, query = "") {
    const eligible = items.filter((o) => !f?.categories || f.categories.includes(o.category));
    // UCP price filters are per purchasable pack. The stricter delivered
    // budget remains in the BORVAT tools and the delivery metadata.
    return listProducts(
      { products: source.products, offers: eligible.map((o) => o.sourceOffer) },
      {
        ...view,
        query,
        category: "Alles",
        sort: "price",
        inStockOnly: true,
        allowDescriptionFallback: false,
        minCents: f?.price?.min,
        maxCents: f?.price?.max,
      },
    ).map((r) => r.offers.map((o) => index.get(o.id)!));
  }
  function summarize(all: Item[], chosen: Item[] = all) {
    const first = chosen[0];
    const prices = all.map((item) => item.variant.price.amount);
    return {
      id: first.group.id,
      title: first.detail.title,
      description: { plain: first.detail.description },
      categories: [{ value: first.category }],
      price_range: { min: cost(Math.min(...prices)), max: cost(Math.max(...prices)) },
      variants: chosen.map((i) => i.variant),
    };
  }
  const lookup = wire("lookup");
  const controls = {
    reviewOnly: true as const,
    submissionEnabled: false as const,
    allowed: items.length,
    exported: 0 as const,
  };
  const algorithms = {
    search_catalog(input: unknown) {
      const q = decode(
        z
          .strictObject({
            ...shared,
            query: shoppingInputs.search_borvat.shape.query.optional(),
            pagination: z
              .strictObject({
                cursor: z
                  .string()
                  .regex(/^[a-f0-9]{32}$/)
                  .optional(),
                limit: z.int().min(1).max(25).optional(),
              })
              .optional(),
          })
          .refine((c) => !!c.query || !!c.filters),
        input,
      );
      const list = candidates(q.filters, q.query);
      // A cursor never carries a profile or shopper data. Require the exact
      // market, criteria and public result set before continuing a page.
      const hash = createHash("sha256").update(
        JSON.stringify([
          view,
          q.filters,
          q.query,
          list.map((group) => group.map((i) => [i.variant.id, i.detail.shopCode])),
        ]),
      );
      const cursor = (at: number) =>
        hash
          .copy()
          .update("." + at)
          .digest("hex")
          .slice(0, 32);
      const start = q.pagination?.cursor
        ? list.findIndex((_, i) => i > 0 && cursor(i) === q.pagination?.cursor)
        : 0;
      if (start < 0) return invalid();
      const page = list.slice(start, start + (q.pagination?.limit ?? 10));
      const end = start + page.length,
        more = end < list.length;
      return {
        ucp: wire("search"),
        products: page.map((rows) => summarize(rows, [rows[0]])),
        pagination: {
          has_next_page: more,
          total_count: list.length,
          ...(more ? { cursor: cursor(end) } : {}),
        },
      };
    },
    lookup_catalog(input: unknown) {
      const q = decode(z.strictObject({ ...shared, ids: z.array(id).min(1).max(50) }), input);
      const ids = new Set(q.ids);
      const products = candidates(q.filters).flatMap((rows) => {
        const chosen = rows.filter(
          (o, i) => ids.has(o.variant.id) || (i === 0 && ids.has(o.group.id)),
        );
        if (!chosen.length) return [];
        const out = summarize(rows, chosen);
        return [
          {
            ...out,
            variants: chosen.map((o) => ({
              ...o.variant,
              inputs: [
                ...(ids.has(o.variant.id) ? [{ id: o.variant.id, match: "exact" }] : []),
                ...(o === rows[0] && ids.has(o.group.id)
                  ? [{ id: o.group.id, match: "featured" }]
                  : []),
              ],
            })),
          },
        ];
      });
      return { ucp: lookup, products };
    },
    get_product(input: unknown) {
      const q = decode(z.strictObject({ ...shared, id }), input);
      const rows = candidates(q.filters).find(
        (group) => group[0].group.id === q.id || group.some((o) => o.variant.id === q.id),
      );
      if (!rows)
        return {
          ucp: { ...lookup, status: "error" as const },
          messages: [
            {
              type: "error",
              code: "not_found",
              content: "Product not found.",
              severity: "unrecoverable",
            },
          ],
        };
      return {
        ucp: lookup,
        product: summarize(rows, [
          ...rows.filter((o) => o.variant.id === q.id),
          ...rows.filter((o) => o.variant.id !== q.id),
        ]),
      };
    },
  };
  return { controls, ...algorithms };
}
