import assert from "node:assert/strict";
import { test } from "node:test";
import { publishedFixture, longSlug } from "./fixture.mjs";

test("the reviewed public reader requires a published profile under an approved company", async (t) => {
  const db = await publishedFixture();
  t.after(() => db.close());
  for (const role of ["anon", "authenticated"]) {
    const row = await db.read("LINDE", role);
    assert.equal(row.display_name, "Linde West");
    assert.equal(row.verified_seller, true);
    assert.equal(row.contact_channel, "borvat_support");
    assert.deepEqual(row.categories, ["wonen", "tuin"]);
    assert.deepEqual(row.shipping_countries, ["BE", "DE", "FR", "NL"]);
    assert.doesNotMatch(
      JSON.stringify(row),
      /confidential|owner@|company_id|created_by|published_by/,
    );
    // Legitimate public text fields and image URLs can still contain unsafe content.
    assert.match(row.customer_service_summary, /hulp@/);
    assert.match(row.logo_url, /visitor/);
    assert.equal((await db.read(longSlug, role)).public_slug, longSlug);
    for (const key of [longSlug + "b", "hidden", "pending", "absent"])
      assert.equal(await db.read(key, role), null);
  }
  await db.revoke();
  for (const key of ["linde", "noord-test", longSlug])
    assert.equal(await db.read(key), null);
});
