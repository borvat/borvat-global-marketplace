/** Interactive examples only. Reuses both the service's pure projection and the
 * connected shop's strict view reader. No database or persisted personal data. */
import {
  deliveryWeek,
  holdDeadline,
  settlement,
  type ShopIdentity,
  type Sale,
} from "../../../../packages/markets/settlement.mjs";
import { readDesk, type DeskTask } from "../../src/lib/commercial/merchant-desk";
import { readStock } from "../../src/lib/commercial/merchant-stock";
import type { Register } from "../../src/components/commercial/operations/merchant/invoices";
import type { OperatorOffer } from "../../src/components/commercial/operations/server-offers";
import type { ServerOrder } from "../../src/lib/commercial/server-adapter";
export const shops = [
  "BORVAT Direct",
  "Riet & Klei",
  "Atelier C",
  "Haven & Huis",
  "Eikenhof",
  "Fleur Maison",
] as const;
export type Scenario =
  | "noTicket"
  | "open"
  | "credited"
  | "day19"
  | "day20"
  | "transit"
  | "dispute"
  | "review";
export type Exercise = {
  date: string;
  collected: boolean;
  count: number;
  deferred: number;
  price: number;
  claim: number;
  status: Scenario;
};
export function defaults(shop: number): Exercise {
  return {
    date: "2026-12-06",
    collected: true,
    count: [20, 8, 7, 5, 12, 10][shop],
    deferred: 0,
    price: [500, 2095, 505, 525, 545, 565][shop],
    claim: [5000, 2095, 505, 525, 545, 565][shop],
    status: shop === 0 ? "open" : "noTicket",
  };
}
// Midday in the trading zone, even across daylight-saving boundaries.
export function noon(date: string) {
  const utc = Date.parse(date + "T12:00Z");
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Amsterdam",
      hour: "numeric",
      hourCycle: "h23",
    }).format(utc),
  );
  return utc + (12 - hour) * 3600000;
}
function shift(day: string, n: number) {
  return noon(new Date(Date.parse(day + "T12:00Z") + n * 86400000).toISOString().slice(0, 10));
}
export function exercise(index: number, settings: Exercise) {
  const { date, collected, status, count, price, claim, deferred } = settings;
  const code = String.fromCharCode(97 + index);
  const name = shops[index];
  const shop: ShopIdentity = {
    seller: "demo-" + code,
    company: "company-demo-" + code,
    currency: "EUR",
  };
  const { seller, company } = shop;
  const arrival = collected ? noon(date) : null;
  const week = deliveryWeek(noon(date));
  // In the December comparison keep the same sale and ticket as the customer
  // handover crosses midnight. Other dates rebase the entire fictional example.
  const anchor = date >= "2026-11-30" && date <= "2026-12-13" ? "2026-12-06" : week.through;
  const createdAt = shift(anchor, -13);
  const openedAt = shift(anchor, 4);
  const deadline = holdDeadline(openedAt);
  const later = ["day19", "day20", "transit", "dispute", "review"].includes(status);
  const asOf = later ? (status === "day19" ? shift(anchor, 23) : deadline) : shift(week.due, -2);
  const order = (id: string) => "TEST-" + code.toUpperCase() + "-" + id;
  const make = (
    key: string,
    createdAt: number,
    grossCents: number,
    receivedAt: number | null,
  ): Sale => ({
    ...shop,
    createdAt,
    grossCents,
    order: order(key),
    state: "matched",
    feeCents: 0,
    parts: [
      { parcel: "BOX-" + code.toUpperCase() + "-" + key, grossCents, feeCents: 0, receivedAt },
    ],
    claims: [],
  });
  const oldAt = shift(anchor, -15);
  const old = make("1000", shift(anchor, -18), claim, oldAt);
  if (status !== "noTicket") {
    old.claims.push({
      id: "TICKET-" + code.toUpperCase(),
      amountCents: claim,
      openedAt,
      ...(status === "credited"
        ? { status: "credited", credit: "TEST-CREDIT-" + code, feeRestoredCents: 0 }
        : {
            status: ["transit", "dispute", "review"].includes(status)
              ? (status as "transit" | "dispute" | "review")
              : "open",
          }),
    });
  }
  const followingMonday = shift(week.through, 1);
  const nextWeek = deliveryWeek(followingMonday);
  const delivered = Array.from({ length: count }, (_, i) =>
    make(
      String(1001 + i),
      createdAt + i * 1000,
      price,
      collected && i >= count - deferred ? followingMonday : arrival,
    ),
  );
  if (arrival !== null && week.through === date) delivered[0].parts[0].reportedAt = followingMonday;
  const due = noon(week.due);
  const pending = make("PACK", shift(week.due, -2) - 3600000, price * 2, null);
  pending.state = "pending";
  const sales = [old, ...delivered, pending];
  const transfers = [
    {
      ...shop,
      reference: "TEST-OLDER-" + code,
      at: noon(deliveryWeek(oldAt).due),
      amountCents: claim,
    },
  ];
  const tasks: DeskTask[] = [];
  if (!["noTicket", "credited", "day20"].includes(status))
    tasks.push({
      order: old.order,
      at: new Date(openedAt).toISOString(),
      kind: status === "review" ? "check" : "return",
    });
  tasks.push({
    order: pending.order,
    at: new Date(pending.createdAt).toISOString(),
    kind: "dispatch",
  });
  const project = (at: number, events: Sale[]) =>
    readDesk(
      { name, tasks, summary: settlement({ ...shop, asOf: at, sales: events, transfers }) },
      seller,
    );
  const previous: { at: number; amountCents: number }[] = [];
  if (later) {
    // Rehearse each earlier Wednesday with the original hold still active.
    // A transfer observed in that rehearsal must not become payable again.
    const before = structuredClone(sales);
    before[0].claims[0].status = "open";
    for (const at of deferred ? [due, noon(nextWeek.due)] : [due]) {
      if (at >= asOf) continue;
      const amountCents = project(at, before).summary.upcomingCents ?? 0;
      if (amountCents > 0) {
        previous.push({ at, amountCents });
        transfers.push({
          ...shop,
          reference: "TEST-WED-" + code + "-" + previous.length,
          at,
          amountCents,
        });
      }
    }
  }
  const data = project(asOf, sales);
  const sku = "sku-prd_025",
    title = "Thermosfles 500 ml, lila";
  const offers: OperatorOffer[] = [
    {
      id: "bottle-" + code,
      sku,
      seller,
      seller_name: name,
      price,
      pack: 1,
      version: 1,
      supported: true,
      productIssue: null,
      seller_state: "approved",
      state: "published",
      info: { title, variant: "Voorbeeldvariant" },
      gtin: "02098406000050",
    },
  ];
  if (index < 2)
    offers.push({
      ...offers[0],
      id: "headphones-" + code,
      sku: "sku-prd_015",
      price: index ? 7295 : 6995,
      gtin: "02098406000067",
      info: { title: "Draadloze koptelefoon, lavendel", variant: "Voorbeeldvariant" },
    });
  const stock = readStock(
    {
      seller,
      company,
      asOf,
      items: offers.map((o) => ({
        offer: o.id,
        sku: o.sku,
        pack: o.pack,
        version: o.version,
        gtin: o.gtin,
        units: o === offers[0] ? [28, 12, 6, 7, 8, 9][index] : index ? 4 : 18,
      })),
      picks: [{ order: pending.order, parcel: 1, lines: [{ offer: offers[0].id, packs: 2 }] }],
    },
    shop,
    offers,
  );
  const source = index === 0 ? "delegated" : "seller";
  const register: Register = {
    seller,
    company,
    version: 1,
    route: source,
    orders: [...sales].reverse().map((s) => ({
      order: s.order,
      created: s.createdAt,
      shop: name,
      route: source,
      ...(s === pending
        ? {}
        : { invoice: { id: "TEST-INV-" + s.order.slice(5), totalCents: s.grossCents } }),
      ...(s === old && status === "credited"
        ? { credits: [{ id: "TEST-CR-" + s.order.slice(5), totalCents: s.grossCents }] }
        : {}),
    })),
  };
  function detail(key: string) {
    const item = sales.find((s) => s.order === key);
    if (!item) return;
    const quantity =
      item === pending
        ? 2
        : item === old && claim % price === 0 && claim / price <= 99
          ? claim / price
          : 1;
    const order: Pick<ServerOrder, "id" | "lines"> = {
      id: key,
      lines: [
        {
          offerId: offers[0].id,
          skuId: sku,
          productId: "prd_025",
          packQuantity: 1,
          sellerName: name,
          sellerId: seller,
          title,
          quantity,
          unitPriceCents: item.grossCents / quantity,
        },
      ],
    };
    return {
      item,
      order,
      document: register.orders.find((x) => x.order === key)!,
      delivery: data.summary.deliveries.find((p) => p.order === key)!,
      claim: data.summary.claims.find((p) => p.order === key),
    };
  }
  return {
    data,
    register,
    stock,
    offers,
    old,
    createdAt,
    arrival,
    week,
    due,
    openedAt,
    deadline,
    previous,
    followingMonday,
    nextWeek,
    detail,
    delivered,
  };
}
export type Example = ReturnType<typeof exercise>;
