import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { sellerAction } from "../seller-access";
import { validCopy } from "../../catalog/seller-fields";

const fields = {
  title: z.string().trim().min(3).max(200),
  price_cents: z.int().min(1).max(99999999),
  stock: z.int().nonnegative().max(999999),
  description: z.string().trim().min(3).max(4000).optional(),
  category_id: z.uuid().optional(),
  save_draft: z
    .boolean()
    .optional()
    .describe("Alleen na aparte toestemming voor het getoonde concept."),
  draft_id: z
    .uuidv4()
    .optional()
    .describe("Dezelfde draft_id als in het voorbeeld, ook bij opnieuw proberen."),
  review_key: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional()
    .describe("Neem review_key uit hetzelfde voorbeeld over."),
};
const confirmed = z.object({
  id: z.uuidv4(),
  seller_id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  category_id: z.uuid().nullable(),
  price_cents: z.int(),
  stock: z.int(),
  image_url: z.null(),
  is_active: z.literal(false),
  is_draft: z.literal(true),
});
const columns =
  "id,seller_id,title,description,category_id,price_cents,stock,image_url,is_active,is_draft";

// A checksum detects accidental edits between previews and retries. It does
// not establish authorization. The caller must still own the draft under RLS.
async function checksum(input: unknown) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(input)),
  );
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
}
export default defineTool({
  name: "create_product_draft",
  title: "Een artikel als concept voorbereiden",
  description:
    "Toon eerst een voorbeeld zonder opslag. Vraag daarna toestemming om dezelfde waarden te bewaren met save_draft, draft_id en review_key. Bij twijfel dezelfde id opnieuw gebruiken. Geen publicatie. Voeg foto's toe in het verkoopcentrum. Gebruik geen contactgegevens of links.",
  inputSchema: fields,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: (input, ctx) =>
    sellerAction(
      ctx,
      "create_product_draft",
      async ({ db, owner }) => {
        const d = z.strictObject(fields).parse(input);
        if (
          !validCopy(d.title, "title") ||
          (d.description !== undefined && !validCopy(d.description, "description"))
        )
          throw Error("review");
        const product = {
          title: d.title,
          description: d.description ?? null,
          price_cents: d.price_cents,
          stock: d.stock,
        };
        const patch = {
          id: d.draft_id ?? crypto.randomUUID(),
          seller_id: owner,
          ...product,
          category_id: d.category_id ?? null,
          image_url: null,
          is_active: false,
          is_draft: true,
        } as const;
        const key = await checksum(patch);
        if (!d.save_draft)
          return {
            text: "Voorbeeld. Controleer titel, omschrijving, categorie, prijs in eurocenten en voorraad. Vraag toestemming voor opslag als concept.",
            content: {
              saved: false,
              draft_id: patch.id,
              review_key: key,
              product,
              currency: "EUR",
              category: d.category_id ?? null,
            },
            totals: { saved: false },
          };
        if (!d.draft_id || key !== d.review_key) throw Error("changed");
        const result = await db.from("products").insert(patch).select(columns).maybeSingle();
        const readback =
          result.error || !result.data
            ? await db
                .from("products")
                .select(columns)
                .eq("id", patch.id)
                .eq("seller_id", owner)
                .maybeSingle()
            : result;
        if (readback.error) throw Error("unconfirmed");
        const row = confirmed.parse(readback.data);
        if ((Object.keys(patch) as (keyof typeof patch)[]).some((k) => row[k] !== patch[k]))
          throw Error("unconfirmed");
        return {
          text: "Je privéconcept staat in het verkoopcentrum. Het artikel is niet gepubliceerd.",
          content: {
            saved: true,
            product: { ...product, id: row.id, is_active: false, is_draft: true },
            currency: "EUR",
          },
          totals: { saved: true },
        };
      },
      "Controleer je invoer en het concept in het verkoopcentrum. Deel geen contactgegevens of foto's in de chat. Gebruik bij een nieuwe poging dezelfde conceptcode.",
    ),
});
