// Bundled offline with the verified invoice formula by build.mjs.
const $ = (name) => document.getElementById(name);
const lang = $("lang");
const empty = "—";
const digits = (n) => n.toString();
const text = (name, value) => {
  $(name).textContent = value;
};
const blank = (ids) => ids.forEach((id) => text(id, empty));
const numeric = (id, places, max) => {
  const field = $(id);
  try {
    const v = decimal(field.value, places);
    if (v > max) throw new RangeError();
    field.setAttribute("aria-invalid", "false");
    return v;
  } catch {
    field.setAttribute("aria-invalid", "true");
    return null;
  }
};
const qty = (id) => numeric(id, 0, 1_000_000);
const stamp = (scope, valid) => {
  document.querySelector(scope + " .error").hidden = valid;
};
const add = (el, tag, attributes = {}, value) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (value !== undefined) node.textContent = value;
  el.append(node);
  return node;
};
const formats = {
  nl: "nl-NL",
  fr: "fr-BE",
  de: "de-DE",
  en: "en-IE",
  ar: "ar-NL-u-nu-latn",
};
const pricing = (code) => {
  const options = { style: "currency", currency: "EUR" };
  const eur = new Intl.NumberFormat(formats[code], options);
  const unit = new Intl.NumberFormat(formats[code], {
    ...options,
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
  return {
    euro: (c) => eur.format(c / 100),
    precise: (c) => unit.format(c / 10000),
    num: (c) => new Intl.NumberFormat(formats[code]).format(c),
  };
};
const names = ["w0", "w1", "w2", "w3"];
function setWeeks(values) {
  names.forEach((key, i) => ($(key).value = String(values[i])));
  update();
}
function update() {
  const { euro, precise, num } = pricing(lang.value);
  const words = copy[lang.value];
  const originals = qty("originals"),
    other = qty("other"),
    unit = numeric("unit", 4, 50000),
    fixed = numeric("fixed", 2, 10000000);
  const valid =
    originals !== null && other !== null && unit !== null && fixed !== null;
  const data = originals === null ? null : estimate({ ...initial, originals });
  const rate = (n) => (n === 0 ? words.free : euro(n));
  stamp(".week", originals !== null);
  stamp("#costs", other !== null && unit !== null && fixed !== null);
  for (const button of $("options").children)
    button.setAttribute(
      "aria-pressed",
      String(Number(button.value) === originals),
    );
  const tbody = $("rows");
  tbody.replaceChildren();
  for (const [i, tier] of invoiceScale.entries()) {
    const row = add(tbody, "tr", { "data-billed": String(!!data?.counts[i]) });
    add(
      add(row, "th", { scope: "row" }),
      "bdi",
      { dir: "ltr" },
      tier.through ? tier.from + "–" + tier.through : tier.from + "+",
    );
    add(row, "td", {}, rate(tier.rateCents));
    add(row, "td", {}, data ? num(data.counts[i]) : empty);
    add(add(row, "td"), "bdi", {}, data ? euro(data.fees[i]) : empty);
  }
  if (data) {
    text("fee", euro(data.fee));
    text("next", rate(data.next));
    text("saved", euro(data.grossSavings));
    text("repriced", euro(data.repriced));
  } else blank(["fee", "next", "saved", "repriced"]);
  const positive = $("label-net").parentElement;
  positive.removeAttribute("data-loss");
  $("danger").hidden = true;
  text("label-net", words.left);
  if (valid) {
    const v = estimate({ originals, other, unit, fixed });
    text("cost", euro(v.cost));
    text("net", euro(Math.abs(v.contribution)));
    text("label-net", v.contribution < 0 ? words.loss : words.left);
    positive.dataset.loss = String(v.contribution < 0);
    text(
      "limit",
      v.unitLimit === null
        ? originals + other
          ? words.missing
          : words.none
        : precise(v.unitLimit),
    );
    $("danger").hidden = !v.atRisk;
  } else blank(["cost", "net", "limit"]);
  const values = names.map(qty);
  const weeklyValid = values.every((n) => n !== null);
  stamp("#weeks", weeklyValid);
  const sum = (s, n) => s + n;
  const costs = weeklyValid ? fourWeeks(values, initial) : [];
  names.forEach((name, i) =>
    text(name + "-e", weeklyValid ? euro(costs[i]) : empty),
  );
  if (weeklyValid) {
    text("combined", num(values.reduce(sum, 0)));
    text("sum", euro(costs.reduce(sum, 0)));
  } else blank(["combined", "sum"]);
}
function language() {
  const code = lang.value;
  document.documentElement.lang = code;
  document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
  const words = copy[code];
  document.title = "BORVAT · " + words.title;
  for (const node of document.querySelectorAll("[data-word]"))
    node.textContent = words[node.dataset.word];
  for (const node of document.querySelectorAll("[data-name]"))
    node.setAttribute("aria-label", words[node.dataset.name]);
  const { euro } = pricing(code);
  const tbody = $("cliffs");
  tbody.replaceChildren();
  for (const tier of invoiceScale.slice(1, -1)) {
    const q = tier.through;
    const before = estimate({ ...initial, originals: q });
    const after = estimate({ ...initial, originals: q + 1 });
    const tr = add(tbody, "tr");
    const pair = (cell, a, b) => {
      add(cell, "bdi", {}, a);
      add(
        cell,
        "span",
        { "aria-hidden": "true" },
        code === "ar" ? " ← " : " → ",
      );
      add(cell, "bdi", {}, b);
    };
    pair(add(tr, "th", { scope: "row" }), digits(q), digits(q + 1));
    pair(add(tr, "td"), euro(before.fee), euro(after.fee));
    pair(add(tr, "td"), euro(before.repriced), euro(after.repriced));
  }
  names.forEach((name, i) => text(name + "-l", words.week + " " + (i + 1)));
  update();
}
function defaults() {
  $("originals").value = initial.originals;
  $("other").value = initial.other;
  $("unit").value = "0.0100";
  $("fixed").value = "1.00";
  setWeeks([10, 10, 10, 10]);
}
// Country links select a supported language only. A link can never fill in
// quantities, provider terms or a fee.
const market = [
  "nl-NL",
  "nl-BE",
  "fr-BE",
  "fr-FR",
  "de-DE",
  "en-NL",
  "ar-NL",
].find((id) => location.hash === "#" + id);
lang.value = market?.slice(0, 2) ?? document.documentElement.lang;
for (const n of [10, 20, 25, 125, 250, 1000, 1001]) {
  const button = add($("options"), "button", { type: "button", value: n }, n);
  button.addEventListener("click", () => {
    $("originals").value = String(n);
    update();
  });
}
for (const name of names) {
  const line = add($("weeks-list"), "div");
  add(line, "label", { id: name + "-l", for: name });
  add(line, "input", {
    id: name,
    dir: "ltr",
    inputmode: "numeric",
    autocomplete: "off",
    type: "text",
  });
  add(line, "bdi", { id: name + "-e" });
}
$("reset").addEventListener("click", defaults);
$("print").addEventListener("click", () => window.print());
$("peak").addEventListener("click", () => setWeeks([40, 0, 0, 0]));
$("steady").addEventListener("click", () => setWeeks([10, 10, 10, 10]));
lang.addEventListener("change", language);
for (const el of document.querySelectorAll("input"))
  el.addEventListener("input", update);
defaults();
language();
