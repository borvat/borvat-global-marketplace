/** Payment simulator storage is deliberately separate from the shop and warehouse. */
import { privateBalances } from "./test-balances.mjs";
import { dayJournal } from "./day-journal.mjs";
import { DatabaseSync } from "node:sqlite";
import { existsSync, statSync, realpathSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { randomBytes } from "node:crypto";
import { SimulatedPaymentProvider } from "../../../packages/commerce-server/payment-provider.mjs";

export function simulatedBank(dir, { statementClock, shortfallClock } = {}) {
  if (
    !isAbsolute(dir) ||
    !existsSync(join(dir, ".borvat-synthetic-only")) ||
    statSync(dir).mode & 0o077 ||
    realpathSync(dir) !== dir
  )
    throw Error("Use a private synthetic directory");
  const db = new DatabaseSync(join(dir, "simulated-provider.sqlite"));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS simulation(scope TEXT NOT NULL, binding TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(scope,binding));`);
  // Re-register the test clock before SQLite compiles any write that
  // references the posting triggers, including after a database reopen.
  const statement = statementClock ? dayJournal(db, statementClock) : undefined;
  function records(scope) {
    const read = db.prepare(
      "SELECT value FROM simulation WHERE scope=? AND binding=?",
    );
    const save = db.prepare(
      "INSERT INTO simulation VALUES(?,?,?) ON CONFLICT(scope,binding) DO UPDATE SET value=excluded.value",
    );
    return {
      get(key) {
        const row = read.get(scope, key);
        return row ? JSON.parse(row.value) : undefined;
      },
      set(key, value) {
        save.run(scope, key, JSON.stringify(value));
      },
    };
  }
  const registry = {
    durableIdempotency: true,
    intents: records("intents"),
    keys: records("keys"),
    refunds: records("refunds"),
    transaction(fn) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = fn();
        db.exec("COMMIT");
        return result;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
  if (shortfallClock) {
    registry.testFunds = privateBalances(db, registry, shortfallClock);
  } else if (
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='bank_charges'",
      )
      .get()
  ) {
    db.close();
    throw Error("Reopen this exercise with its test balances");
  }
  return {
    ...(statement && { statement }),
    ...(registry.testFunds && { balances: registry.testFunds }),
    provider: new SimulatedPaymentProvider({
      now: statementClock,
      webhookSecret: randomBytes(32).toString("hex"),
      registry,
    }),
    close: () => db.close(),
  };
}
