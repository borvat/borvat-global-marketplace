/** Standalone rehearsal. All events are local test facts. The session journal is
 * only for recovery, never a trusted order, permission, delivery or payment source. */
import {
  deliveryWeek,
  holdDeadline,
  settlement,
} from "../../../packages/markets/settlement.mjs";
import { invoiceWeeks } from "../../../packages/markets/invoice-usage.mjs";
import { companyInvoices } from "../../../packages/markets/company-invoices.mjs";
import { caseMessage } from "../../../packages/markets/support.mjs";
import {
  ensure,
  fields,
  whole,
  initialProducts,
  pending,
  updateOffer,
  createOffer,
  applyBatch,
  undoBatch,
} from "./catalog.mjs";
import { prepareCheck, packConditions } from "./return-checks.mjs";
export {
  packConditions,
  controlCodes,
  returnBacklog,
} from "./return-checks.mjs";
export { deliveryWeek, holdDeadline, caseMessage };

export function planCheck(s, input) {
  return prepareCheck(s, who(s.shop), input);
}
export * from "./catalog.mjs";

export const shops = Object.freeze({
  noord: {
    seller: "test-noord",
    company: "sample-co-1",
    tag: "N",
    name: "Noord & Co",
    entity: "Noord Test B.V.",
    offset: 0,
  },
  linde: {
    seller: "test-linde",
    company: "sample-co-2",
    tag: "L",
    name: "Linde Studio",
    entity: "Linde Test GmbH",
    offset: 1,
  },
  mare: {
    seller: "test-mare",
    company: "sample-co-3",
    tag: "M",
    name: "Maison Marée",
    entity: "Marée Test SAS",
    offset: 2,
  },
  atelier: {
    seller: "test-atelier",
    company: "sample-co-1",
    tag: "A",
    name: "Noord Atelier",
    entity: "Noord Test B.V.",
    offset: 3,
  },
});
export function who(id) {
  ensure(typeof id === "string" && Object.hasOwn(shops, id), "scope");
  return shops[id];
}
const day = 86_400_000,
  hour = 3_600_000;
export const experimentStart = Date.parse("2026-12-20T12:45:00Z");
export const cutoff = Date.parse("2026-12-20T15:00:00Z");
export const commission = (cents) => Math.floor((cents + 5) / 10); // illustrative only
export const goods = (o) => o.priceCents * o.qty;
export const invoiceFor = (s, id) => s.invoices.find((doc) => doc.order === id);
export const orderFor = (s, id) => s.orders.find((o) => o.id === id);
export const requested = (s) =>
  s.orders.filter((o) => o.request && !invoiceFor(s, o.id));
export const queue = (s) =>
  s.orders.filter(pending).sort((a, b) => a.cutoff - b.cutoff);
const trackingFor = (id) => "TEST-" + id;
export function createDesk(shop = "noord") {
  const { tag, seller, company, offset } = who(shop);
  const products = initialProducts(tag, offset);
  const s = {
    shop,
    seller,
    company,
    at: experimentStart,
    products,
    orders: [],
    invoices: [],
    returns: [],
    credits: [],
    checks: [],
    messages: [],
    delegated: false,
    registration: [],
    submitted: false,
    eventLog: [],
    undo: null,
    proposals: [],
    plans: [],
    preferences: { autoprint: false, compact: false, warnings: true },
    team: [],
  };
  const add = (no, index, qty, ago, channel = "borvat", stage = "new") => {
    const row = products[index],
      id = `BV-${tag}-${no}`;
    const createdAt = s.at - ago;
    const done = stage === "delivered",
      shipped = done || stage === "handed";
    const o = {
      id,
      sku: row.sku,
      gtin: row.gtin,
      pack: row.pack,
      priceCents: row.priceCents,
      qty,
      country: ["NL", "BE", "DE", "FR"][(no - 1) % 4],
      channel,
      service: row.service,
      createdAt,
      cutoff: cutoff + (no <= 1003 ? 0 : day),
      stage,
      request: [1001, 1002, 1004].includes(no),
      tracking: shipped ? trackingFor(id) : null,
      handedAt: shipped ? createdAt + hour : null,
      readyAt: null,
      method: done ? "home" : null,
      receivedAt: done ? createdAt + 2 * day : null,
    };
    s.orders.push(o);
    return o;
  };
  // On-hand stock is measured after historical dispatches. Open orders reserve packs.
  for (const [i, index] of [0, 1, 2, 3, 4, 0, 10, 7, 8].entries())
    add(
      1001 + i,
      index,
      i === 1 || i === 6 ? 2 : 1,
      (i + 1) * hour,
      i === 7 ? "self" : i === 8 ? "warehouse" : "borvat",
    );
  add(1010, 10, 1, day, "borvat", "handed");
  for (let i = 0; i < 13; i++) {
    const order = add(
      981 + i,
      [0, 1, 4, 10, 2][i % 5],
      i === 3 ? 2 : 1,
      (19 - i) * day,
      "borvat",
      "delivered",
    );
    s.invoices.push({
      id: `TEST-INV-${tag}-${i + 1}`,
      order: order.id,
      issuedAt: i < 3 ? order.receivedAt : s.at - (i - 2) * hour,
      mode: i < 3 || shop === "atelier" ? "own" : "delegated",
    });
  }
  for (const [i, status] of ["open", "transit", "received"].entries()) {
    const order = s.orders[10 + i];
    s.returns.push({
      id: `RT-${tag}-${101 + i}`,
      order: order.id,
      sku: order.sku,
      qty: 1,
      reason: ["size", "damage", "wrongItem"][i],
      openedAt: s.at - (i + 2) * day,
      amountCents: order.priceCents,
      status,
      tracking: `TEST-RT-${tag}-${101 + i}`,
      inspected: null,
      decision: null,
      explanation: null,
      receivedAt: status === "received" ? s.at - hour : null,
    });
  }
  // Separate platform-written briefs. The desk never receives buyer correspondence.
  for (const [i, topic] of [
    "delivery",
    "wrongItem",
    "damage",
    "other",
  ].entries())
    s.messages.push({
      id: `QS-${tag}-${i + 1}`,
      order: s.orders[i + 9].id,
      topic,
      due: s.at + (i * 4 + 1) * hour,
      state: "waitingSeller",
      answer: null,
      channel: "brief",
    });
  return s;
}

export function usage(s) {
  return invoiceWeeks({
    company: s.company,
    seller: s.seller,
    asOf: s.at,
    issued: s.invoices.filter((doc) => doc.mode === "delegated"),
  });
}

// This local actor owns all demo shops. The roster comes from the fixed
// exercise and never from the session journal or an editable store name.
export function companyShops(shop) {
  const { company } = who(shop);
  return Object.keys(shops).filter((key) => who(key).company === company);
}
export function companyClock(shop, shelf) {
  return Math.max(
    experimentStart,
    ...companyShops(shop).map((key) => shelf[key]?.s?.at ?? experimentStart),
  );
}
export function companyUsage(shop, shelf) {
  const unavailable = { state: "unavailable" };
  const stores = companyShops(shop);
  const company = who(shop).company,
    asOf = companyClock(shop, shelf);
  const registers = [];
  for (const store of stores) {
    const workspace = shelf[store],
      s = workspace?.s;
    if (
      !s ||
      s.shop !== store ||
      s.company !== company ||
      s.seller !== who(store).seller ||
      !["storage", "volatile"].includes(workspace.storage) ||
      !Array.isArray(s.invoices) ||
      !Array.isArray(s.eventLog) ||
      !Array.isArray(s.orders)
    )
      return unavailable;
    // Historical originals plus exact issue events are independent of
    // downloads, consent toggles, credit notes and the order's receipt date.
    const expected = createDesk(store).invoices;
    for (const event of s.eventLog) {
      if (event.kind !== "issue") continue;
      if (event.company !== company || event.shop !== store) return unavailable;
      expected.push({
        id: `TEST-INV-${who(store).tag}-${expected.length + 1}`,
        order: event.payload.id,
        mode: event.payload.mode,
        issuedAt: event.at,
      });
    }
    if (expected.length !== s.invoices.length) return unavailable;
    const originals = [];
    for (const [index, doc] of expected.entries()) {
      const current = s.invoices[index],
        order = orderFor(s, doc.order);
      if (
        !order ||
        !current ||
        doc.issuedAt > s.at ||
        Object.keys(doc).some((k) => current[k] !== doc[k])
      )
        return unavailable;
      originals.push({ ...doc, createdAt: order.createdAt });
    }
    registers.push({ company, store, asOf, originals });
  }
  return companyInvoices({ company, stores, asOf, registers });
}

export function flow(s, id) {
  const o = orderFor(s, id);
  ensure(o, "scope");
  return {
    grossCents: goods(o),
    feeCents: commission(goods(o)),
    shippingCents: o.handedAt && o.channel === "borvat" ? 630 : 0,
    week: o.receivedAt === null ? null : deliveryWeek(o.receivedAt),
  };
}
export function statement(s, asOf = s.at) {
  const { seller, company } = s;
  const scope = { seller, company, currency: "EUR" };
  return settlement({
    ...scope,
    asOf,
    sales: s.orders.map((o) => {
      const { grossCents, feeCents } = flow(s, o.id);
      const claims = s.returns
        .filter((r) => r.order === o.id)
        .map((r) => {
          const credit = s.credits.find((c) => c.ticket === r.id);
          return {
            id: r.id,
            openedAt: r.openedAt,
            amountCents: r.amountCents,
            status: r.status,
            ...(credit && {
              credit: credit.id,
              feeRestoredCents: credit.feeRestoredCents,
            }),
          };
        });
      return {
        ...scope,
        order: o.id,
        createdAt: o.createdAt,
        grossCents,
        feeCents,
        state: "matched",
        claims,
        parts: [
          {
            parcel: o.id,
            receivedAt: o.receivedAt,
            grossCents,
            feeCents,
            ...(o.method && { method: o.method }),
          },
        ],
      };
    }),
  });
}

/** Original owner example. A pre-paid November sale funds no new earnings.
 * Its ticket immediately reduces the amount due on a different week's sales. */
export function experiment(status = "open", days = 0) {
  ensure(
    ["none", "open", "transit", "dispute", "credited"].includes(status) &&
      whole(days, 0, 30),
    "stage",
  );
  const scope = {
    seller: "example",
    company: "example-company",
    currency: "EUR",
  };
  const openedAt = Date.parse("2026-12-13T10:00:00Z");
  const sale = (order, grossCents, date, claims = []) => {
    const receivedAt = Date.parse(date);
    return {
      ...scope,
      order,
      createdAt: receivedAt - day,
      state: "matched",
      grossCents,
      feeCents: 0,
      parts: [{ parcel: order, receivedAt, grossCents, feeCents: 0 }],
      claims,
    };
  };
  return settlement({
    ...scope,
    asOf: openedAt + days * day,
    sales: [
      sale(
        "earlier",
        5000,
        "2026-11-08T12:30Z",
        status === "none"
          ? []
          : [
              {
                id: "old-return",
                openedAt,
                amountCents: 5000,
                status,
                ...(status === "credited" && {
                  credit: "example-credit",
                  feeRestoredCents: 0,
                }),
              },
            ],
      ),
      sale("new", 10000, "2026-12-06T12:00Z"),
    ],
    transfers: [
      {
        ...scope,
        at: Date.parse("2026-11-18T10:00Z"),
        reference: "example-paid",
        amountCents: 5000,
      },
    ],
  });
}

const stages = {
  pick: ["new", "picked"],
  pack: ["picked", "packed"],
  label: ["packed", "labelled"],
  handOver: ["labelled", "handed"],
};
function batch(s, kind, payload) {
  fields(payload, ["ids"]);
  const { ids } = payload;
  ensure(
    Array.isArray(ids) &&
      ids.length > 0 &&
      ids.length <= 50 &&
      new Set(ids).size === ids.length,
    "selection",
  );
  const [before, after] = stages[kind];
  for (const id of ids) {
    const o = orderFor(s, id);
    ensure(o, "selection");
    ensure(o.stage === before, "stage");
    if (kind === "label") o.tracking = trackingFor(o.id);
    if (kind === "handOver") {
      const p = s.products.find((item) => item.sku === o.sku);
      ensure(p.stock >= o.qty && o.tracking, "heldStock");
      p.stock -= o.qty;
      o.handedAt = s.at;
    }
    o.stage = after;
  }
}
function recordProof(s, input) {
  fields(input, ["id", "event"]);
  const { id, event } = input,
    order = orderFor(s, id);
  ensure(order && order.handedAt && order.handedAt <= s.at, "stage");
  if (event === "ready") {
    ensure(order.stage === "handed", "stage");
    Object.assign(order, { stage: "ready", readyAt: s.at, method: "ready" });
    return;
  }
  ensure(
    (event === "home" && order.stage === "handed") ||
      (event === "collection" &&
        order.stage === "ready" &&
        order.readyAt <= s.at),
    "stage",
  );
  Object.assign(order, { stage: "delivered", receivedAt: s.at, method: event });
}
export function simulateProof(s, id, event, at = s.at) {
  return dispatch(s, command(s, "simulateProof", { id, event }, at));
}

function issue(s, input) {
  fields(input, ["id", "mode"]);
  const { id, mode } = input,
    o = orderFor(s, id);
  ensure(o && o.request && !invoiceFor(s, id), "invoiceExists");
  ensure(mode === "own" || (mode === "delegated" && s.delegated), "consent");
  const ref = `TEST-INV-${who(s.shop).tag}-${s.invoices.length + 1}`;
  s.invoices.push({ id: ref, order: id, issuedAt: s.at, mode });
}
function openReturn(s, input) {
  fields(input, ["id", "qty", "reason"]);
  const { id, qty, reason } = input,
    o = orderFor(s, id);
  ensure(
    o?.receivedAt &&
      whole(qty, 1, o.qty) &&
      ["size", "damage", "wrongItem", "other"].includes(reason),
    "stage",
  );
  // An exercise covers one return case per parcel. Re-openings require a separate reviewed decision.
  ensure(!s.returns.some((r) => r.order === id), "duplicate");
  const ref = `RT-${who(s.shop).tag}-${101 + s.returns.length}`;
  s.returns.unshift({
    id: ref,
    order: id,
    sku: o.sku,
    qty,
    reason,
    openedAt: s.at,
    amountCents: o.priceCents * qty,
    status: "open",
    tracking: "TEST-" + ref,
    inspected: null,
    decision: null,
    explanation: null,
    receivedAt: null,
  });
}
function ticketAction(s, kind, input) {
  fields(
    input,
    kind === "decision"
      ? ["id", "choice", "explanation"]
      : kind === "inspect"
        ? ["id", "condition"]
        : ["id"],
  );
  const r = s.returns.find((t) => t.id === input.id);
  ensure(r, "scope");
  const order = orderFor(s, r.order);
  if (kind === "inTransit") {
    ensure(r.status === "open" && s.at < holdDeadline(r.openedAt), "stage");
    r.status = "transit";
  } else if (kind === "receive") {
    ensure(
      r.status === "transit" ||
        (r.status === "open" && s.at < holdDeadline(r.openedAt)),
      "stage",
    );
    r.receivedAt = s.at;
    r.status = "received";
  } else if (kind === "inspect") {
    ensure(
      r.status === "received" &&
        !r.inspected &&
        (packConditions.includes(input.condition) ||
          (input.condition === "mixed" && r.qty > 1)),
      "stage",
    );
    r.inspected = input.condition;
  } else {
    const { choice, explanation } = input;
    ensure(
      r.status === "received" &&
        r.inspected &&
        !r.decision &&
        ["refund", "repair", "replace", "decline"].includes(choice),
      "stage",
    );
    ensure(
      choice === "refund"
        ? explanation === null
        : ["damage", "missing", "mismatch", "customerRequest"].includes(
            explanation,
          ),
      "reason",
    );
    r.decision = choice;
    r.explanation = explanation;
    if (choice !== "refund") {
      // A disputed case or alternative remedy stays open for platform review.
      r.status = choice === "decline" ? "dispute" : "review";
      return;
    }
    const invoice = invoiceFor(s, r.order);
    ensure(invoice, "missingInvoice");
    const amount = r.amountCents;
    const credit = {
      id: `TEST-CR-${who(s.shop).tag}-${s.credits.length + 1}`,
      ticket: r.id,
      order: r.order,
      original: invoice.id,
      amountCents: amount,
      issuedAt: s.at,
      feeRestoredCents:
        commission(goods(order)) - commission(goods(order) - amount),
    };
    s.credits.push(credit);
    r.status = "credited";
    // A credit is not a warehouse put-away. Keep all received items in quarantine.
  }
}

export const missingSteps = [
  "contact",
  "logo",
  "bank",
  "tax",
  "returnsAddress",
];
function profile(s, kind, input) {
  if (kind === "register") {
    fields(input, ["field"]);
    ensure(
      !s.submitted &&
        missingSteps.includes(input.field) &&
        !s.registration.includes(input.field),
      "stage",
    );
    s.registration.push(input.field);
  } else if (kind === "submit") {
    fields(input, []);
    ensure(
      s.registration.length === missingSteps.length && !s.submitted,
      "incomplete",
    );
    s.submitted = true;
  } else if (kind === "preference") {
    fields(input, ["field", "value"]);
    ensure(
      Object.hasOwn(s.preferences, input.field) &&
        typeof input.value === "boolean",
      "fields",
    );
    s.preferences[input.field] = input.value;
  } else if (kind === "member") {
    fields(input, ["role", "enabled"]);
    ensure(
      ["catalogue", "warehouse", "reports"].includes(input.role) &&
        typeof input.enabled === "boolean",
      "fields",
    );
    s.team = s.team.filter((r) => r !== input.role);
    if (input.enabled) s.team.push(input.role);
  }
}
function communicate(s, kind, input) {
  if (kind === "reply") {
    fields(input, ["id", "message"]);
    const item = s.messages.find((m) => m.id === input.id);
    ensure(item?.state === "waitingSeller", "stage");
    const answer = caseMessage(input.message);
    ensure(answer && input.message === answer, "contactBlocked");
    item.answer = answer;
    item.state = "waitingPlatform";
  } else {
    fields(input, ["topic", "message"]);
    const answer = caseMessage(input.message);
    ensure(answer && input.message === answer, "contactBlocked");
    ensure(
      ["delivery", "billing", "catalogue"].includes(input.topic),
      "fields",
    );
    s.messages.unshift({
      id: "QS-" + who(s.shop).tag + "-" + (s.messages.length + 1),
      channel: "merchant",
      state: "waitingPlatform",
      order: null,
      topic: input.topic,
      answer,
      due: null,
    });
  }
}
function propose(s, input, kind) {
  fields(input, ["sku", "cents"]);
  const p = s.products.find((p) => p.sku === input.sku);
  ensure(p?.state === "live" && p.approved, "needsReview");
  ensure(
    whole(input.cents, 1, kind === "promotion" ? p.priceCents - 1 : 100000),
    "price",
  );
  const list = kind === "promotion" ? s.proposals : s.plans;
  const before = list.findIndex((n) => n.sku === input.sku);
  if (before !== -1) list.splice(before, 1);
  list.push({ ...input, previous: p.priceCents });
}
const actions = {
  edit: updateOffer,
  create: createOffer,
  submitDraft(s, p) {
    fields(p, ["sku", "safety"]);
    const item = s.products.find((item) => item.sku === p.sku);
    ensure(item?.state === "draft" && !item.approved, "needsReview");
    ensure(p.safety === true, "safety");
    item.complete = true;
    item.state = "review";
  },
  import(s, p) {
    fields(p, p && Object.hasOwn(p, "mode") ? ["csv", "mode"] : ["csv"]);
    applyBatch(s, p.csv, p.mode);
  },
  undo(s, p) {
    fields(p, []);
    undoBatch(s);
  },
  checkPack(s, payload) {
    const row = planCheck(s, payload);
    s.checks.push({ ...row, checkedAt: s.at });
  },
  simulateProof: recordProof,
  issue,
  openReturn,
  consent(s, p) {
    fields(p, ["delegated"]);
    ensure(typeof p.delegated === "boolean", "fields");
    s.delegated = p.delegated;
  },
  request(s, p) {
    fields(p, ["id"]);
    const o = orderFor(s, p.id);
    ensure(o && !o.request && !invoiceFor(s, p.id), "invoiceExists");
    o.request = true;
  },
};
export function command(s, kind, payload = {}, at = s.at) {
  return {
    shop: s.shop,
    company: s.company,
    revision: s.eventLog.length,
    kind,
    payload: structuredClone(payload),
    at,
  };
}
/** A stale workspace or a changed batch cannot apply updates to a later revision.
 * A rejected operation never mutates the original projection. */
export function dispatch(source, entry) {
  fields(entry, ["shop", "company", "revision", "kind", "payload", "at"]);
  const { shop, company, revision, kind, at, payload } = entry;
  ensure(
    shop === source.shop &&
      company === source.company &&
      company === who(shop).company,
    "scope",
  );
  ensure(whole(revision, 0, 500) && typeof kind === "string", "fields");
  if (
    revision < source.eventLog.length &&
    JSON.stringify(source.eventLog[revision]) === JSON.stringify(entry)
  )
    return source;
  ensure(revision === source.eventLog.length && revision < 500, "stale");
  ensure(
    Number.isSafeInteger(at) &&
      at >= source.at &&
      at <= experimentStart + 90 * day,
    "clock",
  );
  const s = structuredClone({ ...source, eventLog: [] });
  s.at = at;
  if (kind !== "undo") s.undo = null;
  if (Object.hasOwn(actions, kind)) actions[kind](s, payload);
  else if (Object.hasOwn(stages, kind)) batch(s, kind, payload);
  else if (["receive", "inspect", "decision", "inTransit"].includes(kind))
    ticketAction(s, kind, payload);
  else if (["register", "submit", "preference", "member"].includes(kind))
    profile(s, kind, payload);
  else if (["reply", "ask"].includes(kind)) communicate(s, kind, payload);
  else if (["promotion", "ad"].includes(kind)) propose(s, payload, kind);
  else throw new Error("unknown");
  s.eventLog = [...source.eventLog, structuredClone(entry)];
  return s;
}
export function saveDesk(s) {
  const text = JSON.stringify({ version: 1, shop: s.shop, events: s.eventLog });
  ensure(text.length <= 512 * 1024, "size");
  return text;
}
export function restoreDesk(shop, text) {
  ensure(typeof text === "string" && text.length <= 512 * 1024, "size");
  const saved = JSON.parse(text);
  fields(saved, ["version", "shop", "events"]);
  ensure(
    saved.version === 1 &&
      saved.shop === shop &&
      Array.isArray(saved.events) &&
      saved.events.length <= 500,
    "scope",
  );
  return saved.events.reduce((s, event) => {
    ensure(event?.revision === s.eventLog.length, "stale");
    return dispatch(s, event);
  }, createDesk(shop));
}
