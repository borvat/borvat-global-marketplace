/** Offline fixture mailbox. Its bytes are saved at submission, before the shop
 * sees the notice. No SMTP, recipient profile, marketing or remote assets. */
import { createHash } from "node:crypto";
const labels = {
  nl: [
    "Ontvangstbevestiging herroeping",
    "Je herroeping is ontvangen",
    "Je hebt de aankoop van de onderstaande artikelen herroepen. Je hoeft niet op toestemming van de verkoper te wachten om dit te melden.",
    "Bevestigingsnummer",
    "Bestelling",
    "Verkoper",
    "Ontvangen op",
    "Artikel",
    "Stuks",
    "De ontvangst van de artikelen en een eventuele terugbetaling worden apart verwerkt. Bewaar deze bevestiging.",
    "Testomgeving. Dit bericht is alleen lokaal opgeslagen. Er is geen e-mail verzonden.",
  ],
  de: [
    "Widerrufsbestätigung",
    "Dein Widerruf ist eingegangen",
    "Du hast den Kauf der folgenden Artikel widerrufen. Dafür brauchst du keine Zustimmung des Verkäufers.",
    "Bestätigungsnummer",
    "Bestellung",
    "Verkäufer",
    "Eingegangen am",
    "Artikel",
    "Stück",
    "Der Wareneingang und eine mögliche Erstattung werden getrennt bearbeitet. Bewahre diese Bestätigung auf.",
    "Testumgebung. Diese Nachricht ist nur lokal gespeichert. Es wurde keine E-Mail verschickt.",
  ],
  fr: [
    "Confirmation de rétractation",
    "Nous avons reçu votre rétractation",
    "Vous avez exercé votre droit de rétractation pour les articles ci-dessous. Vous pouvez le faire sans attendre l’accord du vendeur.",
    "Numéro de confirmation",
    "Commande",
    "Vendeur",
    "Reçue le",
    "Article",
    "Unités",
    "La réception des articles et un éventuel remboursement sont traités séparément. Conservez cette confirmation.",
    "Environnement de test. Ce message est enregistré localement. Aucun e-mail n’a été envoyé.",
  ],
  en: [
    "Withdrawal confirmation",
    "We received your withdrawal",
    "You have withdrawn from the purchase of the items below. You can do this without waiting for the seller’s approval.",
    "Confirmation number",
    "Order",
    "Seller",
    "Received",
    "Item",
    "Units",
    "The physical return and any refund are handled separately. Keep this confirmation for your records.",
    "Test environment. This message is stored locally. No email was sent.",
  ],
  ar: [
    "تأكيد استلام إشعار التراجع",
    "استلمنا إشعار التراجع عن الشراء",
    "سجّلنا تراجعك عن شراء المنتجات التالية. يمكنك إرسال الإشعار دون انتظار موافقة البائع.",
    "رقم التأكيد",
    "الطلب",
    "البائع",
    "وقت الاستلام",
    "المنتج",
    "القطع",
    "تجري معالجة استلام المنتجات وأي ردّ للمبلغ بشكل منفصل. احتفظ بهذا التأكيد.",
    "بيئة تجريبية. حُفظت الرسالة محلياً ولم نرسل أي بريد إلكتروني.",
  ],
};
const eol = "\r\n";
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const clean = (s) =>
  String(s)
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .trim();
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
export const mailHash = (s) =>
  createHash("sha256").update(s, "ascii").digest("hex");
const zones = {
  NL: "Europe/Amsterdam",
  BE: "Europe/Brussels",
  DE: "Europe/Berlin",
  FR: "Europe/Paris",
};
function subject(source) {
  const parts = [];
  let chunk = "";
  for (const char of source) {
    if (Buffer.byteLength(chunk + char) > 36) {
      parts.push(chunk);
      chunk = "";
    }
    chunk += char;
  }
  parts.push(chunk);
  return parts.map((x) => "=?UTF-8?B?" + b64(x) + "?=").join(eol + " ");
}
export function renderNotice({
  id,
  orderId,
  country,
  language,
  shop,
  receivedAt,
  items,
}) {
  const [
    header,
    title,
    intro,
    reference,
    order,
    seller,
    date,
    name,
    units,
    next,
    scope,
  ] = labels[language];
  const locale = language + "-" + country;
  const zone = zones[country];
  if (!zone) throw Error("Unsupported test destination");
  const at = new Date(receivedAt);
  const local = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeStyle: "long",
    timeZone: zone,
  }).format(at);
  const iso = at.toISOString();
  const fields = [
    [reference, id],
    [order, orderId],
    [seller, clean(shop)],
    [date, local],
    ["UTC", iso],
  ];
  const rows = items.map((x) => [
    clean(x.title) + (x.variant ? " · " + clean(x.variant) : ""),
    x.skuId,
    x.units,
  ]);
  const text = [
    "BORVAT",
    scope,
    "",
    title,
    intro,
    "",
    ...fields.map(([label, value]) => label + "  " + value),
    "",
    name + " · SKU · " + units,
    ...rows.map((row) => row.join(" · ")),
    "",
    next,
  ].join(eol);
  const html = [
    '<!doctype html><html lang="' +
      locale +
      '" dir="' +
      (language === "ar" ? "rtl" : "ltr") +
      '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      escape(title) +
      "</title></head>",
    '<body style="margin:0;color:#111429;background:#f3f5fb;font:16px/1.5 Arial,sans-serif"><main style="max-width:600px;margin:auto;background:#fff">',
    '<div style="padding:16px 24px;background:#1322ae;color:white;font-size:24px;font-weight:bold">BORVAT</div>',
    '<div style="padding:20px;overflow-wrap:anywhere"><p style="font-size:13px;color:#374065">' +
      escape(scope) +
      '</p><h1 style="font-size:24px;color:#172382">' +
      escape(title) +
      "</h1><p>" +
      escape(intro) +
      "</p>",
    '<dl style="padding:14px;background:#f3f5fb">',
    ...fields.map(
      ([label, value]) =>
        '<dt style="font-size:13px;color:#374065">' +
        escape(label) +
        '</dt><dd style="margin:0 0 8px"><bdi>' +
        escape(value) +
        "</bdi></dd>",
    ),
    '</dl><table style="width:100%;text-align:start;border-collapse:collapse"><thead><tr><th scope="col" style="text-align:start">' +
      escape(name) +
      '</th><th scope="col">' +
      escape(units) +
      "</th></tr></thead><tbody>",
    ...rows.map(
      ([product, sku, count]) =>
        '<tr><td style="border-top:1px solid #dce0ec;padding:10px 0"><bdi>' +
        escape(product) +
        '</bdi><br><small dir="ltr">' +
        escape(sku) +
        '</small></td><td style="text-align:center;border-top:1px solid #dce0ec">' +
        count +
        "</td></tr>",
    ),
    "</tbody></table><p>" + escape(next) + "</p></div></main></body></html>",
  ].join(eol);
  const boundary = "borvat-" + id;
  const part = (type, value) => [
    "--" + boundary,
    "Content-Type: text/" + type + "; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    ...b64(value).match(/.{1,76}/g),
  ];
  return [
    "From: BORVAT <notice@example.test>",
    "To: <buyer@example.test>",
    "Date: " + at.toUTCString().replace("GMT", "+0000"),
    "Message-ID: <" + id + "@example.test>",
    "Subject: " + subject(header),
    "MIME-Version: 1.0",
    "Content-Language: " + locale,
    "Content-Type: multipart/alternative;",
    ' boundary="' + boundary + '"',
    "",
    ...part("plain", text),
    ...part("html", html),
    "--" + boundary + "--",
    "",
  ].join(eol);
}
