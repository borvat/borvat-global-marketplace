import { z } from "zod";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";

export const roles = ["buyer", "seller", "merchant", "customers", "merchants"] as const;
export type Audience = (typeof roles)[number];
export type ShopRole = "merchant" | "seller";
export const languages = ["nl", "de", "fr", "en", "ar"] as const;
export type Language = (typeof languages)[number];
export const topics = {
  general: ["account", "payment", "delivery", "returns", "other"],
  order: ["delivery", "damage", "wrongItem", "returns", "invoice", "other"],
  product: ["stock", "contents", "details", "other"],
  merchant: ["account", "catalog", "stock", "orders", "payout", "invoice", "other"],
} as const;
export type Kind = keyof typeof topics;
export type Topic = (typeof topics)[Kind][number];
export function topicsFor(kind: Kind): readonly Topic[] {
  return topics[kind];
}
export const prompts = ["dispatch", "contents", "return", "details", "stock"] as const;
export type Prompt = (typeof prompts)[number];
export function promptsFor(kind: Kind): readonly Prompt[] {
  return kind === "order"
    ? ["dispatch", "contents", "return"]
    : kind === "product"
      ? ["contents", "details", "stock"]
      : [];
}
export const actions = ["answer", "consult", "reply", "close", "review"] as const;
export type Action = (typeof actions)[number];
export const states = [
  "waitingPlatform",
  "waitingBuyer",
  "waitingMerchant",
  "waitingSeller",
  "readOnly",
  "review",
  "closed",
] as const;
export type SupportState = (typeof states)[number];
export type Context = { actor: string; as: Audience; company?: string; store?: string };
export type Failure = "denied" | "invalid" | "stale" | "unavailable" | "identity" | "uncertain";
export class SupportFailure extends Error {
  constructor(public reason: Failure) {
    super(reason);
  }
}
export function stop(reason: Failure = "unavailable"): never {
  throw new SupportFailure(reason);
}
export function defect(error: unknown): Failure {
  return error instanceof SupportFailure ? error.reason : "unavailable";
}
export const guid = z.uuid();
export const isShop = (a: Audience): a is ShopRole => a === "merchant" || a === "seller";
export const isStaff = (a: Audience) => a === "customers" || a === "merchants";
export function group(
  actor: string,
  as: Audience,
  shop?: { company: string; store: string },
): Context {
  if (
    !roles.includes(as) ||
    !guid.safeParse(actor).success ||
    isShop(as) !== !!shop ||
    (shop && (!guid.safeParse(shop.company).success || !guid.safeParse(shop.store).success))
  )
    stop("identity");
  return { actor, as, ...(shop ? { company: shop.company, store: shop.store } : {}) };
}

export type HelpSearch = { item?: string; product?: string; invalid?: true };
export function supportRoute(raw: Record<string, unknown>): HelpSearch {
  const keys = Object.keys(raw);
  if (!keys.length) return {};
  const field = keys[0];
  const id = guid.safeParse(raw[field]);
  return keys.length === 1 && (field === "item" || field === "product") && id.success
    ? { [field]: id.data }
    : { invalid: true };
}

export function validText(raw: unknown): raw is string {
  return (
    typeof raw === "string" &&
    raw.length > 0 &&
    raw === raw.trim() &&
    raw.length <= 1200 &&
    !/[<>\p{Cf}]/u.test(raw) &&
    !hasContact(raw.replace(/\n/gu, " "))
  );
}
const title = (limit: number) =>
  z
    .string()
    .max(limit)
    .refine((v) => validText(v) && !v.includes("\n"))
    .nullable();
export const shopShape = z.strictObject({
  company: guid,
  store: guid,
  status: z.enum(["active", "draft", "suspended"]),
  name: title(120),
  organisation: title(120),
});
export type Shop = z.infer<typeof shopShape>;
const sourceShape = z.strictObject({
  ref: guid,
  title: title(500),
  quantity: z.int().min(1).max(2147483647),
  unitCents: z.int().min(0).max(2147483647),
});
export const prepShape = sourceShape.extend({ stamp: z.string().regex(/^[a-f0-9]{64}$/) });
export type Preparation = z.infer<typeof prepShape>;
const at = z.iso.datetime({ offset: true });
const topic = z.enum([
  "account",
  "payment",
  "delivery",
  "returns",
  "invoice",
  "damage",
  "wrongItem",
  "contents",
  "details",
  "stock",
  "catalog",
  "orders",
  "payout",
  "other",
  "service",
]);
const summaryShape = z.strictObject({
  ticket: guid,
  kind: z.enum(["general", "order", "product", "merchant"]),
  topic,
  language: z.enum(languages).nullable(),
  state: z.enum(states),
  pending: z.boolean(),
  updatedAt: at,
});
export type Summary = z.infer<typeof summaryShape>;
const eventShape = z.strictObject({
  channel: z.enum(["buyer", "seller", "merchant"]),
  platform: z.boolean(),
  action: z.enum(["open", ...actions]),
  body: z.string().refine(validText).nullable(),
  prompt: z.enum(prompts).nullable(),
  at,
});
export type Entry = z.infer<typeof eventShape>;
const detailShape = summaryShape.extend({
  revision: guid,
  source: z.union([prepShape, sourceShape]).nullable(),
  events: z.array(eventShape).min(1).max(40),
  actions: z.array(z.enum(actions)).max(3),
  workspace: z
    .strictObject({
      name: title(120),
      organisation: title(120),
      code: z.string().regex(/^[a-f0-9]{8}$/),
    })
    .nullable(),
  gtin: z
    .string()
    .length(14)
    .refine((v) => gtinKey(v) === v)
    .nullable(),
});
export type Detail = z.infer<typeof detailShape>;
const listShape = z.strictObject({
  total: z.int().nonnegative(),
  pending: z.int().nonnegative(),
  page: z.int().nonnegative(),
  items: z.array(summaryShape).max(12),
});
export type Inbox = z.infer<typeof listShape>;
function visibleSummary(a: Audience, row: Summary) {
  const { kind, state, language, topic: t } = row;
  if (a === "seller")
    return (
      (kind === "order" || kind === "product") &&
      t === "service" &&
      language === null &&
      (state === "readOnly" || state === "waitingSeller") &&
      row.pending === (state === "waitingSeller")
    );
  if (
    (kind === "merchant") !== (a === "merchant" || a === "merchants") ||
    !language ||
    t === "service" ||
    !topicsFor(kind).includes(t)
  )
    return false;
  if (
    state === "readOnly" ||
    (state === "waitingBuyer" && kind === "merchant") ||
    (state === "waitingMerchant" && kind !== "merchant") ||
    (state === "waitingSeller" && (a !== "customers" || kind === "general"))
  )
    return false;
  return (
    row.pending ===
    (a === "buyer"
      ? state === "waitingBuyer"
      : a === "merchant"
        ? state === "waitingMerchant"
        : state === "waitingPlatform" || state === "review")
  );
}

export function decodeList(ctx: Context, page: number, pending: boolean, value: unknown): Inbox {
  const r = listShape.safeParse(value);
  if (!r.success) stop();
  const q = r.data;
  if (
    q.page !== page ||
    q.total < q.pending ||
    q.items.length !== Math.min(12, Math.max(0, (pending ? q.pending : q.total) - page * 12)) ||
    new Set(q.items.map((x) => x.ticket)).size !== q.items.length ||
    q.items.some((x) => !visibleSummary(ctx.as, x) || (pending && !x.pending)) ||
    q.items.filter((x) => x.pending).length > q.pending ||
    q.items.filter((x) => !x.pending).length > q.total - q.pending
  )
    stop();
  return q;
}

// Validate a whole timeline for the receiving audience. A mixed history,
// even one extra recipient or a staff comment in a shop prompt is rejected.
function visibleEntry(a: Audience, k: Kind, e: Entry) {
  const other = k === "merchant" ? "merchant" : "buyer";
  if (
    e.channel !== other &&
    !(e.channel === "seller" && (a === "seller" || a === "customers") && promptsFor(k).length)
  )
    return false;
  if (!isStaff(a) && e.channel !== a) return false;
  if (e.action === "consult")
    return (
      e.channel === "seller" &&
      e.platform &&
      e.body === null &&
      !!e.prompt &&
      promptsFor(k).includes(e.prompt)
    );
  if (e.prompt !== null || (e.action === "close") !== (e.body === null)) return false;
  if (e.channel === "seller") return !e.platform && e.action === "reply";
  return e.platform === (e.action === "answer");
}
function permitted(a: Audience, t: Detail): Action[] {
  const { state } = t;
  if (state === "closed" || state === "readOnly") return [];
  if (a === "buyer" || a === "merchant")
    return t.pending ? ["reply", "review", "close"] : ["close"];
  if (a === "seller") return state === "waitingSeller" ? ["reply"] : [];
  if (state === "waitingPlatform" && t.workspace && promptsFor(t.kind).length)
    return ["answer", "consult"];
  return t.pending || state === "waitingSeller" ? ["answer"] : [];
}
export function decodeDetail(ctx: Context, id: string, value: unknown): Detail {
  const r = detailShape.safeParse(value);
  if (!r.success) stop();
  const t = r.data;
  const { actions: next, events, source, kind } = t;
  if (
    t.ticket !== id ||
    !visibleSummary(ctx.as, t) ||
    !!source !== (kind === "order" || kind === "product") ||
    (source &&
      ("stamp" in source !== (ctx.as === "buyer") ||
        (kind === "product" && source.quantity !== 1))) ||
    (t.gtin && (kind !== "merchant" || !["catalog", "stock"].includes(t.topic))) ||
    (t.workspace && (!isStaff(ctx.as) || kind === "general")) ||
    (ctx.as === "merchants" && !t.workspace) ||
    events[0].action !== (ctx.as === "seller" ? "consult" : "open") ||
    events.some(
      (e, i) =>
        !visibleEntry(ctx.as, kind, e) ||
        (i > 0 && e.action === "open") ||
        (e.action === "close" && i < events.length - 1),
    ) ||
    new Set(next).size !== next.length ||
    next.some((x) => !permitted(ctx.as, t).includes(x))
  )
    stop();
  if (t.pending && !next.length) stop();
  const last = events.at(-1)!;
  if (
    (last.action === "close") !== (t.state === "closed") ||
    ((ctx.as === "seller" || ctx.as === "customers") &&
      t.state === "waitingSeller" &&
      last.action !== "consult") ||
    ((t.state === "waitingBuyer" || t.state === "waitingMerchant") && last.action !== "answer") ||
    (t.state === "review" && last.action !== "review")
  )
    stop();
  return t;
}

export type Draft =
  | {
      action: "open";
      kind: Kind;
      topic: Topic;
      language: Language;
      body: string;
      source?: Preparation;
      gtin?: string;
    }
  | { action: Action; thread: Detail; body?: string; prompt?: Prompt };

export type Command = Record<string, string | boolean>;
export function scopeFor(ctx: Context): Command {
  const { actor, as, company, store } = ctx;
  const parsed = group(
    actor,
    as,
    company || store ? { company: company ?? "", store: store ?? "" } : undefined,
  );
  return parsed.store && parsed.company
    ? { as, company: parsed.company, store: parsed.store }
    : { as };
}
export function command(ctx: Context, draft: Draft, key: string): Command {
  const { action, body } = draft;
  if (!guid.safeParse(key).success) stop("invalid");
  const common = { ...scopeFor(ctx), op: "send", key, confirmed: true, action };
  if (action === "open") {
    const { kind, topic, language, source, gtin } = draft;
    if (
      ctx.as !== (kind === "merchant" ? "merchant" : "buyer") ||
      !languages.includes(language) ||
      !Object.hasOwn(topics, kind) ||
      !topicsFor(kind).includes(topic) ||
      !validText(draft.body) ||
      !!source !== (kind === "order" || kind === "product")
    )
      stop("invalid");
    const fields: Command = { ...common, kind, topic, language, body: draft.body };
    if (source) {
      if (!prepShape.safeParse(source).success || (kind === "product" && source.quantity !== 1))
        stop("invalid");
      fields.ref = source.ref;
      fields.stamp = source.stamp;
    }
    if (gtin !== undefined) {
      const digits = gtinKey(gtin);
      if (!digits || kind !== "merchant" || !["stock", "catalog"].includes(topic)) stop("invalid");
      fields.gtin = digits;
    }
    return fields;
  }
  const current = decodeDetail(ctx, draft.thread.ticket, draft.thread);
  if (!current.actions.includes(action)) stop("denied");
  const next: Command = { ...common, ticket: current.ticket, revision: current.revision };
  if (action === "consult") {
    if (body !== undefined || !draft.prompt || !promptsFor(current.kind).includes(draft.prompt))
      stop("invalid");
    return { ...next, prompt: draft.prompt };
  }
  if (draft.prompt !== undefined) stop("invalid");
  if (action === "close") {
    if (body !== undefined) stop("invalid");
    return next;
  }
  if (!validText(body)) stop("invalid");
  if (action === "answer" && current.kind !== "merchant") {
    const comparable = (s: string) =>
      s
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[\s\p{P}\p{S}]/gu, "");
    const answer = comparable(body);
    if (
      current.events.some((e) => {
        if (e.channel !== "seller" || !e.body) return false;
        const original = comparable(e.body);
        return (
          !!original && (original === answer || (original.length >= 8 && answer.includes(original)))
        );
      })
    )
      stop("invalid");
  }
  return { ...next, body };
}
