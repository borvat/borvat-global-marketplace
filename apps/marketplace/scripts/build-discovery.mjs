/** Owner report. It deliberately contains no merchant-feed file, account
 * information, external image URLs, claims of approval or submission code. */
import assert from "node:assert/strict";
import { register } from "tsx/esm/api";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const app = fileURLToPath(new URL("../", import.meta.url));
const unregister = register();
const { createCommercialDemoAdapter } = await import("../src/lib/commercial/demo-adapter.ts");
const { reviewDiscovery, launchViews } = await import("../src/lib/commercial/discovery-review.ts");
const { catalogText } = await import("../src/lib/commercial/catalog-locale.ts");
const { onePack } = await import("../src/lib/commercial/one-pack.ts");
unregister();
const seed = createCommercialDemoAdapter().getServerSnapshot();
const views = launchViews.map((view) => {
  const review = reviewDiscovery(seed, view);
  assert.equal(review.submissionEnabled, false);
  assert.equal(review.counts.previews, 0);
  assert.equal(review.counts.exported, 0);
  const rows = review.rows.map((row) => {
    const offer = seed.offers.find((o) => o.id === row.offerId);
    const price = onePack(offer, view.country, null);
    const state = row.holds.includes("UNPUBLISHED")
      ? "review"
      : row.holds.includes("NO_STOCK")
        ? "sold"
        : price
          ? "shown"
          : "hidden";
    return {
      title: row.title,
      seller: catalogText(offer.sellerName, view.language),
      id: offer.id,
      sku: offer.skuId,
      state,
      item: price ? offer.priceCents : null,
      delivery: price?.shippingCents ?? null,
      total: price?.totalCents ?? null,
    };
  });
  const published = new Set(
    review.rows.filter((o) => !o.holds.includes("UNPUBLISHED")).map((o) => o.productId),
  );
  return { ...view, products: published.size, rows };
});
const out = join(app, "dist");
mkdirSync(out, { recursive: true });
function ownerPage(views) {
  const get = (id) => document.getElementById(id);
  const money = (cents) =>
    cents === null
      ? "—"
      : new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);
  const states = {
    shown: "متاح للتجربة",
    sold: "نفد المخزون",
    review: "قيد المراجعة",
    hidden: "غير متاح هنا",
  };
  const render = () => {
    const view = views[Number(get("market").value)];
    const state = get("filter").value,
      q = get("query").value.trim().toLowerCase();
    get("published").textContent = view.products;
    get("available").textContent = view.rows.filter((r) => r.state === "shown").length;
    const displayed = view.rows.filter(
      (r) =>
        (!state || state === r.state) &&
        (!q || [r.title, r.seller, r.sku, r.id].some((value) => value.toLowerCase().includes(q))),
    );
    const rows = get("rows");
    rows.replaceChildren();
    for (const row of displayed) {
      const tr = document.createElement("tr");
      for (const [key, value] of [
        ["title", row.title],
        ["seller", row.seller],
        ["state", states[row.state]],
        ["price", money(row.item)],
        ["cost", money(row.delivery)],
        ["total", money(row.total)],
      ]) {
        const cell = document.createElement("td");
        const text = document.createElement("span");
        text.textContent = value;
        if (key !== "state") text.dir = "ltr";
        if (key === "state") text.className = row.state;
        if (key === "title" || key === "seller") {
          text.lang = view.language;
          const code = document.createElement("small");
          code.dir = "ltr";
          code.textContent = key === "title" ? row.sku : row.id;
          cell.append(text, code);
        } else cell.append(text);
        tr.append(cell);
      }
      rows.append(tr);
    }
    get("count").textContent = "العروض المطابقة " + displayed.length + " من " + view.rows.length;
    get("none").hidden = displayed.length !== 0;
  };
  for (const key of ["market", "filter", "query"]) get(key).addEventListener("input", render);
  render();
}
const script =
  "(" + ownerPage.toString() + ")(" + JSON.stringify(views).replaceAll("<", "\\u003c") + ")";
const sha = createHash("sha256").update(script).digest("base64");
const read = (name) => readFileSync(join(app, "public/fonts/borvat", name));
const escape = (text) =>
  text.toString().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const html = `<!doctype html><html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${sha}'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex,nofollow"><title>بورفات · ظهور المنتجات في البحث</title>
<style>@font-face{font-family:BV;src:url(data:font/woff2;base64,${read("noto-sans-arabic.woff2").toString("base64")});font-weight:100 900;font-display:swap;unicode-range:U+0600-06ff,U+0750-077f,U+08a0-08ff,U+fb50-fdff,U+fe70-feff}
*{box-sizing:border-box}body{margin:0;background:#f6f8fc;color:#15183e;font:500 16px/1.8 BV,Arial,sans-serif}
header{background:#101bb1;color:white;padding:25px 0 52px}header b{color:#ffdd49;letter-spacing:1.6px;font-size:20px}
header div,main{max-width:1130px;margin:auto;padding-inline:24px}header p{max-width:69ch;margin:5px 0}
h1{font-size:clamp(23px,3vw,32px);line-height:1.4;margin:12px 0}h2{font-size:20px;line-height:1.5;margin:0 0 10px}
main{margin-top:-25px;margin-bottom:50px}section{border:1px solid #dfe4ee;background:white;border-radius:16px;padding:24px;margin-bottom:18px}
.nums{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:center}.nums strong{font:800 36px Arial;display:block;color:#101bb1;margin-bottom:6px}
.nums div+div{border-inline-start:1px solid #dfe4ee}.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px}p{margin:4px 0 12px}
.grid p:last-child{margin:0}label{font-weight:700;font-size:14px}input,select{display:block;width:100%;font:inherit;font-weight:500;min-height:44px;background:white;color:inherit;padding:5px 9px;border:1px solid #8a94b1;border-radius:8px}
.filters{display:grid;grid-template-columns:1fr 1fr 1.3fr;gap:15px;margin-block:18px}
:focus-visible{outline:3px solid #142cff;outline-offset:3px}
.table{overflow:auto;max-height:560px}table{width:100%;min-width:860px;border-collapse:collapse;font-size:14px}
th,td{text-align:start;padding:13px;border-bottom:1px solid #e8ebf3}th{position:sticky;top:0;background:#edf3ff}td:first-child,td:last-child{font-weight:700}td small{display:block;color:#565e74}
td:not(:first-child){white-space:nowrap}td span[dir=ltr]{display:inline-block}td .shown{color:#006240}td .review,td .sold{color:#893805}#count,details{font-size:14px;color:#434c61}
summary{cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;direction:ltr}
@media(max-width:720px){main,header div{padding-inline:13px}section{padding:16px}.filters,.grid{grid-template-columns:1fr;gap:14px}.nums{font-size:13px;gap:4px;padding-inline:7px}.nums strong{font-size:25px}}
</style></head>
<body><header><div><b dir="ltr">BORVAT ✦</b><h1>كيف تظهر منتجاتنا للمشتري؟</h1>
<p>مراجعة داخلية للمتجر التجريبي بتاريخ ١٥ ديسمبر ٢٠٢٦. يعمل البحث في المتجر وفي المهارة المحلية. لا توجد تغذية منشورة لمحرك بحث أو لمساعد خارجي.</p></div></header>
<main><section class="nums" aria-label="ملخّص النتائج">
<div><strong id="published"></strong>منتج في المتجر التجريبي</div><div><strong id="available"></strong>عرض متاح للمساعد</div><div><strong>0</strong>عروض مرسلة للخارج</div></section>
<section class="grid"><div><h2>إذا اختار المشتري مهارتنا</h2><p>يبحث عن منتج أو يقارن بائعين بالسعر مع التوصيل. كل اقتراح يحدّد العرض والعبوة والبائع. قرار الشراء يبقى للمشتري.</p>
<p>يحتاج تشغيل المهارة إلى برنامج متوافق. تسجيل الدخول اختياري ومنفصل عن البحث.</p></div>
<div><h2>إذا بحث من دون المهارة</h2><p>الأولوية لصفحات عامة موثوقة ومطابقة للمخزون، ثم إعداد حساب سوق متعدد البائعين في Google Merchant Center. الأسواق الأربعة مدعومة باليورو، وفرنسا ضمن النطاق الأوروبي فقط.</p>
<p>التغذية القياسية من OpenAI مخصصة حاليًا للولايات المتحدة. أسواقنا تحتاج لتأكيد خاص، والظهور في النتائج غير مضمون.</p></div></section>
<section><h2>تجربة السوق والسعر</h2><p>قارن مبلغ العبوة الواحدة مع الإجمالي بعد التوصيل العادي. البحث داخل هذا الجدول لا يرسل أي معلومة للخارج.</p>
<div class="filters"><label>السوق واللغة<select id="market">
<option value="0">هولندا · الهولندية</option><option value="1">بلجيكا · الهولندية</option><option value="2">بلجيكا · الفرنسية</option>
<option value="3">ألمانيا · الألمانية</option><option value="4">فرنسا · الفرنسية</option></select></label>
<label>حالة العرض<select id="filter"><option value="">كل العروض</option><option value="shown">متاح للتجربة</option><option value="sold">نفد المخزون</option><option value="review">قيد المراجعة</option></select></label>
<label>ابحث باسم المنتج أو رقمه أو البائع<input type="search" dir="auto" id="query" autocomplete="off" placeholder="sku-prd_025"></label></div>
<p role="status" id="count"></p>
<div class="table" tabindex="0" role="region" aria-label="عروض التجربة">
<table><thead><tr><th>المنتج والعبوة</th><th>البائع ورقم العرض</th><th>الحالة</th><th>العبوة</th><th>التوصيل</th><th>الإجمالي</th></tr></thead><tbody id="rows"></tbody></table>
<p id="none" hidden>لا توجد نتائج مطابقة.</p></div></section>
<section><h2>شو ناقص قبل نشر أي منتج؟</h2>
<p>يحتاج كل عرض إلى اسم البائع وبلد متجره الفعلي، والعلامة التجارية، وصورة معتمدة تخصّ نفس الخيار، ورابط عام يفتح السعر والعبوة الصحيحين. نتحقّق من رقم GTIN مع مصدره إذا كان مخصّصًا للصنف، ولا نخترع رقمًا عند غيابه.</p>
<p>هذه بيانات تدريبية محفوظة داخل الملف. الصور والأسماء والأرقام التجريبية لا تُنشر. لا يفعّل الملف تسجيل دخول خارجي أو إعلانات أو مدفوعات.</p>
</section>
<details><summary>ترخيص الخط</summary><pre lang="en">${escape(read("noto-sans-arabic.LICENSE.txt"))}</pre></details>
</main><script>${script}</script></body></html>`;
writeFileSync(join(out, "BORVAT-Discovery-AR.html"), html);
console.log(
  JSON.stringify({
    profile: "internal-review",
    markets: views.map((v) => ({
      country: v.country,
      language: v.language,
      published: v.products,
      offers: v.rows.length,
      available: v.rows.filter((r) => r.state === "shown").length,
      sold: v.rows.filter((r) => r.state === "sold").length,
      unpublished: v.rows.filter((r) => r.state === "review").length,
      exported: 0,
    })),
    sha256: createHash("sha256").update(html).digest("hex"),
  }),
);
