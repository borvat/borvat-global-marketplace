import assert from "node:assert/strict";
import { start } from "./_lab-support.mjs";
import { ORIGIN } from "./_payments-support.mjs";
import { installInvoiceRoutes } from "../../packages/commerce-server/test-invoicing.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";

// Exercise the real isolated route and lab command journal. Only synthetic
// orders are used. A credit belongs to the first, now off-screen order.
export async function registerFixture(t, quantity = 65) {
  const f = start(t, 5990, quantity + 5);
  const { s, a, admin, buyer, place, provider } = f;
  let time = Date.parse("2026-12-06T21:15:00Z");
  s.now = () => time;
  const book = (s.testInvoicing = installInvoiceRoutes(s));
  book.configure(a, {
    seller: "seller-a",
    route: "delegated",
    version: 0,
    acknowledged: true,
  });
  const handle = createCommerceHandler({
    store: s,
    origin: ORIGIN,
    testMerchants: { scope: "test-merchant-desk-v1" },
    payments: { provider, enableTestCapture: true },
  });
  const read = (
    token,
    body,
    path = body ? "merchant-invoice-pages" : "merchant-invoicing",
  ) =>
    handle(
      new Request(ORIGIN + "/api/commerce/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          cookie: "borvat-test=" + token,
          "content-type": "application/json",
          origin: ORIGIN,
        },
        body: body && JSON.stringify(body),
      }),
    );
  const ids = [];
  const issue = async () => {
    time += 1000;
    const { id } = await place("a1", "sim-pages-" + (ids.length + 1));
    ids.push(id);
    await testCapture(s, admin, id, provider);
    const apply = async (action, input = {}) => {
      const response = await s.executePortion(
        a,
        id,
        "seller-a",
        action,
        input,
        action,
      );
      assert.equal(response.command.state, "completed");
    };
    for (const action of ["pick", "pack", "ship", "invoice", "receipt"])
      await apply(action);
    if (ids.length === 1) {
      s.requestReturn(buyer, id, "a1", 1);
      s.seeReturn(a, id, "seller-a");
      await apply("return", { lineId: "pot-single", quantity: 1 });
      await apply("credit");
    }
  };
  for (let n = 0; n < quantity; n++) await issue();
  return {
    ...f,
    book,
    ids,
    issue,
    read,
    setTime(value) {
      time = value;
    },
  };
}
