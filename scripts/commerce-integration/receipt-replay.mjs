/** Exercise the real six-shop desk reader, test-only HTTP boundary and exports.
 * Only totals and clocks from a disposable fixture are printed. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  readDesk,
  merchantCSV,
} from "../../apps/marketplace/src/lib/commercial/merchant-desk.ts";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { setupLab } from "./lab/setup.mjs";
import { prepareMerchants } from "./lab/merchants.mjs";

const origin = "http://127.0.0.1:4175";
const catalog = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--import",
      "./scripts/foundation/no-external-network.mjs",
      "apps/marketplace/node_modules/tsx/dist/cli.mjs",
      "scripts/commerce-integration/lab/catalog.ts",
    ],
    {
      cwd: fileURLToPath(new URL("../../", import.meta.url)),
      encoding: "utf8",
      env: { PATH: process.env.PATH, HOME: process.env.HOME },
    },
  ),
);

async function replay(verdict) {
  const lab = setupLab(catalog, { merchantCheck: true });
  try {
    const { store, provider } = lab;
    const desk = await prepareMerchants(lab, { receiptReview: true });
    const handler = createCommerceHandler({
      origin,
      store,
      payments: { provider, enableTestCapture: true },
      testMerchants: desk,
    });
    const actor = (id) => store.createSession(id).token;
    const admin = actor("admin"),
      staff = actor("demo-a"),
      other = actor("demo-b");
    async function request(token, path, payload) {
      const response = await handler(
        new Request(origin + "/api/commerce/" + path, {
          headers: {
            origin,
            "content-type": "application/json",
            cookie: "borvat-test=" + token,
          },
          ...(payload && { method: "POST", body: JSON.stringify(payload) }),
        }),
      );
      assert.equal(response.status, 200);
      return response.json();
    }
    const report = async () =>
      readDesk(await request(staff, "merchant-desk"), "demo-a").summary;
    const queue = await request(admin, "admin");
    assert.equal(queue.testMerchantReview.rows.length, 6);
    assert.equal(queue.testReceiptReviews.items.length, 1);
    const [item] = queue.testReceiptReviews.items;
    const before = await report();
    const held = before.deliveries.filter((p) => p.receiptReview);
    assert.equal(held.length, 1);
    assert.equal(held[0].parcel, item.parcel);
    assert.equal(before.upcomingCents, null);
    assert.equal(before.heldCents, 5000);
    assert.equal(before.paidCents, 5000);
    assert.equal(before.review, 1);
    assert.match(merchantCSV(before), /,,receipt_review,500,/);
    assert.doesNotMatch(
      JSON.stringify(before),
      /corrects|signature|address|@|keyId|proposal|testReceiptReviews/i,
    );
    assert.equal(
      readDesk(await request(other, "merchant-desk"), "demo-b").summary.blocked,
      false,
    );
    const act = () =>
      request(admin, "admin/test-receipt-review", { scan: item.scan, verdict });
    assert.deepEqual(await act(), { verdict, replay: false });
    assert.deepEqual(await act(), { verdict, replay: true });
    assert.equal(
      (await request(admin, "admin")).testReceiptReviews.items.length,
      0,
    );
    const after = await report();
    const receipt = after.deliveries.find((p) => p.parcel === item.parcel);
    assert.equal(
      receipt.due,
      verdict === "approve" ? "2026-12-23" : "2026-12-16",
    );
    assert.equal(after.review, 0);
    assert.equal(after.heldCents, 5000);
    assert.equal(after.paidCents, 5000);
    assert.equal(after.awaitingCents, 1000);
    assert.equal(after.upcomingCents, verdict === "approve" ? 4500 : 5000);
    assert.equal(after.upcomingCents + after.laterCents, 5000);
    assert.equal(after.deliveries.length, 22);
    assert.equal(
      store.db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
    assert.deepEqual(store.db.prepare("PRAGMA foreign_key_check").all(), []);
    return {
      verdict,
      originalDue: item.previousDue,
      proposedDue: item.proposedDue,
      effectiveDue: receipt.due,
      heldCents: after.heldCents,
      paidCents: after.paidCents,
      upcomingCents: after.upcomingCents,
      laterCents: after.laterCents,
      unreceivedCents: after.awaitingCents,
      shops: queue.testMerchantReview.rows.length,
    };
  } finally {
    lab.close();
  }
}

console.log(
  JSON.stringify(
    {
      scope:
        "Local synthetic merchant HTTP + validated desk + CSV. No bank or carrier.",
      cases: [await replay("keep"), await replay("approve")],
    },
    null,
    2,
  ),
);
