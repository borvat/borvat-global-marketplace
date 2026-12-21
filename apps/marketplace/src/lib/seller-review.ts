import { z } from "zod";
import { validCopy } from "./catalog/seller-fields";
import { registrationType, validateIdentity } from "./seller-intake";

export const reviewStates = [
  "submitted",
  "under_review",
  "information_required",
  "approved",
  "rejected",
  "suspended",
] as const;
const state = z.enum(reviewStates);
const actions = z.enum([
  "start_review",
  "request_information",
  "approve",
  "reject",
  "suspend",
  "reinstate",
]);
export type ReviewState = z.infer<typeof state>;
export type ReviewAction = z.infer<typeof actions>;
export type ReviewSource = {
  actor: () => Promise<string | null>;
  call: (method: string, args: Record<string, unknown>) => Promise<unknown>;
};
const instant = z.iso.datetime({ offset: true });
const text = z.string().nullable();
const row = z.object({
  application_id: z.uuid(),
  company_id: z.uuid(),
  company_name: text,
  legal_name: text,
  registration_country: text,
  store_id: z.uuid().nullable(),
  store_name: text,
  status: state,
  legal_status: text,
  submitted_at: instant,
  updated_at: instant,
});
export type ReviewRow = z.infer<typeof row>;
const details = row.extend({
  expected_monthly_orders: z.number().int().nullable(),
  intended_categories: z.array(z.string()),
  business_summary: text,
  seller_note: text,
  history: z.array(
    z.object({
      event_type: z.string(),
      occurred_at: instant,
      actor_role: z.string(),
      to_status: text,
      reason: text.optional(),
    }),
  ),
  facts: z.object({
    registration_country: text,
    legal_entity_type: text,
    legal_name: text,
    address_line1: text,
    address_line2: text,
    postal_code: text,
    city: text,
    region: text,
    address_country: text,
    verification_status: text,
    identifiers: z.array(
      z.object({
        id: z.uuid(),
        type: z.enum(["kvk", "vat", "company_registration"]),
        country: z.string(),
        display_value: z.string(),
        status: z.literal("active"),
        verification_status: z.enum(["unverified", "verified", "rejected"]),
      }),
    ),
  }),
});
export type ReviewPacket = z.infer<typeof details> & { actor: string };
const receipt = z.object({
  application_id: z.uuid(),
  company_id: z.uuid(),
  event_id: z.uuid(),
  updated_at: instant,
  status: state,
  action: actions,
});
const transitions: Record<ReviewAction, ReviewState> = {
  start_review: "under_review",
  request_information: "information_required",
  approve: "approved",
  reject: "rejected",
  suspend: "suspended",
  reinstate: "approved",
};
export function actionsFor(status: string): ReviewAction[] {
  switch (status) {
    case "submitted":
      return ["start_review", "request_information"];
    case "under_review":
      return ["request_information", "approve", "reject"];
    case "suspended":
      return ["start_review", "reinstate"];
    case "approved":
      return ["suspend"];
    default:
      return [];
  }
}
export const needsReason = (action: ReviewAction) => !["approve", "start_review"].includes(action);
export function reasonOK(action: ReviewAction, reason: string) {
  return needsReason(action) ? validCopy(reason.trim(), "note") : !reason.trim();
}
function refused(code: string): never {
  throw Error(code);
}
function checked<T>(schema: z.ZodType<T>, raw: unknown) {
  const out = schema.safeParse(raw);
  if (!out.success) refused("unconfirmed");
  return out.data;
}
async function request(
  api: ReviewSource,
  user: string,
  method: string,
  args: Record<string, unknown>,
) {
  if (!z.uuid().safeParse(user).success || (await api.actor().catch(() => null)) !== user)
    refused("account");
  const result = await api.call(method, args).catch(() => refused("unconfirmed"));
  if ((await api.actor().catch(() => null)) !== user) refused("account");
  return result;
}

const method = "review_seller_application_v2";
const size = 20;
export async function reviewQueue(
  api: ReviewSource,
  actor: string,
  status: ReviewState,
  page: number,
) {
  if (
    !state.safeParse(status).success ||
    !Number.isSafeInteger(page) ||
    page < 0 ||
    page * size > 2147483647
  )
    refused("filter");
  const raw = await request(api, actor, "admin_list_seller_applications", {
    p_status: status,
    p_limit: size + 1,
    p_offset: page * size,
  });
  const items = checked(z.array(row).max(size + 1), raw);
  if (
    items.some((r) => r.status !== status) ||
    new Set(items.map((r) => r.application_id)).size !== items.length
  )
    refused("filter");
  return { rows: items.slice(0, size), more: items.length > size };
}
function scoped(r: ReviewRow) {
  return {
    p_application_id: r.application_id,
    p_company_id: r.company_id,
    p_application_updated_at: r.updated_at,
  };
}

export async function inspectApplication(
  api: ReviewSource,
  actor: string,
  selected: ReviewRow,
): Promise<ReviewPacket> {
  const selection = checked(row, selected);
  const raw = await request(api, actor, method, {
    ...scoped(selection),
    p_action: "inspect",
    p_confirmed: false,
    p_reason: null,
    p_expected_facts: null,
  });
  const packet = checked(details, raw);
  if (
    JSON.stringify(checked(row, packet)) !== JSON.stringify(selection) ||
    packet.registration_country !== packet.facts.registration_country ||
    packet.legal_name !== packet.facts.legal_name ||
    packet.legal_status !== packet.facts.verification_status
  )
    refused("stale");
  return { ...packet, actor };
}

// A format check may block a malformed record. It can never verify it.
// Positive decisions also require the independent reviewer's explicit check.
export function completeRegistration(packet: ReviewPacket) {
  const f = packet.facts,
    c = f.registration_country ?? "";
  const ids = f.identifiers;
  const r = ids.find((i) => i.type === registrationType(c));
  const vat = ids.find((i) => i.type === "vat");
  if (
    !r ||
    !vat ||
    ids.length !== 2 ||
    ids.some((i) => i.country !== c || i.verification_status === "rejected")
  )
    return false;
  if (packet.status === "under_review" && packet.legal_status !== "under_review") return false;
  if (packet.status === "suspended" && packet.legal_status !== "suspended") return false;
  return !validateIdentity({
    registration_country: c,
    legal_name: f.legal_name ?? "",
    legal_entity_type: f.legal_entity_type ?? "",
    address_line1: f.address_line1 ?? "",
    address_line2: f.address_line2 ?? "",
    postal_code: f.postal_code ?? "",
    city: f.city ?? "",
    region: f.region ?? "",
    address_country: f.address_country ?? "",
    register: r.display_value,
    vat: vat.display_value,
    business_email: "",
    business_phone: "",
    website_url: "",
  });
}
export async function recordReview(
  api: ReviewSource,
  seen: ReviewPacket,
  action: ReviewAction,
  reason: string,
  confirmed: boolean,
) {
  if (confirmed !== true || !actionsFor(seen.status).includes(action) || !reasonOK(action, reason))
    refused("decision");
  const fresh = await inspectApplication(api, seen.actor, seen);
  if (JSON.stringify(fresh) !== JSON.stringify(seen)) refused("stale");
  if ((action === "approve" || action === "reinstate") && !completeRegistration(fresh))
    refused("incomplete");
  const raw = await request(api, seen.actor, method, {
    ...scoped(fresh),
    p_action: action,
    p_confirmed: true,
    p_reason: reason.trim() || null,
    p_expected_facts: fresh.facts,
  });
  const ack = checked(receipt, raw);
  if (
    ack.application_id !== fresh.application_id ||
    ack.company_id !== fresh.company_id ||
    ack.action !== action ||
    ack.status !== transitions[action] ||
    ack.updated_at === fresh.updated_at
  )
    refused("unconfirmed");
  return ack;
}
