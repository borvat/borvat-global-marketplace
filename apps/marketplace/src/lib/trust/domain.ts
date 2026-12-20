import { evidenceTime, filled } from "../catalog/evidence";

export const TRUST_CRITERIA = [
  "identity",
  "stock",
  "shipping",
  "returns",
  "compliance_documents",
] as const;

export type TrustCriterion = (typeof TRUST_CRITERIA)[number];
export type TrustEvidenceStatus = "pending" | "verified" | "rejected" | "revoked";

export interface TrustEvidence {
  criterion: TrustCriterion;
  status: TrustEvidenceStatus;
  /** Private evidence reference (storage path / document id). Never public. */
  evidenceRef: string | null;
  /** Server/admin actor that verified. Sellers can never set this. */
  verifiedBy: string | null;
  verifiedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface TrustBadgeDecision {
  active: boolean;
  criteria: TrustCriterion[];
  missing: TrustCriterion[];
  expiresAt: string | null;
  reasons: string[];
}

export const TRUST_CRITERION_LABELS: Record<TrustCriterion, string> = {
  identity: "Identiteit gecontroleerd door BORVAT",
  stock: "Voorraadgegevens gecontroleerd",
  shipping: "Verzendproces gecontroleerd",
  returns: "Retourproces gecontroleerd",
  compliance_documents: "Nalevingsdocumenten gecontroleerd",
};

function evidenceIsCurrent(evidence: TrustEvidence, now: Date): boolean {
  if (evidence.status !== "verified") return false;
  if (!filled(evidence.verifiedBy) || !filled(evidence.evidenceRef)) return false;
  if (evidence.revokedAt !== null) return false;
  return (
    evidenceTime(evidence.verifiedAt) <= now.getTime() &&
    evidenceTime(evidence.expiresAt) > now.getTime()
  );
}

/**
 * Server-owned badge decision. The badge is active only when every
 * criterion has current, unexpired, unrevoked verified evidence.
 * Seller-supplied claims without server verification never count.
 */
export function decideTrustBadge(
  evidence: TrustEvidence[],
  now: Date = new Date(),
  revocationActive = false,
): TrustBadgeDecision {
  const reasons: string[] = [];
  const criteria: TrustCriterion[] = [];
  const missing: TrustCriterion[] = [];
  let earliestExpiry: string | null = null;

  for (const criterion of TRUST_CRITERIA) {
    const current = evidence
      .filter((item) => item.criterion === criterion)
      .find((item) => evidenceIsCurrent(item, now));
    if (!current) {
      missing.push(criterion);
      reasons.push(`criterion_not_verified:${criterion}`);
      continue;
    }
    criteria.push(criterion);
    if (
      current.expiresAt &&
      (!earliestExpiry ||
        new Date(current.expiresAt).getTime() < new Date(earliestExpiry).getTime())
    ) {
      earliestExpiry = current.expiresAt;
    }
  }

  if (revocationActive) reasons.push("badge_revoked_until_reactivation");
  return {
    active: missing.length === 0 && !revocationActive,
    criteria,
    missing,
    expiresAt: missing.length === 0 && !revocationActive ? earliestExpiry : null,
    reasons,
  };
}

export interface PublicTrustBadge {
  sellerId: string;
  commerceSellerId: string;
  active: boolean;
  criteria: TrustCriterion[];
  expiresAt: string | null;
}

/** Fail closed: anything not explicitly active and unexpired is hidden. */
export function isBadgeDisplayable(
  badge: PublicTrustBadge | null | undefined,
  now: Date = new Date(),
): badge is PublicTrustBadge {
  if (badge?.active !== true || !filled(badge.sellerId) || !filled(badge.commerceSellerId))
    return false;
  return (
    evidenceTime(badge.expiresAt) > now.getTime() &&
    Array.isArray(badge.criteria) &&
    badge.criteria.length === TRUST_CRITERIA.length &&
    TRUST_CRITERIA.every((criterion) => badge.criteria.includes(criterion))
  );
}

export type BadgeScope = { sellerId?: string; commerceSellerId?: string };
export function validBadgeScope(scope: BadgeScope) {
  return (
    (filled(scope.sellerId) || filled(scope.commerceSellerId)) &&
    (scope.sellerId === undefined || filled(scope.sellerId)) &&
    (scope.commerceSellerId === undefined || filled(scope.commerceSellerId))
  );
}
export function scopedBadge(
  badge: PublicTrustBadge | null,
  scope: BadgeScope,
  now = new Date(),
): badge is PublicTrustBadge {
  return (
    validBadgeScope(scope) &&
    isBadgeDisplayable(badge, now) &&
    (!scope.commerceSellerId || scope.commerceSellerId === badge.commerceSellerId) &&
    (!scope.sellerId || scope.sellerId === badge.sellerId)
  );
}
