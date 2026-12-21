// Read-only review of existing imports. There is deliberately no store,
// mutation, queue operation, customer field or external credential here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import { assertSellerAccount, type CatalogueClient } from "../catalog/seller-fields";
import { guid } from "../catalog/workspace-access";

const buckets = ["check", "waiting", "managed", "closed"] as const;
export const dispatchGroups = ["all", ...buckets] as const;
export type DispatchGroup = (typeof dispatchGroups)[number];
const states = {
  unlinked: "check",
  needsReview: "check",
  retry: "check",
  waitingReservation: "waiting",
  reserved: "waiting",
  pendingConfirmation: "waiting",
  managedByBol: "managed",
  confirmed: "managed",
  reportedDelivered: "closed",
  reportedReturn: "closed",
  cancelled: "closed",
} as const satisfies Record<string, (typeof buckets)[number]>;
export type DispatchState = keyof typeof states;
export const dispatchSize = 24;
const time = z.iso.datetime({ offset: true });
const count = z.int().min(0).max(5000);
const channel = z.strictObject({ id: guid, slot: z.int().min(1).max(999) });
const entry = z.strictObject({
  line: guid,
  order: guid,
  ordered: time,
  units: z.int().positive().max(2147483647),
  ean: z
    .string()
    .refine((value) => !!gtinKey(value))
    .nullable(),
  state: z.enum(Object.keys(states) as [DispatchState, ...DispatchState[]]),
  group: z.enum(buckets),
});
const shape = z.strictObject({
  scope: z.literal("borvat.channel-review.v1"),
  actor: guid,
  company: guid,
  accounts: z.array(channel).max(999),
  barcode: z.boolean(),
  observed: time,
  expires: time,
  page: z
    .strictObject({
      account: guid,
      group: z.enum(dispatchGroups),
      gtin: z.string().nullable(),
      number: z.int().min(1).max(209),
      revision: z.string().regex(/^[a-f0-9]{64}$/),
      counts: z.strictObject({
        all: count,
        check: count,
        waiting: count,
        managed: count,
        closed: count,
      }),
      entries: z.array(entry).max(dispatchSize),
    })
    .nullable(),
});
export type Dispatch = z.infer<typeof shape>;
export type DispatchPage = NonNullable<Dispatch["page"]>;
type Scope = { actor: string; company: string };
export type DispatchSelection = {
  previous: Dispatch;
  account: string;
  group: DispatchGroup;
  gtin: string | null;
  number: number;
  restart?: boolean;
};
export function dispatchCode(value: string) {
  return gtinKey(value.trim());
}
export type DispatchError = "unavailable" | "changed" | "limit" | "expired";
function stop(code: DispatchError = "unavailable"): never {
  throw Error("dispatch_" + code);
}
export function dispatchError(error: unknown): DispatchError {
  if (error instanceof Error) {
    if (error.message === "dispatch_changed") return "changed";
    if (error.message === "dispatch_limit") return "limit";
    if (error.message === "dispatch_expired") return "expired";
  }
  return "unavailable";
}

// Do not serialize the result to storage or accept a reconstructed cursor.
// Both the wall clock and elapsed transport time can shorten the display.
const windows = new WeakMap<Dispatch, { utc: number; elapsed: number }>();
export function dispatchRemaining(view: Dispatch) {
  const limit = windows.get(view);
  return limit ? Math.min(limit.utc - Date.now(), limit.elapsed - performance.now()) : 0;
}
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function parameters(scope: Scope, selection?: DispatchSelection) {
  if (!guid.safeParse(scope.actor).success || !guid.safeParse(scope.company).success) stop();
  const base = { p_actor: scope.actor, p_company: scope.company };
  if (!selection)
    return {
      ...base,
      p_account: null,
      p_group: "all" as const,
      p_gtin: null,
      p_page: 1,
      p_revision: null,
    };
  const { previous, account, group, number, gtin, restart } = selection;
  if (!previous || !(dispatchRemaining(previous) > 0)) stop("expired");
  if (
    previous.actor !== scope.actor ||
    previous.company !== scope.company ||
    !previous.accounts.some((row) => row.id === account) ||
    !dispatchGroups.includes(group) ||
    !Number.isSafeInteger(number) ||
    number < 1 ||
    number > 209 ||
    (gtin !== null && (!previous.barcode || typeof gtin !== "string" || gtinKey(gtin) !== gtin))
  )
    stop();
  const old = previous.page;
  const revision = !restart && old?.account === account && old.gtin === gtin ? old.revision : null;
  if (number > 1 && (!old || !revision || number > Math.ceil(old.counts[group] / dispatchSize)))
    stop();
  return {
    ...base,
    p_account: account,
    p_group: group,
    p_gtin: gtin,
    p_page: number,
    p_revision: revision,
  };
}

function position(p: DispatchPage, group: (typeof buckets)[number]) {
  if (p.group !== "all") return p.group === group ? 0 : -1;
  let start = 0;
  for (const name of buckets) {
    if (name === group) return start;
    start += p.counts[name];
  }
  return -1;
}
type Entry = DispatchPage["entries"][number];
function instant(value: string) {
  const ms = Date.parse(value);
  // PostgreSQL keeps a further three decimal places beyond Date.
  const part = value.match(/\.(\d{1,6})(?:Z|[+-]\d\d:\d\d)$/)?.[1] ?? "";
  return BigInt(ms) * 1000n + BigInt(part.padEnd(6, "0").slice(3));
}
function inOrder(a: Entry, b: Entry) {
  if (a.group !== b.group) return buckets.indexOf(a.group) < buckets.indexOf(b.group);
  const x = instant(a.ordered),
    y = instant(b.ordered);
  return x < y || (x === y && a.line < b.line);
}
function exactPage(view: Dispatch, args: ReturnType<typeof parameters>, old?: DispatchPage | null) {
  const p = view.page;
  if (
    !p ||
    !args.p_account ||
    !view.accounts.some((x) => x.id === p.account) ||
    p.account !== args.p_account ||
    p.number !== args.p_page ||
    p.group !== args.p_group ||
    p.gtin !== args.p_gtin ||
    (p.gtin !== null && !view.barcode)
  )
    stop();
  const c = p.counts,
    total = c[p.group],
    skip = (p.number - 1) * dispatchSize;
  if (
    c.all !== c.check + c.waiting + c.managed + c.closed ||
    (p.number > 1 && skip >= total) ||
    p.entries.length !== Math.min(total - skip, dispatchSize) ||
    new Set(p.entries.map((e) => e.line)).size !== p.entries.length
  )
    stop();
  p.entries.forEach((e, i) => {
    const start = position(p, e.group);
    if (
      start < 0 ||
      skip + i < start ||
      skip + i >= start + c[e.group] ||
      states[e.state] !== e.group ||
      (i > 0 && !inOrder(p.entries[i - 1], e)) ||
      (e.ean !== null && !view.barcode) ||
      (p.gtin !== null && gtinKey(e.ean) !== p.gtin) ||
      Date.parse(e.ordered) < 0 ||
      instant(e.ordered) > instant(view.observed)
    )
      stop();
  });
  if (!args.p_revision) return;
  if (
    !old ||
    p.revision !== args.p_revision ||
    JSON.stringify(old.counts) !== JSON.stringify(p.counts)
  )
    stop("changed");
  // Match every known overlap by absolute position and every previously seen
  // ID by position. JSON key order never determines status priority.
  function offset(page: DispatchPage) {
    let n = (page.number - 1) * dispatchSize;
    if (page.group !== "all") {
      for (const group of buckets) {
        if (group === page.group) break;
        n += page.counts[group];
      }
    }
    return n;
  }
  const a = offset(old),
    b = offset(p);
  const known = new Map(old.entries.map((e, i) => [e.line, a + i]));
  p.entries.forEach((e, i) => {
    const prior = old.entries[b + i - a];
    if (
      (prior && JSON.stringify(e) !== JSON.stringify(prior)) ||
      (known.has(e.line) && known.get(e.line) !== b + i)
    )
      stop("changed");
  });
  if (p.entries.length && old.entries.length) {
    if (a + old.entries.length <= b && !inOrder(old.entries[old.entries.length - 1], p.entries[0]))
      stop("changed");
    if (b + p.entries.length <= a && !inOrder(p.entries[p.entries.length - 1], old.entries[0]))
      stop("changed");
  }
}

export async function readDispatch(
  db: CatalogueClient,
  scope: Scope,
  selection?: DispatchSelection,
  signal?: AbortSignal,
): Promise<Dispatch> {
  const start = { utc: Date.now(), elapsed: performance.now() };
  const args = parameters(scope, selection);
  const check = async () => {
    if (signal?.aborted) stop();
    try {
      await assertSellerAccount(db, args.p_actor);
    } catch {
      stop();
    }
    if (signal?.aborted) stop();
  };
  await check();
  // One fixed optional RPC. Never query the channel tables as a fallback.
  const { data, error } = await (db as Pick<SupabaseClient, "rpc">)
    .rpc("seller_dispatch_v1", args)
    .abortSignal(signal ?? AbortSignal.timeout(10000));
  if (error)
    stop(error.code === "40001" ? "changed" : error.code === "54000" ? "limit" : "unavailable");
  const parsed = shape.safeParse(data);
  if (!parsed.success) stop();
  const x = parsed.data;
  if (
    x.actor !== args.p_actor ||
    x.company !== args.p_company ||
    new Set(x.accounts.map((a) => a.id)).size !== x.accounts.length ||
    x.accounts.some((a, i) => i > 0 && x.accounts[i - 1].slot >= a.slot)
  )
    stop();
  if (selection) {
    const prev = selection.previous;
    if (
      prev.barcode !== x.barcode ||
      JSON.stringify(prev.accounts) !== JSON.stringify(x.accounts) ||
      instant(x.observed) < instant(prev.observed)
    )
      stop("changed");
    exactPage(x, args, prev.page);
  } else if (x.page !== null) stop();
  const ms = Date.parse(x.expires) - Date.parse(x.observed);
  if (
    !Number.isSafeInteger(ms) ||
    ms < 1 ||
    ms > 60000 ||
    instant(x.expires) - instant(x.observed) > 60000000n
  )
    stop("expired");
  const duration = Math.min(ms, Date.parse(x.expires) - start.utc);
  windows.set(x, { utc: start.utc + duration, elapsed: start.elapsed + duration });
  await check();
  if (!(dispatchRemaining(x) > 0) || (selection && !(dispatchRemaining(selection.previous) > 0)))
    stop("expired");
  return freeze(x);
}
