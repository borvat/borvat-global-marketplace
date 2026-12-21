import { z } from "zod";
import { validCopy } from "../catalog/seller-fields";
import { cataloguePhoto } from "../catalog/product-photos";
import type { SellerSession, ToolAnswer } from "./seller-access";

const fields = "id,seller_id,title,price_cents,stock,is_active,is_draft,updated_at";
const details =
  "id,seller_id,title,price_cents,stock,is_active,is_draft,updated_at,image_url,description";
const item = z.object({
  id: z.uuid(),
  seller_id: z.uuid(),
  title: z.string(),
  stock: z.int().nonnegative().max(2147483647),
  price_cents: z.int().nonnegative().max(2147483647),
  is_active: z.boolean(),
  is_draft: z.boolean(),
  updated_at: z.iso.datetime({ offset: true }),
});
const detailed = item.extend({
  description: z.string().nullable(),
  image_url: z.string().nullable(),
});
type Input = z.infer<typeof item>;
type Row = z.infer<typeof detailed>;
function issues(row: Row) {
  const values: string[] = [];
  if (!validCopy(row.title, "title")) values.push("review_title");
  else if (row.title.trim().length < 15) values.push("short_title");
  if (!cataloguePhoto(row.image_url, process.env.SUPABASE_URL)) values.push("missing_image");
  if (!validCopy(row.description, "description") || row.description.trim().length < 40)
    values.push("weak_description");
  // Review hints only, never automatic repricing or delisting.
  if (row.price_cents < 50) values.push("price_too_low");
  if (row.price_cents > 500000) values.push("price_too_high");
  return values;
}
function card(row: Input) {
  return { id: row.id, title: validCopy(row.title, "title") ? row.title : null };
}
export const pageInput = {
  page: z.int().min(1).max(1_000_000).optional().describe("Pagina vanaf 1, per 24 artikelen."),
};
const paged = z.strictObject(pageInput);

export async function listingReport(
  { db, owner }: SellerSession,
  name: "list_my_products" | "analyze_inventory" | "detect_listing_problems",
  input: unknown,
): Promise<ToolAnswer> {
  const { page = 1 } = paged.parse(input);
  const size = 24;
  const start = (page - 1) * size;
  const low = name === "analyze_inventory";
  const check = name === "detect_listing_problems";
  let query = db
    .from("products")
    .select(check ? details : fields, { count: "exact" })
    .eq("seller_id", owner);
  if (low) query = query.eq("is_active", true).eq("is_draft", false).lte("stock", 5).order("stock");
  else query = query.order("created_at", { ascending: false });
  const { data, count, error } = await query.order("id").range(start, start + size - 1);
  if (
    error ||
    count === null ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !data ||
    data.length !== Math.min(size, Math.max(count - start, 0))
  )
    throw Error("partial");
  const rows = z.array(item).parse(data);
  if (
    new Set(rows.map((row) => row.id)).size !== rows.length ||
    rows.some(
      (row) =>
        row.seller_id !== owner || (low && (!row.is_active || row.is_draft || row.stock > 5)),
    )
  )
    throw Error("scope");
  const envelope = { page, total: count, page_size: size, has_more: start + rows.length < count };
  const text = `Pagina ${page}, ${rows.length} van ${count} artikelen${low ? " met een catalogusvoorraad van 0 t/m 5" : ""}.`;
  const totals = { count: rows.length };
  if (low) {
    const list = rows.map((row) => ({ ...card(row), stock: row.stock }));
    return {
      totals,
      text: text + " Dit is geen vrije magazijnvoorraad.",
      content: {
        ...envelope,
        out_of_stock: list.filter((r) => r.stock === 0),
        low_stock: list.filter((r) => r.stock > 0),
      },
    };
  }
  if (check) {
    const problems = z
      .array(detailed)
      .parse(data)
      .flatMap((row) => {
        const flags = issues(row);
        return flags.length ? [{ ...card(row), issues: flags }] : [];
      });
    return {
      totals,
      text:
        text +
        ` ${problems.length} aandachtspunten op artikelniveau op deze pagina. Controleer ook de volgende pagina’s.`,
      content: { ...envelope, problems },
    };
  }
  return {
    totals,
    text,
    content: {
      ...envelope,
      currency: "EUR",
      products: rows.map((r) => ({
        ...card(r),
        stock: r.stock,
        price_cents: r.price_cents,
        is_draft: r.is_draft,
        is_active: r.is_active && !r.is_draft,
        listing_updated_at: r.updated_at,
      })),
    },
  };
}

// Count the remaining key range at every read. A short response is common
// with configured row caps. Never present it as a complete catalogue.
export async function catalogueTotals({ db, owner }: SellerSession): Promise<ToolAnswer> {
  const counts = {
    total: 0,
    active: 0,
    drafts: 0,
    no_image: 0,
    weak_description: 0,
    out_of_stock: 0,
  };
  let target: number | undefined;
  let cursor = "";
  let sum = 0n;
  do {
    let request = db.from("products").select(details, { count: "exact" }).eq("seller_id", owner);
    if (cursor) request = request.gt("id", cursor);
    const { data, count, error } = await request.order("id").limit(200);
    if (
      error ||
      !data ||
      count === null ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      data.length > Math.min(count, 200) ||
      (count > 0 && !data.length)
    )
      throw Error("partial");
    target ??= count;
    if (counts.total + count !== target) throw Error("changed");
    for (const value of data) {
      const row = detailed.parse(value);
      if (row.id <= cursor || row.seller_id !== owner) throw Error("scope");
      cursor = row.id;
      counts.total++;
      if (row.is_draft) counts.drafts++;
      else if (row.is_active) counts.active++;
      const flags = issues(row);
      if (flags.includes("missing_image")) counts.no_image++;
      if (flags.includes("weak_description")) counts.weak_description++;
      if (!row.stock) counts.out_of_stock++;
      sum += BigInt(row.price_cents);
    }
  } while (counts.total < target);
  const n = BigInt(counts.total);
  const average = n ? Number((sum + n / 2n) / n) : null;
  return {
    text: `${counts.total} producten, ${counts.active} actief, ${counts.drafts} concepten. Momentopname van de basiscatalogus van dit account.`,
    content: { ...counts, avg_price_cents: average, currency: "EUR" },
    totals: { count: counts.total },
  };
}
