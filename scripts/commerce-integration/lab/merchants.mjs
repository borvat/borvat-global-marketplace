/** Local only. Fictional shops, one inventory service with separate owners.
 * An ordinary seventh shop has an invitation. No special seller permissions. */
import assert from "node:assert/strict";
import { merchantStock } from "./merchant-stock.mjs";
import { reviewRate } from "../../../packages/commerce-server/delivery-review.mjs";
import {
  merchantReview,
  sellerOverview,
  sellerStatementPages,
} from "../../../packages/commerce-server/seller-settlement.mjs";
import { simulateParcel } from "../../../packages/commerce-server/test-shipments.mjs";
import { localCourier, localReturnCourier } from "./carrier.mjs";
import { labSale, labReservation } from "./lab-sale.mjs";
import { testCapture } from "../../../packages/commerce-server/refunds.mjs";

const extraReceipts = 90;
export function merchantCatalog(source, statementCheck = false) {
  const catalog = structuredClone(source);
  const primary = catalog.stores.find((s) => s.id === "demo-a");
  primary.name = "BORVAT Direct";
  primary.commissionFree = true; // EUR 5 net at zero fee for the exact EUR 100 scenario
  catalog.stores.find((s) => s.id === "demo-b").name = "Riet & Klei";
  const bottle = catalog.offers.find((o) => o.id === "demo-offer-25");
  Object.assign(bottle, {
    priceCents: 500,
    availabilityExample: 60 + (statementCheck ? extraReceipts : 0),
  });
  for (const [i, name] of [
    "Atelier C",
    "Haven & Huis",
    "Eikenhof",
    "Fleur Maison",
  ].entries()) {
    const id = "demo-" + String.fromCharCode(99 + i);
    catalog.stores.push({ id, companyId: "company-" + id, name });
    catalog.offers.push({
      ...bottle,
      id: "bottle-" + id,
      storeId: id,
      priceCents: 505 + i * 20,
      availabilityExample: 6 + i,
    });
  }
  return catalog;
}

const time = (day) => Date.parse(day + "T11:00:00.000Z");
const sellerId = "demo-a";
function recordArrival(store, courier, admin, id, seller, report) {
  const part = store.order(admin, id).portions[0];
  const parcel = part.shipments?.[0] ?? part.shipment;
  for (const [i, stage] of ["collected", "transit", "out"].entries()) {
    const event = {
      sellerId: seller,
      parcel: parcel.id,
      stage,
      version: i + 1,
    };
    simulateParcel(store, admin, id, event);
  }
  const handedAt = store.now();
  report?.();
  return courier.send(seller, parcel.id, "home", handedAt);
}
export async function prepareMerchants(
  { store: s, provider },
  { receiptReview = false, returnExample = null, statementCheck = false } = {},
) {
  const courier = localCourier(s);
  const returns = returnExample && localReturnCourier(s);
  let late, ticket;
  const now = s.now;
  const set = (ms) => {
    s.now = () => ms;
  };
  const transfers = [];
  const old = time("2026-11-18");
  const plan = { sellerId, country: "NL", profileId: "included" };
  const employee = s.createSession(sellerId).token,
    admin = s.createSession("admin").token;
  try {
    set(old - 1000);
    s.testInvoicing.configure(employee, {
      seller: sellerId,
      version: 0,
      route: "delegated",
      acknowledged: true,
    });
    reviewRate(s, employee, { ...plan, action: "propose", version: 0 });
    reviewRate(s, admin, { ...plan, action: "approve", version: 1 });
    // Belgium gives the customer a genuine choice between cost and arrival.
    const light = { sellerId, country: "BE", profileId: "light" };
    reviewRate(s, employee, { ...light, action: "propose", version: 0 });
    reviewRate(s, admin, { ...light, action: "approve", version: 1 });
    const options = { country: "NL", offerId: "demo-offer-25", sellerId };
    set(old);
    // Keep an old paid sale in the source history. The claim is deliberately
    // raised in December, long after that sale's separate payout observation.
    await labSale(
      s,
      provider,
      { ...options, quantity: 10, total: 5000, key: "demo-historical-bottles" },
      async ({ admin, id, guest }) => {
        set(time("2026-11-21"));
        recordArrival(s, courier, admin, id, sellerId);
        for (let i = 0; i < 20; i++) {
          set(time("2026-11-23") + i * 60000);
          await labSale(
            s,
            provider,
            {
              ...options,
              quantity: 1,
              total: 500,
              key: "demo-merchant-sale-" + i,
            },
            ({ admin, id }) => {
              set(time("2026-11-30") + (i % 7) * 86400000 + i * 60000);
              // One Sunday delivery appears in the carrier feed on Monday.
              const scan = recordArrival(
                s,
                courier,
                admin,
                id,
                sellerId,
                i === 13 ? () => set(time("2026-12-07")) : undefined,
              );
              if (i === 13) late = scan;
            },
          );
        }
        const { company } = s.order(admin, id).portions[0];
        transfers.push({
          reference: "TEST-DEC02",
          seller: sellerId,
          company,
          currency: "EUR",
          amountCents: 5000,
          at: time("2026-12-02"),
        });
        set(time("2026-12-10"));
        s.requestReturn(guest, id, options.offerId, 10);
        if (returns) ticket = returns.enroll(admin, id, { sellerId, round: 1 });
      },
    );
    // Each extra handover is on the Monday after the original Sunday.
    // A held earlier claim must still be found beyond the first page.
    if (statementCheck) {
      for (let i = 0; i < extraReceipts; i++) {
        set(time("2026-12-07") + (i + 1) * 60000);
        await labSale(
          s,
          provider,
          { ...options, quantity: 1, total: 500, key: "demo-next-week-" + i },
          ({ admin, id }) => recordArrival(s, courier, admin, id, sellerId),
        );
      }
    }
    // One dispatch task. This paid, unshipped order must never count toward
    // the Wednesday transfer, even if the shop later issues a test invoice.
    set(time("2026-12-14") - 3600000);
    const guest = s.createSession().token;
    try {
      const ready = await labReservation(s, guest, {
        ...options,
        quantity: 2,
        total: 1000,
        key: "demo-bottles-to-pack",
      });
      await testCapture(s, admin, ready.id, provider);
    } finally {
      s.logout(guest);
    }
    const anchor = Date.now();
    s.now = () => time("2026-12-14") + (Date.now() - anchor);
    const read = (token) => sellerOverview(s, token, { transfers });
    const statement = read(employee).summary;
    assert.equal(statement.upcomingCents, 5000);
    assert.equal(statement.heldCents, 5000);
    assert.equal(statement.weeks.find((w) => w.due === "2026-12-16").count, 20);
    if (statementCheck) {
      assert.equal(statement.weeks.at(-1).due, "2026-12-23");
      assert.equal(statement.weeks.at(-1).count, extraReceipts);
      assert.equal(statement.laterCents, extraReceipts * 500);
      assert.equal(statement.deliveries.length, 112);
    } else assert.equal(statement.weeks.at(-1).count, 20);
    assert.equal(
      statement.deliveries.filter(
        (d) => d.reportedAt === time("2026-12-07") && d.due === "2026-12-16",
      ).length,
      1,
    );
    assert.equal(statement.next, "2026-12-16");
    assert.equal(statement.awaitingCents, 1000);
    if (returns) {
      // The physical hand-in takes place on the 11th in both exercises.
      // Only the date the callback reaches us changes.
      const delayed = returnExample === "delayed";
      if (delayed) {
        s.now = () => time("2026-12-30") + (Date.now() - anchor);
        assert.equal(read(employee).summary.expiredCents, 5000);
      }
      const result = returns.handIn(sellerId, ticket, time("2026-12-11"));
      assert.deepEqual(result, {
        state: delayed ? "review" : "transit",
        replay: false,
      });
      const after = read(employee).summary;
      assert.equal(after.heldCents, 5000);
      assert.equal(after.creditedCents, 0);
      assert.equal(after.upcomingCents, delayed ? null : 5000);
    }
    if (receiptReview) {
      // Controlled branch for the operations rehearsal. Never take a timestamp
      // from the browser. The operator must compare the two signed observations.
      const request = courier.send(
        sellerId,
        late.parcel,
        "correction",
        time("2026-12-07") - 60000,
        late.event,
      );
      assert.equal(request.state, "review");
      assert.equal(read(employee).summary.upcomingCents, null);
    }
    return {
      scope: "test-merchant-desk-v1",
      carrier: courier.carrier,
      ...(returns && { returnCarrier: returns.port }),
      ...(statementCheck && {
        statements: sellerStatementPages(s, { transfers }),
      }),
      read,
      stock: (token) => merchantStock(s, token),
      summary: (token) => merchantReview(s, token, { transfers }),
      enabled(token) {
        const p = s.require(token);
        return (
          p.role === "seller" &&
          s.db.prepare("SELECT state FROM sellers WHERE id=?").get(p.seller)
            ?.state === "approved"
        );
      },
    };
  } catch (e) {
    s.now = now;
    throw e;
  } finally {
    s.logout(admin);
    s.logout(employee);
  }
}
