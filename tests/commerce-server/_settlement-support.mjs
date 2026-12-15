import { start } from "./_lab-support.mjs";
import { checkout } from "./_payments-support.mjs";
import { sellerOverview } from "../../packages/commerce-server/seller-settlement.mjs";
import { simulateParcel } from "../../packages/commerce-server/test-shipments.mjs";
import {
  testCapture,
  refundCredit,
} from "../../packages/commerce-server/refunds.mjs";

export async function sample(t, quantity = 1) {
  const f = start(t, 1001, 8);
  const { s, a, b, admin, buyer, provider } = f;
  let clock = Date.parse("2026-11-25T10:00:00Z");
  s.now = () => clock;
  const set = (stamp) => {
    clock = Date.parse(stamp);
  };
  const sellerId = "seller-a",
    offerId = "a2";
  const quote = await s.quote(buyer, {
    country: "NL",
    shippingMethod: "standaard",
    lines: [{ offerId, quantity }],
  });
  const { id } = s.place(buyer, {
    checkout,
    quoteId: quote.id,
    idempotencyKey: "test-order-a",
  });
  await s.reserveOrder(buyer, id);
  await testCapture(s, admin, id, provider);
  const send = (op, payload = {}, round = 1) =>
    s.executePortion(a, id, sellerId, op, payload, op, round);
  const register = (units = 1, round = 1) =>
    s.requestReturn(buyer, id, offerId, units, round);
  const ship = async (payload = {}) => {
    for (const op of ["pick", "pack", "ship"]) await send(op, payload);
  };
  const book = async () => {
    await send("invoice");
    await send("receipt");
  };
  const view = (token = a, options) => sellerOverview(s, token, options);
  const read = (...args) => view(...args).summary;
  const move = (
    i = 0,
    stages = ["collected", "transit", "out", "delivered"],
  ) => {
    const p = s.order(admin, id).portions[0];
    const parcel = p.shipments?.[i] ?? p.shipment;
    for (const [j, stage] of stages.entries())
      simulateParcel(s, admin, id, {
        sellerId,
        parcel: parcel.id,
        stage,
        version: parcel.version + j,
      });
  };
  const finish = async (round = 1) => {
    s.seeReturn(a, id, sellerId, round);
    await send("return", { lineId: "pot-pack", quantity: 1 }, round);
    await send("credit", {}, round);
    await refundCredit(s, admin, id, { sellerId, round }, provider);
    await send("refund", {}, round);
  };
  return {
    s,
    a,
    b,
    admin,
    buyer,
    provider,
    id,
    sellerId,
    offerId,
    read,
    view,
    set,
    send,
    ship,
    book,
    register,
    finish,
    move,
  };
}
