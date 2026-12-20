import type { Translate } from "../components/intake-language";
import type { entityTypes } from "./seller-intake";
export function entityNames(t: Translate) {
  const entities: Record<(typeof entityTypes)[number], string> = {
    sole_trader: t("Eenmanszaak", "Einzelunternehmen", "Entreprise individuelle", "Sole trader"),
    partnership: t(
      "Personenvennootschap",
      "Personengesellschaft",
      "Société de personnes",
      "Partnership",
    ),
    private_limited: t(
      "Besloten vennootschap",
      "Gesellschaft mit beschränkter Haftung",
      "Société à responsabilité limitée",
      "Private limited company",
    ),
    public_limited: t(
      "Naamloze vennootschap",
      "Aktiengesellschaft",
      "Société anonyme",
      "Public limited company",
    ),
    cooperative: t("Coöperatie", "Genossenschaft", "Coopérative", "Cooperative"),
    foundation: t("Stichting", "Stiftung", "Fondation", "Foundation"),
    association: t("Vereniging", "Verein", "Association", "Association"),
    branch: t("Bijkantoor", "Niederlassung", "Succursale", "Branch"),
    other: t("Anders", "Andere", "Autre", "Other"),
  };
  return entities;
}
