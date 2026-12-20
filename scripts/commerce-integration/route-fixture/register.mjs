// Deliberately synthetic rows shared by the SDK and full routed rehearsal.
// Production bundles never import this module.
export const keyFor = (n) =>
  "32000000-0000-4000-8000-" + String(n).padStart(12, "0");
export const person = keyFor(1),
  alt = keyFor(2),
  org = keyFor(4),
  other = keyFor(5),
  shop = keyFor(6),
  second = keyFor(7),
  foreign = keyFor(8),
  direct = keyFor(9);
export const sampleTime = "2026-12-01T10:34:43.123456+00:00";
export const storeSample = (length = 4) => {
  const id = keyFor;
  const stores = [
    ["Linde West", org, "NL", "nl-NL", true],
    ["Linde Oost", org, "BE", "nl-BE", false],
    ["Noord France", other, "FR", "fr-FR", true],
  ].map(
    (
      [display_name, company_id, country_code, default_locale, is_primary],
      i,
    ) => ({
      id: id(6 + i),
      company_id,
      display_name,
      slug: display_name.replace(" ", "-").toLowerCase(),
      country_code,
      default_locale,
      default_currency: "EUR",
      is_primary,
      status: "active",
      created_at: sampleTime,
      updated_at: sampleTime,
      support_email: "private@example.invalid",
    }),
  );
  const seller_list_workspaces = stores.map((row) => ({
    company_id: row.company_id,
    company_name: row.company_id === org ? "Linde Groep" : "Noord SA",
    store_id: row.id,
    store_name: row.display_name,
    store_slug: row.slug,
    store_status: row.status,
  }));
  const count = Math.max(2, length);
  const catalog_skus = Array.from({ length: count }, (_, i) => ({
    id: id(100000 + i),
    company_id: org,
    code: "SKU-" + String(i).padStart(5, "0"),
    status: "active",
    tracking_mode: "none",
    product_id: id(200000 + i),
    updated_at: sampleTime,
  }));
  const catalog_products = catalog_skus.map((sku, i) => ({
    id: sku.product_id,
    company_id: org,
    title:
      i === 0 ? "Bureaulamp" : i === 1 ? "Pennenbakje" : "Linnen deken " + i,
    brand: "Voorbeeld",
    status: i === 2 ? "draft" : "active",
    updated_at: sampleTime,
  }));
  const sku = catalog_skus[0].id,
    code = "036000291452";
  const channel_ean_map = [
    { id: id(14), company_id: org, sku_id: sku, ean: code },
    {
      id: id(15),
      company_id: org,
      sku_id: catalog_skus[1].id,
      ean: "4006381333931",
    },
  ];
  const warehouses = [
    { id: id(20), company_id: org, code: "WH-A", name: "Magazijn A" },
    { id: id(21), company_id: org, code: "WH-B", name: "Magazijn B" },
  ];
  const locations = [
    { id: id(30), warehouse_id: id(20), code: "Pad A03" },
    { id: id(31), warehouse_id: id(21), code: "Pad Z01" },
  ];
  const balance = (i, stock, at, disposition = "sellable", sku_id = sku) => ({
    id: id(300000 + i),
    company_id: org,
    sku_id,
    quantity: stock,
    disposition,
    version: 1,
    warehouse_id: warehouses[at].id,
    location_id: locations[at].id,
    warehouses: warehouses[at],
    warehouse_locations: locations[at],
    updated_at: sampleTime,
  });
  const inventory_balances = [
    balance(1, 8, 0),
    balance(2, 7, 1),
    balance(3, 3, 1, "quarantine"),
    balance(4, 0, 0, "sellable", catalog_skus[1].id),
  ];
  const reservation = (i, required, consumed, released, status = "active") => ({
    id: id(400000 + i),
    sku_id: sku,
    required_base_quantity: required,
    consumed_quantity: consumed,
    released_quantity: released,
    updated_at: sampleTime,
    inventory_reservation_headers: {
      company_id: org,
      status,
      source_id: "hidden",
    },
  });
  const inventory_reservation_lines = [
    reservation(1, 10, 3, 1),
    reservation(2, 4, 0, 2),
    reservation(3, 12, 0, 0, "cancelled"),
  ];
  const channel_accounts = stores.map((store, i) => ({
    id: id(9 + i),
    merchant_store_id: store.id,
    company_id: store.company_id,
    display_name: store.display_name + " Direct",
    provider: "borvat_direct",
    control_state: "paused",
    status: "draft",
    external_account_id: null,
    updated_at: sampleTime,
    created_at: sampleTime,
  }));
  const entry = (i, skuIndex, account = direct) => ({
    id: id(500000 + i),
    company_id: org,
    channel_account_id: account,
    sku_id: catalog_skus[skuIndex].id,
    offer_id: null,
    units_per_offer: 1,
    external_listing_id: "borvat_direct:sku:" + catalog_skus[skuIndex].id,
    channel_cap: null,
    status: "draft",
    control_state: "read_only_import",
    published_quantity: 0,
    published_version: 0,
    last_published_at: null,
    created_at: sampleTime,
    updated_at: sampleTime,
  });
  const channel_listings = catalog_skus.map((_, i) => entry(i, i));
  channel_listings.push({
    ...entry(90000, 0, id(10)),
    published_quantity: 700,
    published_version: 7,
  });
  const borvat_direct_listing_publications = [
    {
      channel_listing_id: id(500000),
      publication_status: "not_ready",
      status_changed_at: sampleTime,
      version: 2,
    },
    {
      channel_listing_id: id(590000),
      publication_status: "published",
      status_changed_at: sampleTime,
      version: 11,
    },
  ];
  return {
    user: person,
    permissions: new Set([
      "catalog.read",
      "inventory.read",
      "channels.read",
      "listings.read",
    ]),
    cap: 100,
    log: [],
    read: 0,
    tables: {
      seller_list_workspaces,
      merchant_stores: stores,
      catalog_skus,
      catalog_products,
      channel_ean_map,
      inventory_balances,
      inventory_reservation_lines,
      channel_accounts,
      channel_listings,
      borvat_direct_listing_publications,
      catalog_offers: [],
    },
  };
};

export function records(s, path, p) {
  let rows = s.tables[path];
  if (!Array.isArray(rows)) throw Error("table " + path);
  for (const [k, v] of p) {
    if (["select", "limit", "offset", "order"].includes(k)) continue;
    const field = (r) => k.split(".").reduce((r, n) => r?.[n], r);
    if (v.startsWith("eq."))
      rows = rows.filter((r) => String(field(r)) === v.slice(3));
    else if (v.startsWith("in.("))
      rows = rows.filter((r) => v.slice(4, -1).split(",").includes(field(r)));
    else throw Error("unsafe or unexpected comparison");
  }
  const order =
    p
      .get("order")
      ?.split(",")
      .map((k) => k.split(".")) ?? [];
  const total = rows.length;
  const at = Number(p.get("offset") ?? 0);
  const max = Math.min(Number(p.get("limit") ?? s.cap), s.cap);
  const data = rows
    .slice()
    .sort((a, b) => {
      for (const [key, dir] of order)
        if (a[key] !== b[key])
          return (a[key] > b[key] ? 1 : -1) * (dir === "desc" ? -1 : 1);
      return 0;
    })
    .slice(at, at + max);
  return { data: structuredClone(data), count: total, start: at };
}

export function readFunction(s, name, args) {
  if (
    name === "is_company_member" ||
    name === "company_member_has_permission"
  ) {
    const member =
      s.user === person &&
      args._user_id === s.user &&
      [org, other].includes(args._company_id) &&
      !s.revoked;
    return name === "is_company_member"
      ? member
      : member && s.permissions.has(args._permission);
  }
  throw Error("not a synthetic read");
}
