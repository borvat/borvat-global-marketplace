/** Disposable four-country crash exercise. A parent seals and verifies the
 * snapshot. New processes open the restored directory with fresh role contexts.
 * The first child is deliberately stopped midway through reconciliation. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { fork } from "node:child_process";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { performance } from "node:perf_hooks";
import { existsSync } from "node:fs";
import { recoveryExercise } from "./checkpoint.mjs";
import { openLab, prepare, actors, execute, scenarios } from "./orders.mjs";
import { reconcile } from "./reconcile.mjs";
import { refundCredit } from "../../../packages/commerce-server/refunds.mjs";
const ms = (since) => Number((performance.now() - since).toFixed(2));
async function recoveryWorker(directory, interrupt) {
  const lab = openLab(directory);
  const { s, provider } = lab;
  const { admin, staff } = actors(s);
  const missing = () =>
    s.db
      .prepare(
        "SELECT count(*) AS n FROM channel_commands WHERE state='unknown'",
      )
      .get().n;
  const before = missing();
  let found = 0,
    resend = 0;
  const stop = async () => {
    resend++;
    throw Error("Unexpected second dispatch");
  };
  // No fresh instruction may substitute for rediscovering a committed effect.
  provider.refund = stop;
  for (const receiver of Object.values(s.receivers)) {
    const send = receiver.execute;
    receiver.execute = (e) =>
      ["inspect", "invoice"].includes(e.operation) ? stop() : send(e);
  }
  try {
    for (const { seller, action, key } of scenarios) {
      const { id } = s.db
        .prepare("SELECT id FROM orders WHERE external_key=?")
        .get(key);
      const token = staff.get(seller);
      if (action === "cancel") {
        assert.equal(s.order(admin, id).portions[0].state, "cancelled");
        continue;
      }
      const step = (op, round = 1, payload = {}) =>
        execute(s, token, id, seller, op, round, payload);
      const initial = missing();
      if (action === "provider-refund") {
        await refundCredit(
          s,
          admin,
          id,
          { sellerId: seller, round: 2 },
          provider,
        );
      } else {
        const response = await step(
          action,
          1,
          action === "inspect" ? { disposition: "released" } : {},
        );
        assert.equal(response.command.state, "completed");
        assert.equal(response.command.dispatches, 1);
      }
      if (missing() === initial - 1) found++;
      assert.equal(resend, 0);
      if (interrupt && found === 7) {
        // No graceful close, no active application connections in the parent.
        process.kill(process.pid, "SIGKILL");
        throw Error("Interruption failed");
      }
      const order = s.order(token, id),
        part = order.portions[0];
      assert.ok(!part.returnReview);
      if (action === "inspect") assert.equal(part.inspection, "released");
      if (action === "invoice" && part.state === "invoiced")
        assert.equal((await step("receipt")).command.state, "completed");
      if (action === "provider-refund" && part.state === "credited") {
        assert.equal(part.refund.state, "confirmed");
        assert.equal((await step("refund", 2)).command.state, "completed");
      }
      const check = s.order(token, id).portions[0].illustration;
      assert.equal(check.state, "matched");
      assert.equal(
        check.netFeeCents,
        action === "invoice" ? 400 : action === "inspect" ? 200 : 0,
      );
      assert.equal(
        check.residualCents,
        action === "invoice" ? 4095 : action === "inspect" ? 2295 : 0,
      );
    }
    assert.equal(missing(), 0);
    assert.equal(resend, 0);
    assert.equal(found, before);
    return { unknownAtStart: before, recovered: found, redispatches: resend };
  } finally {
    lab.close();
  }
}
async function restart(directory, interrupt = false) {
  const child = fork(new URL(import.meta.url), [], {
    env: {},
    execArgv: process.execArgv,
    timeout: 60000,
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  let message;
  child.once("message", (m) => (message = m));
  const exit = once(child, "exit");
  child.send({ directory, interrupt });
  const [code, signal] = await exit;
  if (interrupt) {
    assert.equal(signal, "SIGKILL");
    assert.equal(code, null);
    assert.equal(message, undefined);
    return;
  }
  assert.equal(code, 0);
  assert.ok(message);
  return message;
}
async function main() {
  const drill = recoveryExercise();
  try {
    const source = drill.empty(),
      lab = openLab(source);
    let snapshot, cut, backupMs;
    try {
      await prepare(lab);
      cut = reconcile(source);
      const start = performance.now();
      snapshot = await drill.checkpoint(source);
      backupMs = ms(start);
    } finally {
      lab.close();
    }
    // Ensure recovery cannot fall back to a live original file.
    drill.discard(source);
    assert.equal(existsSync(source), false);
    // A perfectly readable database can still have the wrong business state.
    // Preserve the combined count while swapping one unit between companies
    // in a second disposable copy. The set must fail before the shop opens.
    const unrelated = await drill.restore(snapshot.receipt, (path) => {
      assert.deepEqual(reconcile(path), cut);
      return true;
    });
    const altered = new DatabaseSync(
      join(unrelated, "simulated-warehouse.sqlite"),
    );
    try {
      altered.exec(
        "UPDATE stock SET units=CASE company WHEN 'test-a' THEN units-1 ELSE units+1 END",
      );
      assert.equal(
        altered.prepare("SELECT sum(units) AS total FROM stock").get().total,
        160,
      );
    } finally {
      altered.close();
    }
    const mixed = await drill.checkpoint(unrelated);
    drill.discard(unrelated);
    let crossCheck = false;
    await assert.rejects(
      drill.restore(mixed.receipt, (path) => {
        crossCheck = true;
        reconcile(path);
        return true;
      }),
      { code: "ERR_ASSERTION" },
    );
    assert.equal(crossCheck, true);
    const started = performance.now();
    const directory = await drill.restore(snapshot.receipt, (path) => {
      assert.deepEqual(reconcile(path), cut);
      return true;
    });
    const restoreMs = ms(started);
    await restart(directory, true);
    const second = await restart(directory);
    assert.equal(second.unknownAtStart, 17);
    const result = reconcile(directory, true);
    const elapsedMs = ms(started);
    // A second clean restart with all effects known must be a read-back only
    // for stock, documents and payment, including the final refund per shop.
    const final = await restart(directory);
    assert.equal(final.recovered, 0);
    assert.deepEqual(result, reconcile(directory, true));
    assert.equal(result.commands - cut.commands, 16);
    assert.equal(result.refundedCents, cut.refundedCents);
    assert.equal(result.stockUnits, cut.stockUnits);
    console.log(
      JSON.stringify(
        {
          status: "PASS",
          scope:
            "Synthetic three-file SQLite rehearsal. Same host. No provider, WMS, production backup, RPO or RTO claim.",
          countries: ["NL", "DE", "BE", "FR"],
          shops: 2,
          equalTotalWrongCompanyBlocked: crossCheck,
          files: 3,
          bytes: snapshot.bytes,
          backupMs,
          restoreWithChecksMs: restoreMs,
          throughForcedStopAndReconciliationMs: elapsedMs,
          cut,
          interruptedAfter: 7,
          second,
          final,
          result,
          newCommands: { receipt: 8, recordSecondRefund: 8 },
        },
        null,
        2,
      ),
    );
  } finally {
    drill.close();
  }
}
if (process.send) {
  const [{ directory, interrupt }] = await once(process, "message");
  const result = await recoveryWorker(directory, interrupt);
  process.send(result, () => process.disconnect());
} else await main();
