/** Thirty-two invented purchases. The second provider return, the first
 * invoice or the stock release commits but the acknowledgement never arrives. */
import assert from "node:assert/strict";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { CommerceStore } from "../../../packages/commerce-server/store.mjs";
import { demoProduct } from "../../../packages/markets/demo-product.mjs";
import { interruptStep } from "../lab/interrupted.mjs";
export { execute } from "../lab/interrupted.mjs";
import { simulatedWarehouse } from "../lab/warehouse.mjs";
import { simulatedBank } from "../lab/bank.mjs";

export const sku = "LAB-POT-1";
const product = "pot",
  terms = {
    NL: { postalCode: "1234 AB", city: "Utrecht", phone: "0612345678" },
    DE: { postalCode: "10115", city: "Berlin", phone: "03012345678" },
    FR: { postalCode: "75001", city: "Paris", phone: "0612345678" },
    BE: { postalCode: "1000", city: "Brussel", phone: "0470123456" },
  };
const sellers = ["a", "b"].map((key) => ({
  id: "demo-" + key,
  company: "test-" + key,
  name: "Demo " + key,
}));
const stock = sellers.map(({ company }) => ({
  company,
  sku,
  pack: 1,
  units: 100,
}));
const testFees = new Map(
  sellers.map(({ id, company }) => [
    id,
    { company, version: "LAB-EUR-01", itemsBps: 1000 },
  ]),
);
export const scenarios = sellers.flatMap(({ id: seller, company }) =>
  Object.keys(terms).flatMap((country) =>
    ["invoice", "provider-refund", "inspect", "cancel"].map((action) => ({
      seller,
      company,
      country,
      action,
      key: [seller, country, action].join("-"),
    })),
  ),
);
export function openLab(dir) {
  const inventory = simulatedWarehouse(dir, stock);
  let bank, s;
  const close = () => {
    try {
      s?.close();
    } finally {
      try {
        bank?.close();
      } finally {
        inventory.close();
      }
    }
  };
  try {
    bank = simulatedBank(dir);
    s = new CommerceStore({
      path: join(dir, "orders.sqlite"),
      receivers: inventory.receivers,
      checkoutPolicy: "separate",
      testFees,
    });
    return { s, provider: bank.provider, close };
  } catch (error) {
    close();
    throw error;
  }
}
export function actors(s) {
  const admin = s.createSession("admin").token;
  const staff = new Map(
    sellers.map(({ id }) => [id, s.createSession(id).token]),
  );
  return { admin, staff };
}
export async function prepare({ s, provider }) {
  const users = [
    { id: "admin", role: "admin" },
    ...sellers.map((x) => ({ id: x.id, role: "seller", seller: x.id })),
  ].map((x) => ({
    ...x,
    email: x.id + "@example.test",
    password: randomUUID(),
  }));
  const offers = sellers.map((x) => ({
    id: "offer-" + x.id,
    product,
    sku,
    pack: 1,
    seller: x.id,
    price: 2000,
    info: {
      title: "Test pot",
      category: "Tuin",
      variant: "M",
      countries: Object.keys(terms),
    },
  }));
  s.bootstrap({ products: [demoProduct(product)], users, offers, sellers });
  const { admin, staff } = actors(s);
  for (const seller of sellers) s.approve(admin, seller.id, "approved");
  for (const { seller, company, country, action, key } of scenarios) {
    const guest = s.createSession().token,
      employee = staff.get(seller),
      offerId = "offer-" + seller;
    const quote = await s.quote(guest, {
      country,
      shippingMethod: "standaard",
      lines: [{ offerId, quantity: 2 }],
    });
    const { id, totalCents } = s.place(guest, {
      quoteId: quote.id,
      idempotencyKey: key,
      checkout: {
        firstName: "Demo",
        lastName: "Test",
        email: "sample@example.test",
        street: "Test",
        houseNumber: "12",
        addition: "",
        country,
        ...terms[country],
      },
    });
    assert.equal(totalCents, 4495);
    const reserved = await s.reserveOrder(guest, id);
    assert.equal(reserved.portions[0].state, "reserved");
    if (action === "cancel") {
      await s.cancelUnpaid(guest, id);
      assert.equal(s.order(guest, id).portions[0].state, "cancelled");
      continue;
    }
    await interruptStep({
      s,
      provider,
      admin,
      guest,
      employee,
      company,
      id,
      seller,
      offerId,
      sku,
      action,
    });
  }
}
