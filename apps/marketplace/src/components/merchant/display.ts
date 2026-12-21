import type { StockFilter } from "@/lib/catalog/warehouse-register";
export const digits = new Intl.NumberFormat("nl-NL");
export function when(value: string | number) {
  return new Intl.DateTimeFormat("nl-NL", {
    timeZone: "Europe/Amsterdam",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
const labels: Record<string, string> = {
  active: "Actief",
  draft: "Concept",
  inactive: "Inactief",
  archived: "Gearchiveerd",
  suspended: "Geschorst",
  closed: "Gesloten",
  paused: "Gepauzeerd",
  read_only_import: "Ingelezen",
  shadow: "Proefstand",
  not_ready: "Nog niet klaar",
  ready: "Gereed",
  published: "Gepubliceerd",
  withdrawn: "Ingetrokken",
  simple: "Enkel artikel",
  pack: "Verpakking",
  bundle: "Bundel",
  none: "Geen",
  lot: "Partij",
  serial: "Serienummer",
};
export function status(code: string | null) {
  return code && Object.hasOwn(labels, code) ? labels[code] : "Niet bevestigd";
}
export const actions = [
  ["empty", "Geen vrije voorraad", "Controleer open reserveringen en vul aan als dat nodig is."],
  ["low", "Nog 1–5 vrij", "Bekijk de aantallen per magazijn."],
  ["unknown", "Zonder voorraadsaldo", "Controleer de telling voor je het artikel aanbiedt."],
  [
    "attention",
    "Controle nodig",
    "Kijk naar tekorten, ongeldige codes of ontbrekende productkoppelingen.",
  ],
] as const;
export function queryStock(search: Record<string, unknown>): { stock?: StockFilter } {
  const match = actions.find(([id]) => id === search.stock);
  return match ? { stock: match[0] } : {};
}
