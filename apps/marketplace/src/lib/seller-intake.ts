import { z } from "zod";

// The public storefront and the review team do not use this object. Keep
// company facts in memory and show only fields returned by the member RPC.
const statuses = z.enum([
  "draft",
  "information_required",
  "submitted",
  "under_review",
  "rejected",
  "suspended",
  "approved",
]);
const identifier = z.object({
  id: z.uuid(),
  type: z.string(),
  country: z.string(),
  display_value: z.string(),
  status: z.literal("active"),
  verification_status: z.enum(["unverified", "verified", "rejected"]),
});
export const entityTypes = [
  "sole_trader",
  "partnership",
  "private_limited",
  "public_limited",
  "cooperative",
  "foundation",
  "association",
  "branch",
  "other",
] as const;
const legalFields = [
  "legal_name",
  "registration_country",
  "legal_entity_type",
  "address_line1",
  "address_line2",
  "postal_code",
  "city",
  "region",
  "address_country",
  "business_email",
  "business_phone",
  "website_url",
] as const;
const appFields = [
  "contact_name",
  "contact_email",
  "contact_phone",
  "business_summary",
  "seller_note",
] as const;
const text = z.string().nullable();
const columns = <T extends string>(keys: readonly T[]) =>
  Object.fromEntries(keys.map((k) => [k, text])) as Record<T, typeof text>;
const legalRow = z.object({
  company_id: z.uuid(),
  ...columns(legalFields),
  verification_status: statuses,
  editable: z.boolean(),
  identifiers: z.array(identifier),
});
// The original function returns a distinct two-key object for a company
// without an identity. A truncated row is never a new blank form.
const identity = z.union([
  legalRow,
  z.strictObject({ company_id: z.uuid(), verification_status: z.null() }).transform((raw) => ({
    ...columnsOf(legalFields, () => null),
    ...raw,
    editable: true,
    identifiers: [] as z.infer<typeof identifier>[],
  })),
]);
const instant = z.iso.datetime({ offset: true });
const application = z
  .object({
    id: z.uuid(),
    company_id: z.uuid(),
    store_id: z.uuid().nullable(),
    status: statuses,
    ...columns(appFields),
    intended_categories: z.array(z.string()),
    expected_monthly_orders: z.number().int().nullable(),
    updated_at: instant,
    information_required_reason: text.optional(),
    rejection_reason: text.optional(),
    suspension_reason: text.optional(),
    history: z.array(
      z.object({ event_type: z.string(), to_status: statuses.nullable(), occurred_at: instant }),
    ),
  })
  .nullable();

type Legal = z.infer<typeof identity>;
type Application = z.infer<typeof application>;
export type IntakeSnapshot = { actor: string; company: string; legal: Legal; app: Application };
export type IntakeSource = {
  actor: () => Promise<string | null>;
  call: (method: string, args: Record<string, unknown>) => Promise<unknown>;
};

function columnsOf<K extends string, V>(keys: readonly K[], v: (key: K) => V) {
  return Object.fromEntries(keys.map((k) => [k, v(k)])) as Record<K, V>;
}

export const intakeMarkets = ["NL", "BE", "DE", "FR"] as const;
type Market = (typeof intakeMarkets)[number];
// Format hints, not proof of registration or VAT liability.
const registers = {
  NL: { label: "KVK", register: /^\d{8}$/, vat: /^NL\d{9}B\d{2}$/, hint: "00000000" },
  BE: { label: "KBO / BCE", register: /^[01]\d{9}$/, vat: /^BE[01]\d{9}$/, hint: "0XXX.XXX.XXX" },
  DE: {
    label: "Registergericht · Registerart · Registernummer",
    register: /^[\p{L}][\p{L}\d ().'’/-]*\s(?:HRA|HRB|GNR|GSR|PR|VR)\s+\d+(?:\s*[A-Z]{1,3})?$/iu,
    vat: /^DE\d{9}$/,
    hint: "Bonn HRB 00000",
  },
  FR: {
    label: "SIREN",
    register: /^\d{9}$/,
    vat: /^FR[0-9A-HJ-NP-Z]{2}\d{9}$/,
    hint: "000 000 000",
  },
};
const market = (s: string): s is Market => intakeMarkets.some((m) => m === s);
export function intakeProfile(s: string) {
  return market(s) ? registers[s] : { label: "—", register: /^$/, vat: /^$/, hint: "" };
}
export function registrationType(s: string) {
  return s === "NL" ? "kvk" : "company_registration";
}
const validEmail = (s: string) => s.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(s);
const validPhone = (s: string) => !s || /^\+?[0-9 ()-]{6,32}$/.test(s);
const compact = (s: string) => s.trim().replace(/[. ]/g, "").toUpperCase();
const normalized = (s: string) => s.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
const regionOf = (r: Legal) => r.registration_country ?? "NL";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const selected = (r: Legal, t: string) =>
  r.identifiers.filter((i) => i.type === t && i.country === regionOf(r));
const reg = (r: Legal, t: string) => selected(r, t)[0]?.display_value ?? "";
const trim = <T extends Record<string, string>>(v: T) =>
  columnsOf(Object.keys(v) as (keyof T & string)[], (k) => v[k].trim());

export function identityForm(r: Legal) {
  const f = columnsOf(legalFields, (k) => r[k] ?? "");
  return {
    ...f,
    registration_country: regionOf(r),
    address_country: r.address_country ?? (r.verification_status ? "" : regionOf(r)),
    register: reg(r, registrationType(regionOf(r))),
    vat: reg(r, "vat"),
  };
}
export function applicationForm(r: Application) {
  return {
    ...columnsOf(appFields, (k) => r?.[k] ?? ""),
    categories: (r?.intended_categories ?? []).join(", "),
    expected_monthly_orders: r?.expected_monthly_orders?.toString() ?? "",
  };
}
export type LegalDraft = ReturnType<typeof identityForm>;
export type AppDraft = ReturnType<typeof applicationForm>;
export function lockedIdentifier(r: Legal, kind: "register" | "vat") {
  const type = kind === "vat" ? "vat" : registrationType(regionOf(r));
  return selected(r, type).some((i) => i.verification_status === "verified");
}
export function conflict(r: Legal) {
  const relevant = r.identifiers.filter((i) =>
    ["kvk", "company_registration", "vat"].includes(i.type),
  );
  return (
    new Set(relevant.map((i) => i.type)).size !== relevant.length ||
    relevant.some(
      (i) =>
        i.country !== regionOf(r) || (i.type !== "vat" && i.type !== registrationType(regionOf(r))),
    )
  );
}
export function legalEditable(r: Legal) {
  return (
    r.editable &&
    (!r.verification_status || ["draft", "information_required"].includes(r.verification_status)) &&
    !conflict(r)
  );
}
export function appEditable(r: Application) {
  return !r || ["draft", "information_required"].includes(r.status);
}

export function validateIdentity(input: LegalDraft, complete = true): keyof LegalDraft | null {
  const f = trim(input);
  const c = f.registration_country;
  if (!market(c)) return "registration_country";
  if (f.legal_name.length < 2 || f.legal_name.length > 256) return "legal_name";
  if (!entityTypes.some((e) => e === f.legal_entity_type)) return "legal_entity_type";
  for (const k of ["address_line1", "address_line2", "postal_code", "city", "region"] as const) {
    if (
      f[k].length > 256 ||
      (complete && ["address_line1", "city", "postal_code"].includes(k) && !f[k])
    )
      return k;
  }
  if ((complete || f.address_country) && !/^[A-Z]{2}$/.test(f.address_country))
    return "address_country";
  if (f.business_email && !validEmail(f.business_email)) return "business_email";
  if (!validPhone(f.business_phone)) return "business_phone";
  if (f.website_url && !/^https:\/\/[^\s]{4,255}$/i.test(f.website_url)) return "website_url";
  const p = intakeProfile(c),
    id = c === "DE" ? f.register : compact(f.register);
  if (
    (complete || id) &&
    (!p.register.test(id) || f.register.length > 64 || normalized(id).length > 32)
  )
    return "register";
  const vat = compact(f.vat);
  if ((complete || vat) && (!p.vat.test(vat) || f.vat.length > 64)) return "vat";
  if (id && vat && ((c === "BE" && vat.slice(2) !== id) || (c === "FR" && vat.slice(4) !== id)))
    return "vat";
  return null;
}
const categories = (raw: string) =>
  Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
export function validateApplication(input: AppDraft, complete = true): keyof AppDraft | null {
  const f = trim(input);
  if (((complete || f.contact_name) && f.contact_name.length < 2) || f.contact_name.length > 128)
    return "contact_name";
  if ((complete || f.contact_email) && !validEmail(f.contact_email)) return "contact_email";
  if (!validPhone(f.contact_phone)) return "contact_phone";
  const cats = categories(f.categories);
  if ((complete && !cats.length) || cats.length > 20 || cats.some((v) => v.length > 120))
    return "categories";
  const orders = f.expected_monthly_orders;
  if (orders && (!/^\d{1,8}$/.test(orders) || Number(orders) > 10_000_000))
    return "expected_monthly_orders";
  if (f.business_summary.length > 4000) return "business_summary";
  if (f.seller_note.length > 2000) return "seller_note";
  return null;
}

export function reviewEligibility({ app, legal }: IntakeSnapshot) {
  if (!app || !["draft", "information_required"].includes(app.status)) return "application";
  if (!legalEditable(legal) || !legal.verification_status) return "identity";
  for (const t of [registrationType(regionOf(legal)), "vat"]) {
    const ids = selected(legal, t);
    if (ids.length !== 1 || ids[0].verification_status === "rejected")
      return t === "vat" ? "vat" : "register";
  }
  return validateIdentity(identityForm(legal)) ?? validateApplication(applicationForm(app));
}

function stop(code: string): never {
  throw new Error(code);
}
async function verify(api: IntakeSource, user: string) {
  if ((await api.actor().catch(() => null)) !== user) stop("actor");
}

export async function loadIntake(
  api: IntakeSource,
  actor: string,
  company: string,
): Promise<IntakeSnapshot> {
  if (!z.uuid().safeParse(actor).success || !z.uuid().safeParse(company).success) stop("scope");
  await verify(api, actor);
  const args = { p_company_id: company };
  const [legal, app] = await Promise.all([
    api.call("seller_get_legal_identity", args).then((x) => identity.safeParse(x)),
    api.call("seller_get_application", args).then((x) => application.safeParse(x)),
  ]).catch(() => stop("read"));
  await verify(api, actor);
  if (
    !legal.success ||
    !app.success ||
    legal.data.company_id !== company ||
    (app.data && app.data.company_id !== company)
  )
    stop("scope");
  return { actor, company, legal: legal.data, app: app.data };
}

async function current(api: IntakeSource, expected: IntakeSnapshot) {
  const now = await loadIntake(api, expected.actor, expected.company);
  if (!same(now, expected)) stop("stale");
  return now;
}

function params(values: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => ["p_" + k, v]));
}

// Original member RPCs are separate transactions. Verify the saved fields
// (including unchanged values) on readback even if the acknowledgement
// was lost. Never retry a write automatically.
async function confirm(
  api: IntakeSource,
  s: IntakeSnapshot,
  method: string,
  args: Record<string, unknown>,
  accept: (snapshot: IntakeSnapshot) => boolean,
) {
  await verify(api, s.actor);
  let answer: unknown;
  try {
    answer = await api.call(method, { p_company_id: s.company, ...args });
  } catch {
    // A dropped reply does not tell us whether the transaction committed.
  }
  if (
    answer != null &&
    (typeof answer !== "object" || !("company_id" in answer) || answer.company_id !== s.company)
  )
    stop("scope");
  const saved = await loadIntake(api, s.actor, s.company).catch(() => stop("unconfirmed"));
  if (!accept(saved)) stop("unconfirmed");
  return saved;
}
const matches = (actual: Record<string, unknown>, wanted: Record<string, unknown>) =>
  Object.keys(wanted).every((k) => same(actual[k], wanted[k]));

export class PartialIntakeError extends Error {
  constructor(readonly confirmed: IntakeSnapshot) {
    super("partial");
  }
}

export async function saveLegal(api: IntakeSource, s: IntakeSnapshot, draft: LegalDraft) {
  const f = trim(draft);
  if (!legalEditable(s.legal)) stop("locked");
  if (validateIdentity(f, false)) stop("identity");
  const before = identityForm(s.legal);
  const country = f.registration_country;
  if (
    before.registration_country !== country &&
    s.legal.identifiers.some((i) => ["kvk", "company_registration", "vat"].includes(i.type))
  )
    stop("register");
  const ids = (["register", "vat"] as const).map((field) => ({
    type: field === "vat" ? "vat" : registrationType(country),
    value: f[field],
    changed: normalized(f[field]) !== normalized(before[field]),
    field,
  }));
  for (const { changed, field, value } of ids) {
    if (changed && (!value || lockedIdentifier(s.legal, field))) stop(field);
  }
  const fields = columnsOf(legalFields, (k) => f[k] || null);
  let next = await current(api, s);
  let progress = false;
  try {
    if (!s.legal.verification_status || !matches(s.legal, fields)) {
      next = await confirm(
        api,
        next,
        "seller_upsert_legal_identity",
        params(fields),
        (r) =>
          !!r.legal.verification_status &&
          legalEditable(r.legal) &&
          matches(r.legal, fields) &&
          same(r.legal.identifiers, s.legal.identifiers) &&
          same(r.app, s.app),
      );
      progress = true;
    }
    for (const { type, value, changed } of ids) {
      if (!changed) continue;
      const old = next;
      const rest = (l: Legal) => l.identifiers.filter((i) => i.type !== type);
      next = await confirm(
        api,
        old,
        "seller_upsert_legal_identifier",
        { p_country_code: country, p_identifier_type: type, p_display_value: value },
        (r) =>
          legalEditable(r.legal) &&
          matches(r.legal, fields) &&
          same(r.app, old.app) &&
          same(rest(r.legal), rest(old.legal)) &&
          selected(r.legal, type).length === 1 &&
          normalized(reg(r.legal, type)) === normalized(value) &&
          selected(r.legal, type)[0].verification_status !== "rejected",
      );
      progress = true;
    }
    return next;
  } catch (error) {
    if (progress) throw new PartialIntakeError(next);
    throw error;
  }
}

export async function saveApplication(
  api: IntakeSource,
  s: IntakeSnapshot,
  draft: AppDraft,
  store: string | null,
) {
  if (!appEditable(s.app) || s.legal.verification_status === "rejected") stop("locked");
  if (
    (store !== null && !z.uuid().safeParse(store).success) ||
    (s.app?.store_id && s.app.store_id !== store)
  )
    stop("scope");
  const f = trim(draft);
  if (validateApplication(f, false)) stop("application");
  const fields = {
    store_id: store,
    ...columnsOf(appFields, (k) => f[k] || null),
    intended_categories: categories(f.categories),
    expected_monthly_orders: f.expected_monthly_orders ? Number(f.expected_monthly_orders) : null,
  };
  // The v1 RPC coalesces NULL with its existing value. A clear would
  // silently keep old data, so surface the limitation before saving.
  const existing = s.app;
  if (
    existing &&
    [...appFields, "expected_monthly_orders" as const].some(
      (k) => existing[k] != null && fields[k] === null,
    )
  )
    stop("clear");
  const now = await current(api, s);
  if (existing && matches(existing, fields)) return now;
  return confirm(
    api,
    now,
    "seller_upsert_application",
    params(fields),
    (r) =>
      !!r.app &&
      (!existing || r.app.id === existing.id) &&
      ["draft", "information_required"].includes(r.app.status) &&
      matches(r.app, fields) &&
      same(r.legal, now.legal),
  );
}

export function canReopen(s: IntakeSnapshot) {
  return (
    !!s.app &&
    ["draft", "rejected"].includes(s.app.status) &&
    s.legal.verification_status === "rejected"
  );
}
function expectedRecords(s: IntakeSnapshot) {
  if (!s.app) stop("incomplete");
  return {
    p_application_id: s.app.id,
    p_application_updated_at: s.app.updated_at,
    p_store_id: s.app.store_id,
    p_identity: s.legal,
  };
}
export async function reopenIntake(api: IntakeSource, s: IntakeSnapshot) {
  if (!s.app || !canReopen(s)) stop("locked");
  const now = await current(api, s);
  const before = s.app;
  return confirm(
    api,
    now,
    "seller_reopen_application_v1",
    expectedRecords(now),
    (r) =>
      r.app?.id === before.id &&
      r.app.status === "draft" &&
      r.app.store_id === before.store_id &&
      same(applicationForm(r.app), applicationForm(before)) &&
      r.legal.verification_status === "draft" &&
      r.legal.editable &&
      same(identityForm(r.legal), identityForm(now.legal)) &&
      same(r.legal.identifiers, now.legal.identifiers),
  );
}

export async function submitIntake(api: IntakeSource, s: IntakeSnapshot) {
  if (!s.app || reviewEligibility(s)) stop("incomplete");
  const now = await current(api, s);
  const nl = regionOf(now.legal) === "NL";
  const args = nl ? {} : expectedRecords(now);
  const before = s.app;
  return confirm(
    api,
    now,
    nl ? "seller_submit_application" : "seller_request_market_review_v1",
    args,
    (r) =>
      r.app?.id === before.id &&
      r.app.status === "submitted" &&
      r.app.store_id === before.store_id &&
      same(applicationForm(r.app), applicationForm(before)) &&
      r.legal.verification_status === "submitted" &&
      !r.legal.editable &&
      same(identityForm(r.legal), identityForm(now.legal)) &&
      same(r.legal.identifiers, now.legal.identifiers),
  );
}
