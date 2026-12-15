// Static private handout. All market destinations are literal sibling files.
// No server, personal data or browser storage. Pass a directory, e.g. /tmp/review.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL(".", import.meta.url));
const app = resolve(here, "../../../../apps/marketplace");
const read = (name) => readFile(join(here, name), "utf8");
const plain = (x) =>
  x
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const digest = (x) => createHash("sha256").update(x);
const locales = JSON.parse(await read("copy.json"));
if (!process.argv[2]) throw Error("Supply a handout directory");
const out = resolve(process.argv[2]);
const modes = new Map([
  ["nl-NL", "Nederlands · NL"],
  ["nl-BE", "Nederlands · BE"],
  ["fr-BE", "Français · BE"],
  ["de-DE", "Deutsch · DE"],
  ["fr-FR", "Français · FR"],
  ["en-NL", "English · NL"],
  ["ar-NL", "العربية · NL"],
]);
const svg = (
  await readFile(join(app, "src/components/commercial/shop/brand.tsx"), "utf8")
)
  .match(/<svg [^]*?<\/svg>/)[0]
  .replace('aria-hidden="true"', 'role="img" aria-label="Borvat"')
  .replace("fillRule", "fill-rule")
  .replace("var(--bv-spark)", "#ffbe21");
let css = "",
  notices = "";
for (const [name, file] of [
  ["M", "manrope"],
  ["N", "noto-sans-arabic"],
]) {
  const dir = join(app, "public/fonts/borvat");
  const bytes = await readFile(join(dir, file + ".woff2"));
  css +=
    "@font-face{font-family:" +
    name +
    ";font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64," +
    bytes.toString("base64") +
    ') format("woff2")}\n';
  notices +=
    (await readFile(join(dir, file + ".LICENSE.txt"), "utf8")) + "\n\n";
}
css += await read("style.css");
const common = Object.keys(locales.nl).sort().join();
const icons = {
  calc: '<rect x="4" y="2.5" width="16" height="19" rx="3"/><path d="M8 7h8M8 11h.2M12 11h.2M16 11h.2M8 14.5h.2M12 14.5h.2M16 14.5h.2M8 18h.2M12 18h4"/>',
  support:
    '<path d="M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-7l-6 4v-4a3 3 0 0 1-2-3V7a3 3 0 0 1 3-3Z"/><path d="M7 10.5h.2M12 10.5h.2M17 10.5h.2"/>',
  receipt:
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18M8 15l3 3 5-5"/>',
};
function chapter(mode) {
  const code = mode.slice(0, 2);
  const ar = code === "ar";
  const c = Object.fromEntries(
    Object.entries(locales[code]).map(([k, v]) => [k, plain(v)]),
  );
  if (Object.keys(c).sort().join() !== common)
    throw Error("Missing " + code + " label");
  const lang = code === "en" ? "nl" : code;
  const file = (key) => "BORVAT-" + key + (ar ? "-AR" : "") + ".html#" + mode;
  const payout = {
    nl: "Uitbetalingen",
    de: "Auszahlungen",
    fr: "Versements",
    ar: "Guide-AR",
  };
  const label = (title, url) =>
    `<a class="doc" href="${url}.pdf"><span>${title}</span> <bdi dir="ltr">PDF</bdi></a>`;
  const arrow = `<span class="arrow" aria-hidden="true">${ar ? "←" : "→"}</span>`;
  const card = (
    id,
    key,
  ) => `<a class="card" data-task="${id}" href="${file(key)}">
   <span class="image"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" aria-hidden="true">${icons[id]}</svg></span>
   <h3>${c[id]}</h3><p>${c[id + "Text"]}</p><strong>${c[id + "Go"]} ${arrow}</strong></a>`;
  const currency = (n) =>
    new Intl.NumberFormat(mode + "-u-nu-latn", {
      style: "currency",
      currency: "EUR",
    }).format(n / 100);
  return `<div data-for="${mode}" data-language="${c.locale}" data-title="${c.title}" data-badge="${c.demo}" data-licence="${c.licence}">
   <section class="hero">
    <div><span class="tag">${c.tag}</span>
    <h1>${c.title}</h1><p>${c.hero}</p>
    <a class="start" href="${file("Merchants")}/invoices">${c.go} ${arrow}</a><small>${c.instruction}</small></div>
    <div class="paper"><div class="week">${c.week}</div><h2>${c.originals}</h2>
      <div class="bars" aria-hidden="true">${"<i></i>".repeat(20)}</div>
      <div class="item"><span>${c.first}</span><b>${c.free}</b></div>
      <div class="item"><span>${c.second}</span><bdi dir="ltr">10 × ${currency(7)}</bdi></div>
      <div class="item big"><span>${c.total}</span><bdi dir="ltr">${currency(70)}</bdi></div>
    </div>
   </section>
   <h2 class="section">${c.explore}</h2>
   <div class="links">${card("calc", "Invoices")}${card("support", "Conversations")}${card("receipt", "Receipts")}</div>
   <div class="extras">
    <section class="manual"><h2>${c.pdf}</h2>
    ${label(c.desk, "BORVAT-Desk-" + lang.toUpperCase())}
    ${label(c.payout, "BORVAT-" + payout[lang])}
    ${label(c.example, "BORVAT-Invoices-" + code.toUpperCase())}
    </section>
    <section class="team"><h2>${c.team}</h2><p>${c.teamText}</p>
    <div><code dir="ltr">node start-merchants.mjs</code><a href="BORVAT-Team-Lab.zip" download>${c.download} <bdi>ZIP</bdi></a></div>
    </section>
   </div>
   <p class="notice">${c.notice}</p>
 </div>`;
}
const script = `(()=>{
 const field=document.querySelector("select");
 const root=document.documentElement;
 const render=()=>{
  const mode=field.value;
  const item=document.querySelector("template[data-mode='"+mode+"']");
  const content=item.content.cloneNode(true);
  const c=content.firstElementChild.dataset;
  document.title="BORVAT · "+c.title;
  document.querySelector("summary").textContent=c.licence;
  document.querySelector(".tag-test").textContent=c.badge;
  field.setAttribute("aria-label",c.language);
  root.lang=mode;
  root.dir=mode==="ar-NL"?"rtl":"ltr";
  document.querySelector("main").replaceChildren(content);
  document.getElementById("quick").hidden=root.dir==="rtl";
 };
 function choose(value){
   field.value=Array.from(field.options).some(o=>o.value===value)?value:document.body.dataset.entry;
   render();
 }
 function home(){choose(location.hash.slice(1))}
 field.addEventListener("change",()=>{const name=field.value; render();location.hash=name});
 window.addEventListener("hashchange",home);
 window.addEventListener("pageshow",home);
 home();
})();`;
const csp =
  "default-src 'none'; script-src 'sha256-" +
  digest(script).digest("base64") +
  "'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'";
const templates = [...modes.keys()]
  .map(
    (mode) =>
      '<template data-mode="' + mode + '">' + chapter(mode) + "</template>",
  )
  .join("\n");
const menu = [...modes]
  .map(
    ([mode, label]) =>
      '<option lang="' + mode + '" value="' + mode + '">' + label + "</option>",
  )
  .join("");
await mkdir(out, { recursive: true });
for (const entry of ["nl-NL", "ar-NL"]) {
  const ar = entry === "ar-NL";
  const content = `<!doctype html>
<html lang="${entry}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BORVAT · ${ar ? "تجربة المتجر" : "Oefenwinkel"}</title>
<style>${css}</style></head>
<body data-entry="${entry}">
<header><div class="wrap bar"><div class="brand">${svg}<span class="tag-test"></span></div>
<div class="bar-right"><a id="quick" href="#ar-NL" lang="ar">العربية</a>
<select dir="auto" aria-label="${ar ? "اللغة" : "Taal"}">${menu}</select></div></div></header>
<main class="wrap">${chapter(entry)}</main>
<footer class="wrap"><bdi dir="ltr">BORVAT · NL / BE / DE / FR · EUR · 15.12.2026</bdi><details><summary>${ar ? "تراخيص الخطوط" : "Lettertypelicenties"}</summary><pre dir="ltr" lang="en">${plain(notices)}</pre></details></footer>
${templates}<script>${script}</script>
</body></html>
`;
  const name = ar ? "START-AR.html" : "START.html";
  await writeFile(join(out, name), content);
  console.log(digest(content).digest("hex"), name);
}
