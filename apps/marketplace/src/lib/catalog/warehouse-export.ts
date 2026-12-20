import type { CatalogueClient } from "./seller-fields";
import {
  invalidReport,
  workspaces,
  workspaceKey,
  type DirectoryItem,
  type Scope,
} from "./workspace-access";
import { warehouse, registerRows, type RegisterItem, type StockFilter } from "./warehouse-register";

// Report only. Quote even numeric fields, keep identifiers as text and neutralise
// spreadsheet formulas after removing hidden formatting and line breaks.
function cell(value: string | number | null, text = false) {
  let clean = String(value ?? "")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ")
    .trim();
  if (clean && (text || /^[=+@\-＝＋＠－−]/u.test(clean))) clean = "'" + clean;
  return '"' + clean.replaceAll('"', '""') + '"';
}
const header = [
  "Bedrijf",
  "Bedrijfs-ID",
  "SKU",
  "Product",
  "GTIN",
  "Code controleren",
  "Geteld",
  "Verkoopbaar",
  "Overig",
  "Gereserveerd",
  "Vrij",
  "Tekort",
];
export async function verifiedStockCsv(
  db: CatalogueClient,
  scope: Scope,
  member: DirectoryItem,
  filter: { stock: StockFilter; q: string },
  displayed: RegisterItem[],
) {
  if (!displayed.length || member.company_id !== scope.company || member.store_id !== scope.store)
    invalidReport();
  const data = await warehouse(db, scope);
  if (!data.totals) invalidReport();
  const selection = registerRows(data.items, filter);
  if (JSON.stringify(displayed) !== JSON.stringify(selection)) invalidReport();
  const last = (await workspaces(db, scope.actor)).find(
    (x) => workspaceKey(x) === workspaceKey(member),
  );
  if (!last || JSON.stringify(last) !== JSON.stringify(member)) invalidReport();
  const rows = [header.map((key) => cell(key)).join(";")];
  const encoder = new TextEncoder();
  let length = 0;
  for (const item of selection) {
    const b = item.stock;
    const line = [
      cell(last.company_name),
      cell(last.company_id),
      cell(item.code, true),
      cell(item.title),
      cell(item.barcodes.join(" | "), true),
      cell(item.codeIssue ? "ja" : "nee"),
      cell(b?.recorded ?? null),
      cell(b?.sellable ?? null),
      cell(b?.other ?? null),
      cell(b?.reserved ?? null),
      cell(b?.free ?? null),
      cell(b?.shortage ?? null),
    ].join(";");
    length += encoder.encode(line).length + 2;
    if (length > 24 * 1024 * 1024) throw Error("export_size");
    rows.push(line);
  }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}
