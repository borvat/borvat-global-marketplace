/**
 * EU legal guarantee notice + GARAN label eligibility.
 *
 * From 2026-09-27 the harmonised European legal guarantee notice must be
 * shown prominently before contracting, reminding consumers that the legal
 * guarantee lasts at least two years. The GARAN label may only appear when
 * the producer offers a free durability guarantee of more than two years
 * covering the whole product, proven by evidence on record.
 *
 * Fail-closed rule: missing, partial or unproven evidence means no GARAN
 * label and no substitute wording that implies an extra guarantee.
 */

export const LEGAL_GUARANTEE_NOTICE_NL = {
  title: "Wettelijke garantie van minimaal 2 jaar",
  body: "Je hebt recht op de wettelijke garantie van minimaal twee jaar. Als dit product binnen die periode een gebrek vertoont dat al bij levering bestond, heb je recht op herstel, vervanging, prijsvermindering of ontbinding volgens de wettelijke regels.",
} as const;

export type ProducerGuaranteeEvidence = {
  /** Guarantee duration in years; must be strictly more than 2 for GARAN. */
  durationYears: number;
  /** The producer guarantee must be free of charge. */
  freeOfCharge: boolean;
  /** The guarantee must cover the whole product, not a part of it. */
  coversWholeProduct: boolean;
  /**
   * Reference to the evidence on record (document/certificate id) proving
   * the producer guarantee. Without it the claim is unproven.
   */
  evidenceReference: string;
};

/**
 * GARAN is shown only with complete evidence: free producer guarantee,
 * longer than two years, covering the whole product, with an evidence
 * reference on record. Anything else returns false.
 */
export function isGaranEligible(
  evidence: ProducerGuaranteeEvidence | null | undefined,
): evidence is ProducerGuaranteeEvidence {
  if (!evidence) return false;
  return (
    Number.isFinite(evidence.durationYears) &&
    evidence.durationYears > 2 &&
    evidence.freeOfCharge === true &&
    evidence.coversWholeProduct === true &&
    typeof evidence.evidenceReference === "string" &&
    evidence.evidenceReference.trim().length > 0
  );
}
