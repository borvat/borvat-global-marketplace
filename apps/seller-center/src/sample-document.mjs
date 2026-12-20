import { ensure } from "./catalog.mjs";
import { goods, orderFor, who } from "./workflows.mjs";

/** Rehearse a seller-managed attachment without accepting anyone's invoice.
 * All dynamic fields come from fixture IDs, EUR cents and integer quantities.
 * No PDF parser, preview or storage of user-provided files. */
export function samplePdf(s, id) {
  const order = orderFor(s, id);
  ensure(order && order.request, "invoiceExists");
  const { company } = who(s.shop);
  const fields = [
    "BORVAT     /     SELLER DEMO",
    "SAMPLE ONLY - NOT A VALID INVOICE",
    "Training order     " + order.id,
    "Seller profile     " + company,
    "Sample SKU         " + order.sku,
    "Packs              " + order.qty,
    "Items per pack     " + order.pack,
    "Illustration       EUR " + (goods(order) / 100).toFixed(2),
    "No payment or tax document. No customer data.",
  ];
  ensure(
    fields.every((line) => /^[a-zA-Z0-9 .\-/]+$/.test(line)),
    "fields",
  );
  const stream = `BT\n/F 15 Tf\n56 752 Td\n32 TL\n${fields.map((v) => "(" + v + ") Tj T*").join("\n")}\nET\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((data, i) => {
    const start = pdf.length;
    pdf += `${i + 1} 0 obj\n${data}\nendobj\n`;
    return String(start).padStart(10, "0") + " 00000 n \n";
  });
  const start = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
export async function matchesSample(file, s, id) {
  const expected = samplePdf(s, id);
  if (!file || file.size !== expected.byteLength) return false;
  const actual = new Uint8Array(await file.arrayBuffer());
  return (
    actual.length === expected.length &&
    expected.every((b, i) => actual[i] === b)
  );
}
