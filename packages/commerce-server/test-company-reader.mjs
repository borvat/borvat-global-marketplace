/** Owner-only rehearsal on a fixed set of disposable stores. This module has
 * no HTTP route, shared session, persistent grant, debit or issuance method.
 * It cannot discover other stores owned by a person or establish ownership.
 */
import { statSync } from "node:fs";
import {
  companyInvoices,
  shopInvoiceCsv,
} from "../markets/company-invoices.mjs";
import { CommerceStore, canonical, hash } from "./store.mjs";
import { testCompanyOriginals } from "./test-invoicing.mjs";

const unavailable = () => ({ state: "unavailable" });
const id = (value) =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(value);
function unique(items) {
  return new Set(items).size === items.length;
}
function identity(store) {
  const info = statSync(store.db.location(), { bigint: true });
  if (!info.isFile() || info.nlink !== 1n) throw Error("TEST_STORE_REQUIRED");
  return String(info.dev) + "/" + String(info.ino);
}
function summary(week) {
  const { from, through, quantity, feeCents } = week;
  const stores = new Map(
    week.stores.map((s) => [s.store, { ...s, free: 0, feeCents: 0 }]),
  );
  for (const entry of week.originals) {
    const seller = stores.get(entry.store);
    seller.feeCents += entry.rateCents;
    if (entry.rateCents === 0) seller.free++;
  }
  return { from, through, quantity, feeCents, stores: [...stores.values()] };
}

// An operator supplies the complete trusted roster and the frozen test clock
// once, outside the read interface. Neither is selectable on a later read.
export function testCompanyReview({ company, outlets, clock }) {
  if (
    !id(company) ||
    !Array.isArray(outlets) ||
    outlets.length < 1 ||
    outlets.length > 24 ||
    typeof clock !== "function"
  )
    throw Error("TEST_ROSTER_REQUIRED");
  const roster = outlets.map(({ seller, store }) => {
    if (
      !id(seller) ||
      !(store instanceof CommerceStore) ||
      store.checkoutPolicy !== "separate" ||
      store.testMailbox?.capture !== "local-only" ||
      !store.testFees ||
      store.now !== clock
    )
      throw Error("TEST_STORE_REQUIRED");
    return { seller, store, db: store.db, key: identity(store) };
  });
  const stores = roster.map((r) => r.seller).sort();
  if (!unique(stores) || !unique(roster.map((r) => r.key)))
    throw Error("TEST_ROSTER_REQUIRED");
  // Use one stable lock order across readers. All transactions are synchronous
  // and nested. None of the observed stores can accept an intervening write.
  roster.sort((a, b) => (a.key < b.key ? -1 : 1));
  function locked(i, work) {
    if (i === roster.length) return work();
    const { store, db, key } = roster[i];
    if (
      db !== store.db ||
      db.isTransaction ||
      key !== identity(store) ||
      store.now !== clock ||
      store.checkoutPolicy !== "separate" ||
      store.testMailbox?.capture !== "local-only" ||
      !store.testFees
    )
      return unavailable();
    return store.tx(() => locked(i + 1, work));
  }
  function inspect(grants, select) {
    try {
      if (!(grants instanceof Map) || grants.size !== stores.length)
        return unavailable();
      const tokens = roster.map((r) => grants.get(r.seller));
      if (!unique(tokens) || tokens.some((value) => typeof value !== "string"))
        return unavailable();
      return locked(0, () => {
        const asOf = clock();
        const stamps = roster.map(({ store, db, seller }, i) => {
          const who = store.require(tokens[i], "seller");
          if (who.seller !== seller || !who.user)
            throw Error("TEST_STORE_REQUIRED");
          const check = db.prepare("select total_changes() n");
          const { n } = check.get();
          return () =>
            check.get().n === n &&
            store.require(tokens[i], "seller").user === who.user;
        });
        const registers = roster.map(({ store, seller }, i) =>
          testCompanyOriginals(store, tokens[i], company, seller, asOf),
        );
        const projection = companyInvoices({
          company,
          stores,
          asOf,
          registers,
        });
        if (
          projection.state !== "ready" ||
          !stamps.every((check) => check()) ||
          clock() !== asOf
        )
          return unavailable();
        // Keep document and order IDs out of the overview. A changed set
        // invalidates downloads, even if quantities and prices did not change.
        const revision = hash(canonical({ asOf, company, stores, registers }));
        return select({ weeks: projection.weeks, revision, asOf });
      });
    } catch {
      // Do not identify which store, session or document was missing.
      return unavailable();
    }
  }
  return Object.freeze({
    review(grants) {
      if (arguments.length !== 1) return unavailable();
      return inspect(grants, ({ weeks, revision, asOf }) => ({
        state: "ready",
        simulation: true,
        company,
        asOf,
        revision,
        weeks: weeks.map(summary),
      }));
    },
    exportShop(grants, request) {
      if (
        arguments.length !== 2 ||
        !request ||
        Object.keys(request).sort().join(",") !== "revision,store,week" ||
        !stores.includes(request.store)
      )
        return unavailable();
      return inspect(grants, ({ weeks, revision }) => {
        if (revision !== request.revision) return unavailable();
        const week = weeks.find((entry) => entry.from === request.week);
        const csv = week && shopInvoiceCsv(week, request.store);
        return csv ? { state: "ready", simulation: true, csv } : unavailable();
      });
    },
  });
}
