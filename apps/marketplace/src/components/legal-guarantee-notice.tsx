import { ShieldCheck } from "lucide-react";
import {
  isGaranEligible,
  LEGAL_GUARANTEE_NOTICE_NL,
  type ProducerGuaranteeEvidence,
} from "@/lib/catalog/legal-guarantee";

/**
 * Prominent harmonised EU legal guarantee notice for the product page,
 * shown before purchase. The GARAN label renders only when complete
 * producer-guarantee evidence is passed in; by default (no evidence on
 * record for the product) it is absent, with no substitute claim.
 */
export function LegalGuaranteeNotice({
  producerGuarantee,
}: {
  producerGuarantee?: ProducerGuaranteeEvidence | null;
}) {
  const garan = isGaranEligible(producerGuarantee);
  return (
    <section
      aria-label={LEGAL_GUARANTEE_NOTICE_NL.title}
      className="mb-5 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-bold">{LEGAL_GUARANTEE_NOTICE_NL.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{LEGAL_GUARANTEE_NOTICE_NL.body}</p>
          {garan && (
            <span className="mt-2 inline-block rounded-md bg-success/10 px-2 py-1 text-xs font-bold text-success">
              GARAN · Gratis producentengarantie van {producerGuarantee.durationYears} jaar op het
              hele product
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
