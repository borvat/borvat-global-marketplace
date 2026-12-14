import { checkout } from "./_payments-support.mjs";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";

export function start(t, packPrice = 5990, available = 2) {
  const seed = {
    mode: "synthetic-memory-only",
    version: "borvat.catalog.v1",
    products: [{ id: "pot", category: "Tuin", title: "Test pot", media: [] }],
    skus: [
      {
        id: "pot-single",
        productId: "pot",
        packQuantity: 1,
        variant: "M",
        references: [],
      },
      {
        id: "pot-pack",
        productId: "pot",
        packQuantity: 2,
        variant: "M",
        references: [],
      },
    ],
    stores: ["a", "b"].map((x) => ({
      id: "seller-" + x,
      companyId: "test-" + x,
      name: "Demo " + x,
    })),
    offers: ["a", "b"].flatMap((x) =>
      [1, 2].map((n) => ({
        id: x + n,
        storeId: "seller-" + x,
        skuId: n === 1 ? "pot-single" : "pot-pack",
        state: "published",
        countries: ["NL", "BE"],
        availabilityExample: available,
        priceCents: n === 1 ? 2995 : packPrice,
      })),
    ),
  };
  const lab = setupLab(seed);
  t.after(lab.close);
  const s = lab.store;
  const session = (id) => {
    const u = lab.users.find((u) => u.id === id);
    return s.login(u.email, u.password, null, "lab-user").token;
  };
  const buyer = s.createSession().token,
    admin = session("admin"),
    a = session("seller-a"),
    b = session("seller-b");
  async function place(offerId, key) {
    const quote = await s.quote(buyer, {
      country: "NL",
      lines: [{ offerId, quantity: 1 }],
    });
    const order = s.place(buyer, {
      quoteId: quote.id,
      checkout,
      idempotencyKey: key,
    });
    return s.reserveOrder(buyer, order.id);
  }
  async function ship() {
    const order = await place("a1", "lab-order");
    s.simulatePayment(admin, order.id, {
      status: "succeeded",
      eventId: "lab-event",
      reference: "SIM-LOCAL",
    });
    for (const action of ["pick", "pack", "ship"])
      await s.executePortion(a, order.id, "seller-a", action);
    return order.id;
  }
  return {
    s,
    a,
    b,
    provider: lab.provider,
    admin,
    buyer,
    place,
    ship,
    read: async (x = "a") => s.receivers["test-" + x].availability(),
  };
}
