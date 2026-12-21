import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { nameState, recordChoice } from "../src/lib/catalog/seller-name";

const actor = "a0000000-0000-4000-8000-000000000001";
const other = "b0000000-0000-4000-8000-000000000002";
const snapshot = {
  id: actor,
  updated_at: "2026-12-01T10:06:08.321476Z",
  seller_shop_name: "Legacy",
  choice: { id: actor, revision: 0, chosen: null, eligible: true, visible: false },
};
function fixture(
  opts: { state?: unknown; user?: string; fail?: boolean; lose?: boolean; swap?: boolean } = {},
) {
  const calls: { key: string; method: string; args: unknown }[] = [];
  let user = opts.user ?? actor;
  const db = createClient<Database>("http://127.0.0.1:4148", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const u = new URL(String(url));
        assert.equal(u.origin, "http://127.0.0.1:4148");
        assert.equal(u.search, "");
        const key = u.pathname.split("/").at(-1)!;
        calls.push({
          key,
          method: init?.method ?? "",
          args: init?.body ? JSON.parse(String(init.body)) : null,
        });
        if (!u.pathname.startsWith("/rest/v1/rpc/"))
          return Response.json({ message: "private" }, { status: 403 });
        if (opts.fail) return Response.json({ message: "private" }, { status: 404 });
        if (key === "seller_name_state_v1")
          return Response.json(opts.state === undefined ? snapshot.choice : opts.state);
        if (opts.swap) user = other;
        if (key === "seller_set_public_name_v1" && !opts.lose) return Response.json(1);
        return Response.json({ message: "private" }, { status: 400 });
      },
    },
  });
  db.auth.getUser = (async () => ({
    data: { user: { id: user } },
    error: null,
  })) as typeof db.auth.getUser;
  return { db, calls };
}
test("a missing or inconsistent name service cannot be mistaken for permission or public visibility", async () => {
  const current = fixture();
  assert.deepEqual(await nameState(current.db, actor), snapshot.choice);
  for (const value of [
    null,
    { ...snapshot.choice, visible: true },
    { ...snapshot.choice, id: other },
    { ...snapshot.choice, chosen: "x@example.invalid", revision: 2 },
    { ...snapshot.choice, revision: -1 },
    { ...snapshot.choice, chosen: "Linde" },
  ]) {
    const { db } = fixture({ state: value });
    assert.equal(await nameState(db, actor), null);
  }
  const bad = fixture({ fail: true });
  assert.equal(await nameState(bad.db, actor), null);
});
test("versioned choice uses a single owner-scoped write without a direct profile update, even after a lost reply", async () => {
  for (const lose of [false, true]) {
    const { db, calls } = fixture({ lose });
    await recordChoice(db, snapshot, { seller_shop_name: "Linde" });
    assert.deepEqual(calls, [
      {
        key: "seller_set_public_name_v1",
        method: "POST",
        args: {
          p_actor: actor,
          p_seen: snapshot.updated_at,
          p_previous: "Legacy",
          p_revision: 0,
          p_display: { seller_shop_name: "Linde" },
        },
      },
    ]);
  }
});
test("identity changes stop consent, and revocation survives a lost selling role", async () => {
  const no = fixture();
  for (const profile of [
    null,
    { ...snapshot.choice, eligible: false },
    { ...snapshot.choice, id: other },
  ])
    await assert.rejects(
      recordChoice(no.db, { ...snapshot, choice: profile }, { seller_shop_name: "Linde" }),
    );
  for (const seller_shop_name of [null, "", "a@b.test", "BORVAT"])
    await assert.rejects(recordChoice(no.db, snapshot, { seller_shop_name }));
  assert.equal(no.calls.length, 0);
  const mismatch = fixture({ user: other });
  await assert.rejects(recordChoice(mismatch.db, snapshot, { seller_shop_name: "Linde" }));
  assert.equal(mismatch.calls.length, 0);
  const swap = fixture({ swap: true });
  await assert.rejects(recordChoice(swap.db, snapshot, { seller_shop_name: "Linde" }));
  assert.equal(swap.calls.length, 1);
  const remove = fixture();
  await recordChoice(
    remove.db,
    { ...snapshot, choice: { ...snapshot.choice, chosen: "Linde", eligible: false, revision: 3 } },
    { seller_shop_name: null },
  );
  assert.equal(remove.calls.length, 1);
});
