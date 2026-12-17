import assert from "node:assert/strict";
import test from "node:test";
import {
  TRUST_CRITERIA,
  decideTrustBadge,
  isBadgeDisplayable,
  type TrustEvidence,
} from "../src/lib/trust/domain";

const now = new Date("2026-12-17T12:00:00Z");
const future = "2027-06-17T12:00:00Z";

function verified(criterion: TrustEvidence["criterion"]): TrustEvidence {
  return {
    criterion,
    status: "verified",
    evidenceRef: `private/${criterion}.pdf`,
    verifiedBy: "admin-1",
    verifiedAt: "2026-12-17T10:00:00Z",
    expiresAt: future,
    revokedAt: null,
  };
}

test("badge activates only with all five server-verified criteria", () => {
  const all = TRUST_CRITERIA.map(verified);
  const decision = decideTrustBadge(all, now);
  assert.equal(decision.active, true);
  assert.deepEqual(decision.missing, []);
  assert.equal(decision.expiresAt, future);

  const partial = decideTrustBadge(all.slice(0, 4), now);
  assert.equal(partial.active, false);
  assert.deepEqual(partial.missing, ["compliance_documents"]);
});

test("seller claims without server verification never count", () => {
  const claimed = TRUST_CRITERIA.map((criterion) => ({
    ...verified(criterion),
    verifiedBy: null,
  }));
  assert.equal(decideTrustBadge(claimed, now).active, false);
});

test("expired or revoked evidence deactivates the badge", () => {
  const expired = TRUST_CRITERIA.map(verified);
  expired[1] = { ...expired[1], expiresAt: "2026-12-01T00:00:00Z" };
  assert.equal(decideTrustBadge(expired, now).active, false);

  const revoked = TRUST_CRITERIA.map(verified);
  revoked[0] = { ...revoked[0], status: "revoked", revokedAt: "2026-12-17T11:00:00Z" };
  assert.equal(decideTrustBadge(revoked, now).active, false);
});

test("display fails closed for inactive, expired or partial badges", () => {
  const badge = {
    sellerId: "seller-a",
    commerceSellerId: "commerce-a",
    active: true,
    criteria: [...TRUST_CRITERIA],
    expiresAt: future,
  };
  assert.equal(isBadgeDisplayable(badge, now), true);
  assert.equal(isBadgeDisplayable({ ...badge, active: false }, now), false);
  assert.equal(isBadgeDisplayable({ ...badge, expiresAt: "2026-01-01T00:00:00Z" }, now), false);
  assert.equal(isBadgeDisplayable({ ...badge, criteria: ["identity"] }, now), false);
  assert.equal(isBadgeDisplayable(null, now), false);
});

test("revocation stays effective until explicit reactivation", () => {
  const all = TRUST_CRITERIA.map(verified);
  const revoked = decideTrustBadge(all, now, true);
  assert.equal(revoked.active, false);
  assert.equal(revoked.expiresAt, null);
  assert.ok(revoked.reasons.includes("badge_revoked_until_reactivation"));
  // Recompute with the same five current criteria still cannot restore it.
  assert.equal(decideTrustBadge(all, now, true).active, false);
  // Only clearing the revocation through reactivation allows activation.
  assert.equal(decideTrustBadge(all, now, false).active, true);
});
