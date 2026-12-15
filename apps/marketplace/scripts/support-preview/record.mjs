/** Build time only. Derive each audience from the service. No test accounts,
 * tokens, database data, ciphertext or addresses go into the portable file. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { paymentHarness, ORIGIN } from "../../../../tests/commerce-server/_payments-support.mjs";
import { updateCase } from "../../../../packages/commerce-server/support.mjs";
import {
  readMerchantSupport,
  postMerchantSupport,
} from "../../../../packages/commerce-server/merchant-support.mjs";
import { samples } from "./samples.mjs";

const scripts = {
  consult: [
    ["buyer", "open", "lost"],
    ["admin", "consult", "brief"],
    ["seller", "reply", "inside"],
    ["admin", "reply", "look"],
    ["buyer", "close", "thanks"],
  ],
  direct: [
    ["buyer", "open", "where"],
    ["admin", "reply", "orders"],
    ["buyer", "close", "thanks"],
  ],
  vendor: [
    ["seller", "open", "payout"],
    ["admin", "reply", "collected"],
    ["seller", "close", null],
  ],
};
function selectEvents(read, log, expected) {
  const observed = (read?.events ?? []).map((event) =>
    log.findIndex(
      (e) => e.message === event.message && e.role === event.role && e.action === event.action,
    ),
  );
  assert.deepEqual(observed, expected);
  return observed;
}
export async function recordSupport() {
  const release = [];
  const h = paymentHarness({ after: (fn) => release.push(fn) });
  try {
    const { store: s, admin, seller, guest: buyer } = h;
    s.db.exec(
      "INSERT INTO users SELECT 'b','b@example.test',salt,password,role,'seller-b',1 FROM users WHERE id='a'",
    );
    const other = s.createSession("b").token;
    const recordings = {};
    for (const [li, language] of ["nl", "de", "fr", "en", "ar"].entries()) {
      const scenario = {};
      for (const [name, steps] of Object.entries(scripts)) {
        const account = name === "vendor";
        const sale = account ? null : await h.reservedOrder(name + "-" + language);
        if (sale) {
          s.simulatePayment(admin, sale.id, {
            status: "succeeded",
            eventId: name + "-" + language,
            reference: "SIM-HELP-" + li + "-" + name,
          });
          for (const action of ["pick", "pack", "ship"])
            await s.executePortion(seller, sale.id, "seller-a", action);
          for (const token of [seller, admin, other]) {
            const order = s.order(token, sale.id);
            assert.ok(order.checkout.street);
            assert.equal(order.checkout.email, undefined);
            assert.equal(order.checkout.phone, undefined);
            assert.ok(!JSON.stringify(order).includes("buyerContact"));
          }
        }
        const commands = () => h.count("SELECT count(*) FROM channel_commands");
        const before = commands(),
          log = [],
          views = [];
        let id;
        for (const [version, [role, action, key]] of steps.entries()) {
          const message = key ? samples[key][li] : null;
          const token = { buyer, seller, admin }[role];
          log.push({ role, action, message });
          const inputs =
            action === "close" && account
              ? { action, version }
              : { action, version, message, language };
          const all = log.map((_, n) => n);
          if (account) {
            const result = postMerchantSupport(
              s,
              token,
              version === 0
                ? { ...inputs, ref: randomUUID(), topic: "settlement" }
                : { ...inputs, thread: id },
            );
            id = result.thread;
            const url = ORIGIN + "/api/commerce/merchant-support?thread=" + id;
            const read = (actor) => readMerchantSupport(s, actor, url);
            assert.throws(() => read(buyer), /FORBIDDEN/);
            assert.throws(() => read(other), /NOT_FOUND/);
            views.push({
              buyer: [],
              other: [],
              seller: selectEvents(read(seller), log, all),
              admin: selectEvents(read(admin), log, all),
            });
          } else {
            updateCase(s, token, sale.id, {
              ...inputs,
              offerId: "demo-offer-1",
              topic: name === "direct" ? "other" : "wrongItem",
            });
            const read = (actor) => s.order(actor, sale.id).cases[0];
            const shared = name === "consult" ? all.filter((n) => [1, 2].includes(n)) : [];
            views.push({
              buyer: selectEvents(
                read(buyer),
                log,
                all.filter((n) => !shared.includes(n)),
              ),
              seller: selectEvents(read(seller), log, shared),
              other: selectEvents(read(other), log, []),
              admin: selectEvents(read(admin), log, all),
            });
          }
          h.tick(60000);
        }
        assert.equal(commands(), before);
        scenario[name] = { log, views };
      }
      recordings[language] = scenario;
    }
    assert.doesNotMatch(
      JSON.stringify(recordings),
      /@|ciphertext|token|actor|passwor|\/api\/commerce|order_id|[a-f0-9]{32}/i,
    );
    return recordings;
  } finally {
    for (const fn of release.reverse()) fn();
  }
}
