import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countries,
  marketQuery,
  readMarket,
  selectCountry,
  storeTarget,
  marketSearch,
  marketKey,
} from "../src/lib/catalog/store-market";
import { LANGUAGES } from "../../../packages/markets/index.mjs";
test("the public shop starts in Dutch. Belgium keeps a French choice and all four markets accept deliberate overrides", () => {
  assert.deepEqual(readMarket({}), { country: "NL", language: "nl", locale: "nl-NL" });
  const defaults = { NL: "nl", DE: "de", FR: "fr", BE: "nl" };
  for (const country of countries) {
    assert.equal(readMarket({ country }).language, defaults[country]);
    assert.equal(selectCountry(country, "ar").language, defaults[country]);
    for (const lang of LANGUAGES) {
      assert.deepEqual(readMarket({ country, lang }), {
        country,
        language: lang,
        locale: lang + "-" + country,
      });
    }
  }
  assert.equal(selectCountry("BE", "fr").language, "fr");
  assert.equal(selectCountry("BE", "de").language, "nl");
});
test("market navigation propagates only a single validated country and language. Invalid input cannot become a link", () => {
  assert.deepEqual(marketQuery({ country: "BE", lang: "fr", token: "test", q: "name" }), {
    country: "BE",
    lang: "fr",
  });
  for (const value of ["", 1, null, [], ["DE", "FR"], {}, ["ar"], "de\\x", "foo", "nl\n"])
    assert.deepEqual(marketQuery({ country: value, lang: value }), {});
  assert.equal(marketKey({ country: "BE", lang: "fr" }), "BE-fr");
  const raw = { country: "BE", lang: "fr", token: "absent", ref: "unused" };
  assert.deepEqual(marketSearch({ search: raw, next: () => ({ order: "low" }) }), {
    country: "BE",
    lang: "fr",
    order: "low",
  });
  assert.deepEqual(
    marketSearch({ search: raw, next: () => ({ country: "DE", lang: "de", q: "lamp" }) }),
    { country: "DE", lang: "de", q: "lamp" },
  );
  assert.deepEqual(
    marketSearch({ search: raw, next: () => ({ lang: ["fr", "ar"], country: ["BE"] }) }),
    {},
  );
  assert.deepEqual(
    marketSearch({ search: { country: "xx", lang: { token: "no" } }, next: () => ({}) }),
    {},
  );
});
test("a sign-in return stays internal, preserves its safe search, and follows the last deliberate storefront choice", () => {
  const prefs = { country: "BE" as const, lang: "fr" as const };
  for (const target of ["/", "/cart", "/orders", "/account/support", "/search", "/product/p-1"]) {
    assert.equal(storeTarget(target, prefs), target + "?country=BE&lang=fr");
    assert.equal(storeTarget(target, {}), target);
  }
  assert.equal(
    storeTarget("/search?q=bol&lang=ar#list", prefs),
    "/search?q=bol&country=BE&lang=fr#list",
  );
  for (const target of ["//another.invalid", "/auth", "https://example.test/", "/%2fscheme"]) {
    assert.equal(storeTarget(target, prefs), "/?country=BE&lang=fr");
  }
  assert.equal(
    storeTarget("/.lovable/oauth/consent?authorization_id=id", prefs),
    "/.lovable/oauth/consent?authorization_id=id",
  );
  assert.equal(storeTarget("/seller/products", prefs), "/seller/products");
});
