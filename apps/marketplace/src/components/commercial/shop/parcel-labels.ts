import type { ParcelStage, ServerOrder } from "../../../lib/commercial/server-adapter";
export const stages: Record<ParcelStage, string> = {
  announced: "Aangemeld door de winkel",
  collected: "Opgehaald door de vervoerder",
  transit: "Onderweg naar het sorteercentrum",
  delay: "Pakket vertraagd",
  resumed: "Pakket weer onderweg",
  out: "Onderweg naar jou",
  attempted: "Bezorgpoging mislukt",
  redelivery: "Opnieuw onderweg naar jou",
  pickup: "Klaar bij het afhaalpunt",
  delivered: "Pakket bezorgd bij de klant",
};

export function shipmentStatus(portion: ServerOrder["portions"][number], operator: boolean) {
  const { state, dispatch } = portion;
  if (
    operator ||
    !dispatch ||
    ![
      "reserved",
      "picked",
      "packed",
      "partially_shipped",
      "shipped",
      "invoiced",
      "receipted",
    ].includes(state)
  )
    return state;
  const parcels = portion.shipments ?? [];
  if (parcels.some((x) => x.stage === "delay" || x.stage === "attempted"))
    return "Bezorging vraagt aandacht";
  if (!dispatch.shipped) return "In voorbereiding";
  if (dispatch.shipped !== dispatch.parcels) return "Gedeeltelijk verzonden";
  return parcels.length === dispatch.parcels && parcels.every((x) => x.stage === "delivered")
    ? "Alle pakketten bezorgd"
    : "shipped";
}
