/** Optional, local transfer of product selections only. Rebuild all fields
 * from a strict allowlist on both sides. A file never carries prices, a cart,
 * personal notes, country, budget, source list identity or checkout state. */
import { z } from "zod";
import { listLines, type ListItem } from "./shopping-lists";
import { currentChoices, listReview } from "./list-pricing";
import type { DemoSnapshot } from "./demo-adapter";
import type { BuyerCountry } from "./buyer-discovery";

const version = "borvat.shopping-list.v1";
const invalid = "Dit is geen geldig BORVAT-lijstje. Kies een ander bestand.";
export const transferBytes = 64 * 1024;
const transfer = z.object({ version: z.literal(version), lines: listLines }).strict();
function checked(value: unknown) {
  const parsed = transfer.safeParse(value);
  if (!parsed.success || !parsed.data.lines.length) throw Error(invalid);
  return parsed.data;
}
export function listTransfer(lines: ListItem[]) {
  // Copy explicit fields even if the JS caller passes additional data.
  const data = checked({
    version,
    lines: lines.map(({ offerId, productId, sellerId, skuId, packQuantity, quantity }) => ({
      offerId,
      productId,
      sellerId,
      skuId,
      packQuantity,
      quantity,
    })),
  });
  return JSON.stringify(data, null, 2) + "\n";
}
export async function readTransfer(file: Pick<Blob, "size" | "text">) {
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > transferBytes)
    throw Error(invalid);
  try {
    const text = await file.text();
    if (text.length > transferBytes) throw Error(invalid);
    return checked(JSON.parse(text)).lines;
  } catch {
    throw Error(invalid);
  }
}
/** The recipient's local public catalogue owns the actual product, seller,
 * variant, stock and terms. Never infer a different size or cheaper seller.
 * Removing an unavailable line is a deliberate choice in the preview. */
export function transferPreview(snapshot: DemoSnapshot, country: BuyerCountry, lines: ListItem[]) {
  const items = checked({ version, lines }).lines;
  const rows = items.map((item) => {
    const { selected, product, available } = currentChoices(snapshot, country, item);
    return { item, selected, product: selected ? product : undefined, available };
  });
  const ready = rows.every((row) => row.available);
  const price = ready ? listReview(snapshot, country, items)?.standalone : null;
  return {
    rows,
    ready: !!price,
    total: price?.total,
    shipping: price?.shipping,
    groups: price?.separate ? price.groups.length : undefined,
  };
}
