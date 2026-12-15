import { translator } from "./copy.mjs";
import { prefix } from "./sign-in.mjs";

const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const mark = `<svg width="26" height="26" aria-hidden="true" viewBox="0 0 32 32"><path fill="currentColor" d="M16 1l4 10 11 5-11 4-4 11-5-11L1 16l10-5z"/></svg>`;
const check = `<svg width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3v6c0 5-3 9-8 11-5-2-8-6-8-11V5z"/><path d="M8 11l3 3 5-5"/></svg>`;
const icons = {
  mail: `<svg width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M3 6l9 7 9-7"/></svg>`,
  google: `<svg width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3-7 8-7s8 2 8 7"/></svg>`,
  assistant: mark,
};
function document(language, title, body, provider = false) {
  const t = translator(language);
  return `<!doctype html>
<html lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · BORVAT</title><link rel="icon" href="data:,">
<link rel="stylesheet" href="${provider ? "/style.css" : prefix + "/style.css"}">
</head><body class="${provider ? "simulator" : "shop"}">
<header><div class="top">${provider ? `<b>${t("simulator")}</b>` : `<img width="144" height="39" alt="BORVAT" src="${prefix}/brand.svg">`}<strong>${t("test")}</strong></div></header>
<main><article>${body}</article><p class="assurance">${check} ${t("safe")}</p></main>
</body></html>`;
}
export function accountPage(s) {
  const {
    context: { language, destination },
    via,
    buyer,
  } = s;
  const t = translator(language);
  const post = (
    action,
    label,
    style = "",
    icon = "",
  ) => `<form method="post" action="${prefix}/action">
    <input type="hidden" name="csrf" value="${escape(s.csrf)}">
    <button class="${style}" type="submit" name="action" value="${action}" data-testid="account-${action}">${icons[icon] ?? ""} ${t(label)}</button></form>`;
  const back = `<a class="back" data-testid="account-store" href="${prefix}/shop#${escape(destination)}">${buyer ? t("return") : t("guest")}</a>`;
  const proof = () =>
    `<p>${t("verify")}</p>${!buyer || buyer === "mail" ? post("prove-mail", "verifyMail", "", "mail") : ""}${!buyer || buyer === "google" ? post("prove-google", "verifyGoogle", "", "google") : ""}`;
  let title, content;
  if (s.waiting) {
    title = t("waiting");
    content = post("cancel", "cancel");
  } else if (s.pending) {
    title = t(s.proof ? "confirm" : "choice");
    content =
      `<p>${t("effects")}</p>` +
      (s.proof
        ? `<strong class="status">${t("existing")} · ${t(buyer)}</strong>` +
          post("link", "link", "primary")
        : (!buyer ? post("create", "create", "primary") : "") + proof()) +
      post("cancel", "cancel", "quiet");
  } else if (!buyer) {
    title = t("welcome");
    content =
      `<p>${t("lead")}</p>` +
      post("mail", "mail", "primary", "mail") +
      post("google", "google", "", "google") +
      post("assistant", "assistant", "special", "assistant") +
      back;
  } else {
    title = t("signedIn");
    content =
      `<strong class="status" data-testid="account-method">${t(via)}</strong>` +
      (s.linked ? `<p data-testid="account-linked">${t("linked")}</p>` : "") +
      (buyer === "new"
        ? ""
        : s.linked
          ? `<h2>${t("verifyUnlink")}</h2>` + (s.proof ? post("unlink", "unlink") : proof())
          : post("assistant", "add", "special", "assistant")) +
      back +
      post("signout", "signOut", "quiet");
  }
  const notice =
    s.notice && s.notice !== "linked"
      ? `<p class="alert" role="status" data-testid="account-notice">${t(s.notice)}</p>`
      : "";
  return document(
    language,
    title,
    `<div class="kicker">${mark} ${t("brand")}</div>
    <h1>${title}</h1>${notice}${content}
    <footer>${t("notice")} ${t("local")}</footer>`,
  );
}
export function consentPage(language, ticket) {
  const t = translator(language);
  const option = (choice, label) =>
    `<button name="choice" value="${choice}" data-testid="identity-${choice}" class="${choice === "decline" ? "quiet" : ""}">${t(label)}</button>`;
  return document(
    language,
    t("consent"),
    `<div class="kicker">${check} ${t("simulator")}</div>
    <h1>${t("consent")}</h1><p>${t("consentBody")}</p>
    <form method="post" action="/decision">
    <input type="hidden" name="ticket" value="${escape(ticket)}">
    ${option("one", "profileOne")}${option("two", "profileTwo")}${option("decline", "decline")}
    </form>`,
    true,
  );
}
export function expiredPage(language = "nl") {
  const t = translator(language);
  return document(
    language,
    t("expired"),
    `<h1>${t("expired")}</h1>
   <a class="back" href="${prefix}/account?lang=${language}">${t("retry")}</a>`,
  );
}
