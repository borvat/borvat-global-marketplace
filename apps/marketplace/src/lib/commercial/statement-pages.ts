import { z } from "zod";
import { shopDay } from "../../../../../packages/markets/settlement.mjs";
import {
  statementByteLimit,
  statementContents,
  statementPageSize,
  statementRowLimit,
  statementScope,
} from "../../../../../packages/markets/statement-pages.mjs";
import { readDesk, type DeskData } from "./merchant-desk";

type Query =
  | { action: "open"; revision?: string }
  | { action: "page"; revision: string; offset: number }
  | { action: "finish"; revision: string };

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/);
const base = {
  scope: z.literal(statementScope),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  seller: id,
  company: id,
  asOf: z.number().int().min(0).max(253339228800000),
};
const length = z.number().int().min(0).max(statementRowLimit);
const block = {
  ...base,
  action: z.literal("page"),
  rows: z.array(z.unknown()).max(statementPageSize),
};
const start = z.discriminatedUnion("action", [
  z.strictObject({ ...base, action: z.literal("current") }),
  z.strictObject({
    ...block,
    offset: z.literal(0),
    sizes: z.tuple([length, length, length, length, length]),
  }),
]);
const chunk = z.strictObject({ ...block, offset: length });
const finish = z.strictObject({
  ...base,
  action: z.literal("finish"),
  header: z.strictObject({
    name: z.string().min(1).max(160),
    summary: z.record(
      z
        .string()
        .regex(/^[a-zA-Z]+$/)
        .refine((k) => k !== "asOf"),
      z.union([z.string().max(160), z.number().int(), z.boolean(), z.null()]),
    ),
  }),
});

const validated = new WeakMap<DeskData, string>();
export function isPagedStatement(desk: DeskData | null) {
  return !!desk && validated.has(desk);
}
function reject(): never {
  throw Error("INVALID_SETTLEMENT_PAGE");
}
function immutable(data: DeskData, revision: string) {
  const { deliveries, weeks, claims, transfers } = data.summary;
  for (const list of [data.tasks, deliveries, weeks, claims, transfers]) {
    if (Object.isFrozen(list)) continue;
    for (const row of list) Object.freeze(row);
    Object.freeze(list);
  }
  Object.freeze(data.summary);
  Object.freeze(data);
  validated.set(data, revision);
  return data;
}

// Collect privately. Only the server can calculate a revision. The digest
// detects accidental mixing, it grants no access and never replaces
// readDesk's checks on ownership, deadlines, parcels, holds and every cent.
export async function readStatementPages(
  request: (body: Query) => Promise<unknown>,
  seller: string,
  previous?: DeskData | null,
): Promise<DeskData> {
  const known = previous?.summary.seller === seller ? validated.get(previous) : undefined;
  const first = start.parse(await request({ action: "open", ...(known && { revision: known }) }));
  const { revision, company } = first;
  let asOf = first.asOf;
  if (
    first.seller !== seller ||
    (known && previous && (previous.summary.company !== company || previous.summary.asOf > asOf))
  )
    reject();
  if (first.action === "current") {
    if (!previous || revision !== known) reject();
    const { summary } = previous;
    if (
      shopDay(asOf) !== summary.date ||
      summary.claims.some((c) => c.status === "open" && c.deadline !== null && c.deadline <= asOf)
    )
      reject();
    return immutable({ ...previous, summary: { ...summary, asOf } }, revision);
  }

  const check = (item: { revision: string; company: string; seller: string; asOf: number }) => {
    if (
      item.revision !== revision ||
      item.seller !== seller ||
      item.company !== company ||
      item.asOf < asOf
    )
      reject();
    asOf = item.asOf;
  };
  const { sizes } = first;
  const total = sizes.reduce((a, b) => a + b, 0);
  if (total > statementRowLimit) reject();
  const rows: unknown[] = [];
  const encode = new TextEncoder();
  let bytes = 0;
  function collect(page: { offset: number; rows: unknown[] }) {
    if (
      page.offset !== rows.length ||
      page.rows.length !== Math.min(statementPageSize, total - rows.length)
    )
      reject();
    bytes += encode.encode(JSON.stringify(page.rows)).byteLength - 1;
    if (bytes > statementByteLimit) reject();
    rows.push(...page.rows);
  }
  collect(first);
  while (rows.length < total) {
    const page = chunk.parse(await request({ action: "page", revision, offset: rows.length }));
    check(page);
    collect(page);
  }
  const last = finish.parse(await request({ action: "finish", revision }));
  check(last);
  const { header } = last;
  const payload = encode.encode(statementContents(header, sizes, rows));
  if (header.summary.company !== company || payload.length > statementByteLimit) reject();
  const sum = await globalThis.crypto.subtle.digest("SHA-256", payload);
  const hash = Array.from(new Uint8Array(sum), (v) => v.toString(16).padStart(2, "0")).join("");
  if (hash !== revision) reject();
  const [tasks, deliveries, weeks, claims, transfers] = sizes.map((n) => rows.splice(0, n));
  const result = readDesk(
    {
      name: header.name,
      tasks,
      summary: { ...header.summary, asOf, deliveries, weeks, claims, transfers },
    },
    seller,
  );
  return immutable(result, revision);
}
