/** Browser-only shopping intentions. They do not contain observed prices,
 * account data, contact details, stock levels, delivery terms or purchases. */
import { z } from "zod";
import { COUNTRIES } from "../../../../../packages/markets/index.mjs";
import { MAX_LINE_QUANTITY } from "./shop-pricing";
import type { DemoOffer } from "./demo-adapter";

export const listLimit = 12,
  entryLimit = 30,
  nameLimit = 48;
const id = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/);
export const listName = z
  .string()
  .transform((name) => name.normalize("NFC").trim().replace(/ +/g, " "))
  .pipe(
    z
      .string()
      .min(1)
      .max(nameLimit)
      .regex(/^[^\p{Cc}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+$/u),
  );
const line = z
  .object({
    offerId: id,
    productId: id,
    sellerId: id,
    skuId: id,
    packQuantity: z.number().int().min(1).max(100000),
    quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  })
  .strict();
const unique = (values: string[]) => new Set(values).size === values.length;
export const listLines = z
  .array(line)
  .max(entryLimit)
  .refine((rows) => unique(rows.map((l) => l.skuId)) && unique(rows.map((l) => l.offerId)));
export const listSchema = z
  .object({
    id,
    name: listName,
    country: z.enum(COUNTRIES),
    budgetCents: z.number().int().min(1).max(999999999).nullable(),
    lines: listLines,
  })
  .strict();
export type ListItem = z.infer<typeof line>;
export type ShoppingList = z.infer<typeof listSchema>;
export const sameListName = (a: string, b: string) =>
  a.normalize("NFKC").toLowerCase() === b.normalize("NFKC").toLowerCase();
const allLists = z
  .array(listSchema)
  .max(listLimit)
  .refine(
    (lists) =>
      unique(lists.map((l) => l.id)) &&
      lists.every(
        (l, i) =>
          !lists
            .slice(0, i)
            .some((other) => other.country === l.country && sameListName(l.name, other.name)),
      ),
  );
export function readLists(raw: string | null): ShoppingList[] | null {
  if (raw === null) return [];
  if (raw.length > 384000) return null;
  try {
    return allLists.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}
export function serializeLists(lists: ShoppingList[]) {
  const result = allLists.safeParse(lists);
  if (!result.success)
    throw Error("Controleer de naam, het bedrag en de producten van je lijstje.");
  return result.data.length ? JSON.stringify(result.data) : null;
}
export function listItem(o: DemoOffer, quantity: number): ListItem {
  return line.parse({
    offerId: o.id,
    productId: o.productId,
    sellerId: o.sellerId,
    skuId: o.skuId,
    packQuantity: o.packQuantity,
    quantity,
  });
}

/** One selected offer per distinct SKU. Repeated clicks may not increase a quantity. */
export function addListItem(list: ShoppingList, entry: ListItem): ShoppingList {
  if (list.lines.some((l) => l.skuId === entry.skuId))
    throw Error("Deze variant staat al op dit lijstje.");
  if (list.lines.length >= entryLimit)
    throw Error("Er passen maximaal 30 artikelen op een lijstje.");
  return { ...list, lines: [...list.lines, entry] };
}
export function saveList(lists: ShoppingList[], value: ShoppingList) {
  const next = listSchema.safeParse(value);
  if (!next.success) throw Error("Controleer de naam, het bedrag en de producten van je lijstje.");
  const others = lists.filter((l) => l.id !== next.data.id);
  if (others.length >= listLimit) throw Error("Je kunt maximaal 12 lijstjes bewaren.");
  if (others.some((l) => l.country === next.data.country && sameListName(l.name, next.data.name)))
    throw Error("Je hebt al een lijstje met deze naam voor dit land.");
  return [next.data, ...others];
}
