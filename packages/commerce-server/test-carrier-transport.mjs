/** Shared only by the two local, isolated carrier contracts. Authenticate
 * the raw body in its specific protocol before parsing or selecting data.
 * Caller-provided keys are copied. The verifier returns no key material. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { fail } from "./commerce-errors.mjs";

const denied = () => fail("INVALID_CARRIER_SIGNATURE", 401);
function authenticate(scope, bindings, raw, header, now) {
  const match = /^v1\.([a-f0-9]{16})\.(\d{13})\.([a-f0-9]{64})$/.exec(
    header ?? "",
  );
  if (
    !match ||
    !Number.isSafeInteger(now) ||
    !Buffer.isBuffer(raw) ||
    Math.abs(Number(match[2]) - now) > 300000
  )
    denied();
  const binding = bindings.get(match[1]);
  if (!binding) denied();
  const mac = createHmac("sha256", binding.key)
    .update(`${scope}\n${match[1]}\n${match[2]}\n`)
    .update(raw)
    .digest();
  if (!timingSafeEqual(mac, Buffer.from(match[3], "hex"))) denied();
  return { seller: binding.seller, company: binding.company };
}

export function testCarrierVerifier(s, keys, scope) {
  if (
    !["test-carrier-v1", "test-return-carrier-v1"].includes(scope) ||
    s.checkoutPolicy !== "separate" ||
    !s.testMailbox ||
    !s.testFees ||
    !Array.isArray(keys) ||
    !keys.length
  )
    fail("TEST_SCOPE_REQUIRED", 409);
  const bindings = new Map();
  for (const entry of keys) {
    const { keyId, key, seller, company } = entry ?? {};
    if (
      typeof seller !== "string" ||
      typeof company !== "string" ||
      typeof keyId !== "string" ||
      !/^[a-f0-9]{16}$/.test(keyId) ||
      !Buffer.isBuffer(key) ||
      key.length !== 32 ||
      bindings.has(keyId) ||
      [...bindings.values()].some((b) => b.key.equals(key)) ||
      !s.db
        .prepare(
          "SELECT 1 FROM sellers WHERE id=? AND company=? AND state='approved'",
        )
        .get(seller, company)
    )
      fail("INVALID_TEST_BINDING", 409);
    bindings.set(keyId, { seller, company, key: Buffer.from(key) });
  }
  return (raw, header, now) => authenticate(scope, bindings, raw, header, now);
}
