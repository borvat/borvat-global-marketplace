import assert from "node:assert/strict";
import test from "node:test";
import { contentPolicy } from "../src/lib/content-policy";

const origin = "https://catalogue.borvat.invalid";
const allowed = (csp: string, k: string) =>
  csp
    .split("; ")
    .find((line) => line.startsWith(k + " "))
    ?.split(" ")
    .slice(1) ?? [];
test("no remote data, media or font policy for isolated builds or missing configuration", () => {
  const closed = contentPolicy(true, origin);
  for (const url of [
    undefined,
    "",
    "https://*.example",
    "http://127.0.0.1:8000",
    "http://localhost",
    "https://local/path",
    "https://a.example?b=1",
    origin + "/query",
    origin + "#x",
    origin + "/?",
    origin + "; object-src *",
    origin + " unsafe",
    origin + "\n",
    origin + "\\",
    origin + "/user/..",
    "https://user:pass@x.example",
    "data:test",
    "https://127.0.0.1",
    "https://host.example:444",
    "https://sub..example",
  ]) {
    assert.equal(contentPolicy(false, url), closed, url);
  }
  assert.deepEqual(allowed(closed, "connect-src"), ["'self'"]);
  assert.deepEqual(allowed(closed, "img-src"), ["'self'", "data:", "blob:"]);
  assert.deepEqual(allowed(closed, "media-src"), ["'self'"]);
  assert.doesNotMatch(closed, /https?:|unsafe-eval|\*/);
});
test("only the configured SDK and scoped storage paths are permitted in the default build", () => {
  const live = contentPolicy(false, origin);
  assert.equal(contentPolicy(false, origin + "/"), live);
  assert.deepEqual(allowed(live, "connect-src"), [
    "'self'",
    origin + "/auth/v1/",
    origin + "/rest/v1/",
    origin + "/storage/v1/",
  ]);
  assert.deepEqual(allowed(live, "img-src"), [
    "'self'",
    "data:",
    "blob:",
    origin + "/storage/v1/object/public/product-images/",
    origin + "/storage/v1/object/sign/product-images/",
    origin + "/storage/v1/object/sign/borvat-reels-private/",
  ]);
  assert.deepEqual(allowed(live, "media-src"), [
    "'self'",
    origin + "/storage/v1/object/sign/borvat-reels-private/",
  ]);
  for (const name of [
    "script-src",
    "style-src",
    "default-src",
    "font-src",
    "frame-ancestors",
    "base-uri",
    "form-action",
    "object-src",
  ])
    assert.deepEqual(allowed(live, name), allowed(contentPolicy(true, origin), name));
  assert.deepEqual(allowed(live, "frame-ancestors"), ["'none'"]);
  assert.deepEqual(allowed(live, "object-src"), ["'none'"]);
  assert.doesNotMatch(live, /unsafe-eval|\*/);
});
