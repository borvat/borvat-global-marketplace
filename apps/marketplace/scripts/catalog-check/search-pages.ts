/** In-memory crawl rehearsal only. No listener, public hostname, writes or submission.
 * The product page unites sellers. Only the exact seller link selects an offer.
 */
import type { DemoSnapshot } from "../../src/lib/commercial/demo-adapter";
import { launchViews, reviewDiscovery } from "../../src/lib/commercial/discovery-review";
import { registry } from "./fixtures";

type View = (typeof launchViews)[number];
type Candidate = ReturnType<typeof reviewDiscovery>["rows"][number];
type Checked = NonNullable<Candidate["preview"]>;
type Listing = {
  id: string;
  sku: string;
  pack: number;
  productId: string;
  preview: Checked;
};
type Page = {
  url: string;
  locale: string;
  view: View;
  group: string;
  skus: Map<string, Listing[]>;
};

const labels = {
  nl: [
    "Verkocht door",
    "Voorraad beschikbaar",
    "Standaardbezorging",
    "Inclusief bezorging",
    "Bekijk aanbod",
    "Aantal per verpakking",
    "Naar",
  ],
  de: [
    "Verkauf durch",
    "Auf Lager",
    "Standardversand",
    "Mit Versand",
    "Angebot ansehen",
    "Stück pro Packung",
    "Lieferung nach",
  ],
  fr: [
    "Vendu par",
    "En stock",
    "Livraison standard",
    "Livraison incluse",
    "Voir l’offre",
    "Quantité par lot",
    "Livraison en",
  ],
} as const;
const html = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const cents = (s: string) => {
  if (!/^\d{1,7}\.\d{2}$/.test(s)) throw Error("INVALID_PRICE");
  return Number(s.replace(".", ""));
};

function response(page: Page, alternates: Page[]) {
  const [seller, available, shipping, total, open, pack, to] = labels[page.view.language];
  const money = new Intl.NumberFormat(page.locale, { style: "currency", currency: "EUR" });
  const data = (name: string, amount: number) =>
    `<data class="${name}" value="${amount}">${html(money.format(amount / 100))}</data>`;
  const groups = Array.from(page.skus.values());
  const first = groups[0][0];
  const parent = first.preview.structuredData.isVariantOf;
  const title = parent?.name ?? first.preview.structuredData.name;
  if (!title) throw Error("NO_PRODUCT_TITLE");
  const catalog = groups.map((list) => {
    const { "@context": context, offers, isVariantOf, ...product } = list[0].preview.structuredData;
    const bySeller = list.map(({ preview }) => preview.structuredData.offers);
    const options = Object.keys(
      isVariantOf ? (list[0].preview.chatgpt.variant_dict ?? {}) : {},
    ).sort();
    return { context, product: { ...product, offers: bySeller }, options };
  });
  const primary = catalog[0];
  if (
    catalog.some(
      (group) =>
        group.product.brand.name !== primary.product.brand.name ||
        JSON.stringify(group.options) !== JSON.stringify(primary.options),
    ) ||
    (!parent && catalog.length !== 1)
  )
    throw Error("INCONSISTENT_PRODUCT");
  const graph = {
    "@context": primary.context,
    ...(parent
      ? {
          "@type": "ProductGroup",
          name: title,
          productGroupID: first.productId,
          variesBy: parent.variesBy,
          brand: primary.product.brand,
          hasVariant: catalog.map((v) => v.product),
        }
      : primary.product),
  };
  const alternate = alternates
    .map((a) => `<link rel="alternate" hreflang="${a.locale}" href="${html(a.url)}">`)
    .join("\n");
  const content = groups
    .map((list, i) => {
      const product = catalog[i].product;
      const rows = list
        .map(({ id, preview }) => {
          const current = preview.structuredData.offers;
          const base = cents(current.price);
          const fee = cents(current.shippingDetails.shippingRate.value);
          return `<li data-offer="${html(id)}"><p>${seller} <strong>${html(current.seller.name)}</strong> · ${available}</p>
<p>${data("price", base)} · ${shipping} ${data("delivery", fee)} · ${total} ${data("total", base + fee)}</p>
<a href="${html(current.url)}">${open} · ${html(current.seller.name)}</a></li>`;
        })
        .join("\n");
      return `<section data-sku="${html(product.sku)}"><h2>${html(product.name)}</h2>
<img alt="${html(product.name)}" src="${html(product.image[0])}">
<p>${html(product.description)}</p><p>${html(product.brand.name)} · ${pack} <span>${list[0].pack}</span></p>
<ul>${rows}</ul></section>`;
    })
    .join("\n");
  const area = new Intl.DisplayNames(page.locale, { type: "region" }).of(page.view.country)!;
  const json = JSON.stringify(graph).replaceAll("<", "\\u003c");
  const text = `<!doctype html><html lang="${page.locale}"><head><meta charset="utf-8">
<title>${html(title)} · BORVAT</title><link rel="canonical" href="${html(page.url)}">
${alternate}
<script type="application/ld+json">${json}</script>
</head><body><main><h1>${html(title)}</h1><p>${to} ${html(area)}</p>${content}</main></body></html>`;
  return { locale: page.locale, url: page.url, text };
}

/** Group variants across the launch views. The .test authority is deliberately
 * fixed. Commercial feeds, real storefronts and optional languages stay separate.
 */
export function rehearsePages(
  source: DemoSnapshot,
  packet: (view: View) => ReadonlyMap<string, unknown> = () => new Map(),
) {
  if (source.mode !== "synthetic-memory-only" || source.connectionError)
    throw Error("LOCAL_FIXTURES_ONLY");
  const documents = new Map<string, Page>();
  const packs = new Map(source.offers.map((o) => [o.id, o.packQuantity]));
  const identities = new Map<string, string>();
  function link(id: string, description: unknown) {
    const value = JSON.stringify(description);
    if (identities.has(id) && identities.get(id) !== value) throw Error("CONFLICTING_EVIDENCE");
    identities.set(id, value);
  }
  for (const view of launchViews) {
    const checked = reviewDiscovery(source, view, packet(view), registry);
    if (checked.submissionEnabled || checked.counts.exported !== 0) throw Error("NOT_A_REHEARSAL");
    const locale = view.language + "-" + view.country;
    for (const row of checked.rows) {
      const preview = row.preview;
      if (!preview) continue;
      const { skuId: sku, productId, offerId: id } = row;
      const { structuredData: item, chatgpt } = preview;
      const pack = packs.get(id);
      if (!pack || !Number.isSafeInteger(pack) || pack < 1) throw Error("INVALID_PACK");
      // A translated label may change, the product assignment and package may not.
      link("sku:" + sku, [
        productId,
        pack,
        item.gtin,
        item.mpn,
        item.brand.name,
        Object.keys(chatgpt.variant_dict ?? {}).sort(),
      ]);
      if (item.gtin) link("code:" + item.gtin.padStart(14, "0"), sku);
      link("seller:" + row.sellerId, chatgpt.store_country);
      link(locale + ":sku:" + sku, [
        item.name,
        item.description,
        item.image,
        chatgpt.variant_dict,
        item.isVariantOf?.name,
      ]);
      const group = productId + (pack === 1 ? "" : ":" + sku);
      const path = new URL(item.offers.url);
      path.searchParams.delete("offer");
      path.searchParams.delete("price");
      // Single-unit colours share one full page. Distinct multi-packs keep the SKU.
      if (pack === 1) path.searchParams.delete("sku");
      const url = path.href;
      if (!documents.has(url)) documents.set(url, { locale, url, view, group, skus: new Map() });
      const page = documents.get(url)!;
      if (page.group !== group || page.locale !== locale) throw Error("URL_COLLISION");
      const existing = page.skus.get(sku) ?? [];
      existing.push({ id, sku, productId, pack, preview });
      page.skus.set(sku, existing);
    }
  }
  const all = Array.from(documents.values());
  const languages = new Map<string, Page[]>();
  for (const page of all) {
    const variants = languages.get(page.group) ?? [];
    if (variants.some((other) => other.locale === page.locale)) throw Error("DUPLICATE_LOCALE");
    variants.push(page);
    languages.set(page.group, variants);
  }
  const pages = all.map((page) => response(page, languages.get(page.group)!));
  const sitemap =
    pages.length === 0
      ? null
      : `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `<url><loc>${html(p.url)}</loc></url>`).join("\n")}
</urlset>`;
  return { reviewOnly: true as const, exported: 0 as const, pages, sitemap };
}
