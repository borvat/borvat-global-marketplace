import { offlineValidatorConfig } from "../portable-schema";
import {
  COUNTRIES,
  isLanguage,
  isCountry,
  type BuyerCountry,
} from "../../../../packages/markets/index.mjs";
import { shoppingDesk, shoppingInputs } from "../../src/lib/commercial/shopping-assistant";
import { giftBudget, budgetAmount } from "../../src/lib/commercial/gift-selection";
import { languages, words, type Language } from "./labels";
import { examples, names, textFor, type Example } from "./demo-copy";
import { mount, bytes } from "./demo-host";
import { selection } from "./selection";

if (!offlineValidatorConfig.jitless) throw new Error("Offline schema configuration missing.");
declare const __BORVAT_REVIEWED_SHOP__: Parameters<typeof shoppingDesk>[0];
const seed = __BORVAT_REVIEWED_SHOP__;
const desk = () => shoppingDesk(seed, seed, Date.now());
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  return item;
}

let language: Language = document.documentElement.lang === "ar" ? "ar" : "nl";
let country: BuyerCountry = "NL";
let example: Example | undefined = "headphones";
let t = textFor(language);
let shopUrl: string | undefined, unmount: (() => void) | undefined;
const form = node("form");
const prompt = node("p", "prompt");
const hint = node("div", "hint");
const card = node("div", "card");
const confirmation = node("div", "confirmation");
confirmation.setAttribute("aria-live", "polite");
hint.setAttribute("role", "status");
const term = node("input");
term.id = "term";
term.type = "search";
term.maxLength = 80;
const amount = node("input");
amount.id = "amount";
amount.inputMode = "decimal";
amount.maxLength = 10;
form.autocomplete = "off";
form.noValidate = true;
const money = (cents: number) =>
  new Intl.NumberFormat(language, {
    currency: "EUR",
    style: "currency",
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
const countryName = (c: BuyerCountry) =>
  new Intl.DisplayNames(language, { type: "region" }).of(c) ?? c;
function clear() {
  unmount?.();
  unmount = undefined;
  prompt.textContent = "";
  hint.replaceChildren();
  card.replaceChildren();
  confirmation.replaceChildren();
}
function renderSelection(align: boolean) {
  clear();
  const maxDeliveredCents = giftBudget(amount.value);
  const args = shoppingInputs.search_borvat.safeParse({
    country,
    language,
    query: term.value.trim(),
    maxDeliveredCents,
    limit: 5,
  });
  const validAmount = maxDeliveredCents !== null && maxDeliveredCents <= 99999999;
  term.setAttribute(
    "aria-invalid",
    String(!shoppingInputs.search_borvat.shape.query.safeParse(term.value.trim()).success),
  );
  amount.setAttribute("aria-invalid", String(!validAmount));
  if (!args.success || !validAmount) {
    hint.textContent = t("invalid");
    (validAmount ? term : amount).focus();
    return;
  }
  prompt.textContent = t("question")
    .replace("{c}", countryName(country))
    .replace("{p}", money(maxDeliveredCents))
    .replace("{q}", "\u2068" + args.data.query + "\u2069");
  const matches = desk().search(args.data);
  // One representative from each matching product comes before alternatives.
  const ids = [
    ...matches.results.map((o) => o.offerId),
    ...matches.results.flatMap((o) => o.matchingOfferIds.filter((id) => id !== o.offerId)),
  ];
  if (!ids.length) hint.textContent = t("noHits");
  else {
    unmount = mount(card, t("results"), {
      input: { country, language, maxDeliveredCents, offerIds: ids.slice(0, 4) },
      load: (q) => selection(desk(), q),
      fail: () => {
        confirmation.replaceChildren();
        hint.textContent = t("failed");
      },
      ready: (result) => {
        hint.replaceChildren();
        const prices = result.offers.map((o) => o.deliveredCents);
        if (!prices.length) {
          hint.textContent = t("noHits");
          return;
        }
        if (result.samePack && Math.min(...prices) < Math.max(...prices)) {
          const line = node("p", "spread", t("spread") + " ");
          line.append(node("strong", "", money(Math.max(...prices) - Math.min(...prices))));
          hint.append(line);
        }
        if (ids.length > 4) hint.append(node("p", "", t("omitted")));
        hint.append(node("p", "", t("hint")));
      },
      share: (o) => {
        confirmation.replaceChildren();
        if (!o) return;
        const row = node("div", "answer");
        row.append(node("p", "eyebrow", t("chosen")), node("h2", "", o.title));
        const pack = o.packQuantity === 1 ? null : o.packQuantity + " " + words(language)("units");
        const meta = node("p", "meta");
        for (const label of [o.variant, o.seller, pack, money(o.deliveredCents)]) {
          if (!label) continue;
          if (meta.childElementCount) meta.append(" · ");
          meta.append(node("bdi", "", label));
        }
        row.append(meta);
        shopUrl ??= URL.createObjectURL(
          new Blob([bytes("shop")], { type: "text/html;charset=utf-8" }),
        );
        const link = node("a", "go", t("open"));
        link.href = shopUrl + "#" + o.productPath;
        link.rel = "noopener noreferrer";
        link.target = "_blank";
        link.append(node("small", "", t("tab")));
        row.append(link);
        confirmation.append(row);
        row.scrollIntoView({ block: "nearest" });
      },
    });
  }
  if (align && window.matchMedia("(max-width: 860px)").matches)
    prompt.scrollIntoView({ block: "start" });
}
function picker<T extends string>(
  label: string,
  id: string,
  options: readonly T[],
  value: T,
  format: (item: T) => string,
  change: (v: string) => void,
) {
  const input = node("select");
  input.id = id;
  for (const v of options) {
    const option = node("option", "", format(v));
    option.value = v;
    if (id === "language") option.lang = v;
    option.selected = v === value;
    input.append(option);
  }
  input.onchange = () => change(input.value);
  const holder = node("label", "option", label);
  holder.append(input);
  return holder;
}
function buttons() {
  for (const b of form.querySelectorAll("button[data-preset]"))
    b.setAttribute("aria-pressed", String(example === b.getAttribute("data-preset")));
}
function choose(next: Example, align = true) {
  example = next;
  term.value = t(next);
  amount.value = budgetAmount(examples[next], language === "en" ? "." : ",");
  buttons();
  renderSelection(align);
}
function display(focusLanguage = false) {
  t = textFor(language);
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  document.title = "BORVAT Kompas · " + t("test");
  const options = find("#options");
  options.replaceChildren(
    picker(t("country"), "country", COUNTRIES, country, countryName, (v) => {
      if (isCountry(v)) {
        country = v;
        renderSelection(false);
      }
    }),
    picker(
      t("language"),
      "language",
      languages,
      language,
      (v) => names[v],
      (v) => {
        if (isLanguage(v)) {
          language = v;
          display(true);
        }
      },
    ),
  );
  const intro = find("#form");
  const presets = node("div", "presets");
  presets.setAttribute("role", "group");
  presets.setAttribute("aria-label", t("examples"));
  for (const key of Object.keys(examples) as Example[]) {
    const b = node("button", "", t(key));
    b.type = "button";
    b.dataset.preset = key;
    b.onclick = () => choose(key);
    presets.append(b);
  }
  const keywords = node("label", "field", t("term"));
  const budget = node("label", "field", t("amount") + " (€)");
  keywords.append(term);
  budget.append(amount);
  const submit = node("button", "go", t("compare"));
  submit.type = "submit";
  form.replaceChildren(presets, keywords, budget, submit);
  intro.replaceChildren(
    node("span", "tag", t("test")),
    node("h1", "", t("h1")),
    node("p", "detail", t("description")),
    form,
  );
  const chat = find("#chat");
  chat.setAttribute("aria-label", t("results"));
  chat.replaceChildren(prompt, hint, card, confirmation);
  find("footer").textContent = t("footer");
  if (example) choose(example, false);
  else {
    buttons();
    renderSelection(false);
  }
  if (focusLanguage) find("#language").focus();
}
term.oninput = amount.oninput = () => {
  example = undefined;
  buttons();
  clear();
  term.removeAttribute("aria-invalid");
  amount.removeAttribute("aria-invalid");
  hint.textContent = t("compare");
};
form.onsubmit = (e) => {
  e.preventDefault();
  renderSelection(true);
};
display();
