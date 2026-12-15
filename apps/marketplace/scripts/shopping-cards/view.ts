import { check, photo, fitsRefresh, type Card, type Item } from "./check";
import { bridge, type Capabilities } from "./bridge";
import { words, type Language } from "./labels";

const root = document.querySelector("main")!;
let caps: Capabilities = {},
  current: Card | undefined,
  choice: Item | undefined;
let language: Language = "nl",
  ticket = 0,
  stopped = false;
const t = (key: Parameters<ReturnType<typeof words>>[0]) => words(language)(key);
function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}
function action(label: string, name: string) {
  const button = node("button", name, label);
  button.type = "button";
  button.dataset.action = name;
  return button;
}
function money(n: number) {
  return new Intl.NumberFormat(language, { currency: "EUR", style: "currency" }).format(n / 100);
}
function range(from: string, to = from) {
  const f = new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Amsterdam",
  });
  return f.formatRange(new Date(from + "T12:00Z"), new Date(to + "T12:00Z"));
}
function notice(text: string) {
  const p = node("p", "notice", text);
  p.setAttribute("role", "status");
  return p;
}
function unavailable() {
  if (stopped) return;
  ticket++;
  current = undefined;
  choice = undefined;
  root.replaceChildren(notice(t("unavailable")));
}
function read(packet: unknown) {
  const r = packet as { isError?: boolean; structuredContent?: unknown };
  if (!r || r.isError) throw Error("READ_FAILED");
  return check(r.structuredContent);
}
const app = bridge({
  result(packet) {
    try {
      draw(read(packet));
    } catch {
      unavailable();
    }
  },
  error: unavailable,
  theme(value) {
    if (value === "light" || value === "dark") document.documentElement.dataset.theme = value;
  },
  close() {
    stopped = true;
    current = undefined;
    choice = undefined;
    ticket++;
    root.replaceChildren();
  },
});

async function recheck(c: Card) {
  const reply = await app.request("tools/call", {
    name: "show_borvat_selection",
    arguments: {
      country: c.country,
      language: c.language,
      offerIds: c.offers.map((o) => o.offerId),
      ...(c.maxDeliveredCents === null ? {} : { maxDeliveredCents: c.maxDeliveredCents }),
      ...(c.arriveBy ? { arriveBy: c.arriveBy } : {}),
    },
  });
  const updated = read(reply);
  if (!fitsRefresh(c, updated)) throw Error("MISMATCH");
  return updated;
}

async function refresh(c: Card) {
  const seq = ++ticket;
  current = undefined;
  choice = undefined;
  root.replaceChildren(notice(t("checking")));
  try {
    const updated = await recheck(c);
    if (seq !== ticket) return;
    const changed = JSON.stringify(c.offers) !== JSON.stringify(updated.offers);
    draw(updated, changed);
    root.querySelector<HTMLButtonElement>(".refresh")?.focus({ preventScroll: true });
  } catch {
    if (seq === ticket) unavailable();
  }
}

function draw(c: Card, changed = false) {
  if (stopped) return;
  const seq = ++ticket;
  current = c;
  choice = undefined;
  language = c.language;
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  const header = node("header"),
    brand = node("div", "brand", "BORVAT"),
    meta = node("span", "meta", t("pilot") + " · " + c.country);
  const observed = new Intl.DateTimeFormat(language, {
    timeZone: "Europe/Amsterdam",
    hour: "2-digit",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  }).format(new Date(c.observedAt!));
  header.append(brand, meta, node("span", "time", observed));
  const title = node("h1", "", t(c.offers.length <= 1 ? "one" : c.samePack ? "same" : "different"));
  const constraints = [t("price")];
  if (c.maxDeliveredCents !== null)
    constraints.push(t("budget") + " " + money(c.maxDeliveredCents));
  if (c.arriveBy) constraints.push(t("until") + " " + range(c.arriveBy));
  root.replaceChildren(header, title, node("p", "sub", constraints.join(" · ")));
  if (changed) root.append(notice(t("changed")));
  if (c.omitted) root.append(notice(t("stock") + " · " + c.omitted));
  if (!c.offers.length) return;
  const list = node("fieldset", "items");
  list.append(node("legend", "hidden", t("manual")));
  const low = Math.min(...c.offers.map((o) => o.deliveredCents));
  const differentTotals = c.offers.some((o) => o.deliveredCents !== low);
  const selected = node("div", "selected");
  const buttons = node("footer");
  const feedback = node("div", "feedback");
  feedback.setAttribute("role", "status");
  const details = node("details", "path");
  const input = node("input", "path-input");
  input.readOnly = true;
  input.dir = "ltr";
  input.setAttribute("aria-label", t("path"));
  input.onfocus = () => input.select();
  const code = node("input", "path-input code");
  code.readOnly = true;
  code.dir = "ltr";
  code.setAttribute("aria-label", t("code"));
  code.onfocus = () => code.select();
  details.append(node("summary", "", t("path")), node("p", "sub", t("paste")), code, input);
  if (c.source === "offline-example") details.append(node("p", "sub", t("local")));
  const connected = c.source === "team-lab";
  const canOpen = connected && !!caps.serverTools && !!caps.openLinks;
  const mode = canOpen
    ? "handoff"
    : caps.updateModelContext && (!connected || caps.serverTools)
      ? "share"
      : "copy";
  const next = action(t(mode), "primary");
  next.disabled = true;
  next.onclick = async () => {
    if (!choice || current !== c || next.disabled) return;
    const picked = choice;
    if (mode === "copy") {
      details.open = true;
      code.focus();
      code.select();
      return;
    }
    next.disabled = true;
    // A connected offer can change while the conversation is open. Do not
    // open or share on stale data, even if a different seller is cheaper.
    if (connected) {
      list.disabled = true;
      feedback.textContent = t("checking");
      try {
        const fresh = await recheck(c);
        if (seq !== ticket || picked !== choice) return;
        if (JSON.stringify(c.offers) !== JSON.stringify(fresh.offers)) {
          draw(fresh, true);
          root.querySelector<HTMLInputElement>(".pick")?.focus({ preventScroll: true });
          return;
        }
        feedback.textContent = "";
      } catch {
        if (seq === ticket) unavailable();
        return;
      }
    }
    try {
      const reply = (await (canOpen
        ? app.request("ui/open-link", { url: c.shopBase + picked.productPath })
        : app.request("ui/update-model-context", {
            structuredContent: {
              country: c.country,
              language: c.language,
              offerId: picked.offerId,
            },
          }))) as { isError?: boolean };
      if (reply.isError) throw Error("DENIED");
      if (seq === ticket && picked === choice && !canOpen) feedback.textContent = t("shared");
    } catch {
      if (seq === ticket && picked === choice) {
        feedback.textContent = t("denied");
        details.open = true;
      }
    } finally {
      if (seq === ticket) {
        list.disabled = false;
        next.disabled = false;
      }
    }
  };
  for (const o of c.offers) {
    const label = node("label", "option");
    label.dataset.offer = o.offerId;
    const radio = node("input", "pick");
    radio.type = "radio";
    radio.name = "offer";
    radio.value = o.offerId;
    radio.onchange = () => {
      if (!radio.checked) return;
      choice = o;
      next.disabled = false;
      feedback.textContent = "";
      details.open = false;
      input.value = c.shopBase + o.productPath;
      code.value = o.shopCode!;
      selected.replaceChildren(details);
    };
    const picture = node("span", "picture"),
      pic = photo(o);
    picture.setAttribute("aria-hidden", "true");
    picture.style.backgroundImage = "url(" + pic.src + ")";
    if (pic.sheet > 1) {
      picture.style.backgroundSize = pic.sheet * 100 + "% " + pic.sheet * 100 + "%";
      picture.style.backgroundPosition =
        (pic.x * 100) / (pic.sheet - 1) + "% " + (pic.y * 100) / (pic.sheet - 1) + "%";
    }
    const copy = node("span", "copy");
    const title = node("bdi", "name", o.title);
    const fields = [
      o.seller,
      ...(o.variant ? [o.variant] : []),
      ...(o.packQuantity > 1 ? [o.packQuantity + " " + t("units")] : []),
    ];
    copy.append(title, node("bdi", "variant", fields.join(" · ")));
    const { from, to } = o.estimatedArrival!;
    copy.append(node("span", "date", t("date") + " " + range(from, to)));
    const amount = node("span", "cost");
    if (c.samePack && differentTotals && o.deliveredCents === low)
      amount.append(node("span", "low", t("low")));
    amount.append(node("bdi", "total", money(o.deliveredCents)));
    const detail = node("span", "breakdown");
    detail.append(
      node("bdi", "", money(o.packCents)),
      node("span", "plus", "+"),
      node("span", "", t("ship")),
      node("bdi", "", money(o.deliveryCents)),
    );
    label.append(radio, picture, copy, amount, detail);
    list.append(label);
  }
  root.append(list);
  buttons.append(next);
  if (caps.serverTools) {
    const reload = action(t("refresh"), "refresh");
    reload.onclick = () => void refresh(c);
    buttons.append(reload);
  }
  selected.append(node("p", "sub", t("manual")));
  root.append(selected, buttons, feedback, node("p", "sub reminder", t("review")));
}
app
  .start()
  .then((value) => {
    caps = value;
  })
  .catch(unavailable);
