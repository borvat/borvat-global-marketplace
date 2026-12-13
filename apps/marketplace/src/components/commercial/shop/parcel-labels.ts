import type { ParcelStage } from "../../../lib/commercial/server-adapter";
export const stages: Record<ParcelStage, string> = {
  announced: "Aangemeld door de winkel",
  collected: "Opgehaald door de vervoerder",
  transit: "Onderweg naar het sorteercentrum",
  delay: "Pakket vertraagd",
  resumed: "Pakket weer onderweg",
  out: "Onderweg naar jou",
  attempted: "Bezorgpoging mislukt",
  redelivery: "Opnieuw onderweg naar jou",
  delivered: "Pakket bezorgd",
};
