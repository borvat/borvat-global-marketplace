import { payoutExample, type Exercise } from "../../src/lib/commercial/payout-example";
import { readStock } from "../../src/lib/commercial/merchant-stock";
import { invoiceWeeks } from "../../../../packages/markets/invoice-usage.mjs";
import type { Register } from "../../src/components/commercial/operations/merchant/invoices";
import type { OperatorOffer } from "../../src/components/commercial/operations/server-offers";
import type { ServerOrder } from "../../src/lib/commercial/server-adapter";

export function exercise(index: number, settings: Exercise) {
  const projection = payoutExample(index, settings);
  const { name, code, shop, data, sales, pending, old, asOf } = projection;
  const { seller, company } = shop;
  const { price, claim, status } = settings;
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
    // Explicit, fictional issue times in this example. The connected
    // register never uses an order timestamp as issuer evidence.
    usage: invoiceWeeks({
      seller,
      company,
      asOf,
      issued:
        source === "delegated"
          ? sales
              .filter((s) => s !== pending)
              .map((s) => ({
                id: "TEST-INV-" + s.order.slice(5),
                order: s.order,
                issuedAt: s.createdAt + 3600000,
              }))
          : [],
    }),
    seller,
    company,
    version: 1,
    route: source,
    orders: [...sales].reverse().map((s) => ({
      order: s.order,
      created: s.createdAt,
      shop: name,
      route: source,
      ...(source === "delegated" && s !== pending ? { issuedAt: s.createdAt + 3600000 } : {}),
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
  return { ...projection, register, stock, offers, detail };
}
export type Example = ReturnType<typeof exercise>;
