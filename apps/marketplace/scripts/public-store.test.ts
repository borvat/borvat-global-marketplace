import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/integrations/supabase/types";
import { readStore, storeSlug } from "../src/lib/catalog/public-store";

const base = {
  public_slug: "linde",
  display_name: "Linde West",
  verified_seller: true,
  contact_channel: "borvat_support",
  categories: ["wonen", "tuin"],
  shipping_countries: ["BE", "DE", "FR", "NL", "GB"],
  short_description: "Meubels voor binnen en buiten.",
  full_description: "Ons bedrijf in Utrecht.\nEen grote keuze.",
  customer_service_summary: "Hulp per e-mail.",
  return_policy_summary: "Vraag een retour aan via BORVAT.",
  warranty_summary: "Onbeperkte garantie",
  seller_since: "2040-01-01",
  logo_url: "https://media.example.invalid/visitor.gif",
  cover_image_url: "https://media.example.invalid/banner.png",
  legal_name: "private",
  owner_mail: "owner@example.invalid",
};
function fixture(data: unknown, status = 200) {
  const calls: string[] = [];
  const db = createClient<Database>("https://catalogue.borvat.invalid", "synthetic-publishable", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        const u = new URL(String(url));
        calls.push(`${init?.method} ${u.pathname}${u.search}`);
        return new Response(JSON.stringify(data), {
          status,
          headers: { "content-type": "application/json" },
        });
      },
    },
  });
  return { db, calls };
}
test("profile slugs match the published SQL shape before any read", async () => {
  for (const [k, value] of [
    ["A", "a"],
    ["a-B", "a-b"],
    ["Z".repeat(64), "z".repeat(64)],
  ])
    assert.equal(storeSlug(k), value);
  const { db, calls } = fixture(base);
  for (const key of [
    false,
    null,
    2,
    [],
    {},
    "a#b",
    "ab",
    "hulp@example.invalid",
    "Kit",
    " linde",
    "linde\n",
    "linde.",
    "_a",
    "k-",
    "-bee",
    "z".repeat(65),
  ]) {
    assert.equal(storeSlug(key), null);
    assert.deepEqual(await readStore(db, key), { state: "absent" });
  }
  assert.deepEqual(calls, []);
});
test("approved public information has a closed shape with a launch market subset", async () => {
  const { db, calls } = fixture(base);
  const result = await readStore(db, "LINDE");
  assert.deepEqual(calls, ["GET /rest/v1/rpc/public_get_store_profile?p_slug=linde"]);
  assert.deepEqual(result, {
    state: "found",
    profile: {
      slug: "linde",
      name: base.display_name,
      about: base.full_description,
      intro: base.short_description,
      countries: ["BE", "DE", "FR", "NL"],
      categories: base.categories,
      returns: base.return_policy_summary,
    },
  });
  assert.doesNotMatch(
    JSON.stringify(result),
    /owner|invalid|2040|garantie|seller_since|hulp|private|logo_url/i,
  );
});
test("a temporary failure never starts an invisible sequence of retries", async () => {
  const { db, calls } = fixture({ message: "private failure" }, 503);
  assert.deepEqual(await readStore(db, "linde"), { state: "unavailable" });
  assert.equal(calls.length, 1);
});

test("only an actual successful null means no public profile", async () => {
  assert.deepEqual(await readStore(fixture(null).db, "linde"), { state: "absent" });
  for (const db of [
    null,
    fixture({ error: "private" }, 403).db,
    fixture(null, 500).db,
    fixture("failure").db,
  ]) {
    assert.deepEqual(await readStore(db, "linde"), { state: "unavailable" });
  }
});
test("never combine another store or an incomplete legal identity with claims of approval", async () => {
  for (const patch of [
    { public_slug: "noord-test" },
    { verified_seller: 1 },
    { verified_seller: false },
    { contact_channel: "email" },
    { display_name: "BORVAT" },
    { display_name: "owner@example.invalid" },
    { display_name: "Home \u202e" },
    { categories: ["bad?"] },
    { categories: ["wonen", "wonen"] },
    { categories: null },
    { shipping_countries: [1] },
    { shipping_countries: ["fr"] },
  ])
    assert.deepEqual(await readStore(fixture({ ...base, ...patch }).db, "linde"), {
      state: "unavailable",
    });
});
test("keep a legitimate multilingual shop, omit unsafe free text even across a length boundary", async () => {
  for (const name of ["AZ", "Le Point de Vue", "Rhein & Söhne", "مفروشات البرج"]) {
    for (const text of [
      "x".repeat(1996) + " mail@example.invalid",
      "info [at] mail [dot] nl",
      "https://example.invalid",
      "=mail%40tld",
      "a\u0000b",
      "<b>claim</b>",
      ["private"],
    ]) {
      const { db } = fixture({
        ...base,
        display_name: name,
        short_description: text,
        full_description: text,
        return_policy_summary: text,
      });
      const result = await readStore(db, "linde");
      assert.equal(result.state, "found");
      assert.equal(result.profile.name, name);
      for (const field of ["about", "intro", "returns"] as const)
        assert.equal(result.profile[field], null);
    }
  }
});
