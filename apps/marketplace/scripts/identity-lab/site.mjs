/** Executable only in the separate local package. Two loopback origins
 * exercise the browser redirect, callback and back-channel code exchange. */
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { accounts } from "./accounts.mjs";
import { accountPage, consentPage, expiredPage } from "./pages.mjs";
import { exampleIssuer } from "./example-provider.mjs";
import {
  connectLocalIssuer,
  equal,
  invalid,
  issuer,
  metadata,
  prefix,
  signInBroker,
  single,
  site,
} from "./sign-in.mjs";
import { marketFromParams } from "../../../../packages/markets/index.mjs";
import { exactProductPath } from "../../src/lib/commercial/shopping-pairs";

const book = accounts(),
  provider = await exampleIssuer();
const reviewed = __IDENTITY_SHOP_OFFERS__;
const shopFile = readFileSync(new URL("identity-store.html", import.meta.url));
const css = readFileSync(new URL("style.css", import.meta.url));
const logo = readFileSync(new URL("brand.svg", import.meta.url));
const account = prefix + "/account";
const cookieName = "borvat_local_identity";
function context(params) {
  const { country, language } = marketFromParams(params);
  const known = reviewed.find(
    (r) =>
      r.id === single(params, "offer") &&
      r.skuId === single(params, "sku") &&
      r.productId === single(params, "product") &&
      r.countries.includes(country),
  );
  const destination = known
    ? exactProductPath(known, country, language)
    : "/discover?view=assistant&country=" + country + "&lang=" + language;
  return { country, language, destination };
}
function sessionCookie(req) {
  const values = (req.headers.cookie ?? "")
    .split(";")
    .map((v) => v.trim())
    .filter((v) => v.startsWith(cookieName + "="));
  return values.length === 1 ? values[0].slice(cookieName.length + 1) : null;
}
function redirect(res, url, browser) {
  const destination = new URL(url, site);
  if (![site, issuer].includes(destination.origin) || destination.username || destination.password)
    invalid();
  // Only for the local HTTP proof. Production needs TLS and a secure host cookie.
  if (browser)
    res.setHeader(
      "Set-Cookie",
      cookieName + "=" + browser + "; Path=" + prefix + "/; HttpOnly; SameSite=Lax; Max-Age=1800",
    );
  res.writeHead(303, { location: destination.href }).end();
}
async function form(req, origin) {
  if (
    req.method !== "POST" ||
    (origin && req.headers.origin !== origin) ||
    req.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded"
  )
    invalid();
  const segments = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > 4096) invalid();
    segments.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(segments).toString("utf8"));
}
async function serve(origin, handle) {
  const host = new URL(origin);
  const server = createServer(
    { maxHeaderSize: 8192, requestTimeout: 7000, headersTimeout: 5000 },
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader("Referrer-Policy", "strict-origin");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; img-src 'self' data:; style-src 'self'; font-src data:; form-action " +
          site +
          " " +
          issuer,
      );
      const send = (type, data, status = 200) =>
        res.writeHead(status, { "Content-Type": type }).end(data);
      const json = (data) => send("application/json; charset=utf-8", JSON.stringify(data));
      const page = (html, status = 200) => send("text/html; charset=utf-8", html, status);
      try {
        if (
          req.headers.host !== host.host ||
          req.headers.authorization ||
          req.headers["proxy-authorization"] ||
          !req.url?.startsWith("/") ||
          req.url.length > 4096
        )
          return send("text/plain", "Local only", 403);
        const url = new URL(req.url, host);
        if (url.origin !== origin || url.username || url.password)
          return send("text/plain", "Local only", 403);
        if (
          req.method === "GET" &&
          url.pathname === (origin === issuer ? "/style.css" : prefix + "/style.css")
        )
          return send("text/css; charset=utf-8", css);
        return await handle({ req, res, url, json, page, send });
      } catch {
        if (!res.headersSent) send("text/plain", "Local test could not continue.", 400);
        else res.end();
      }
    },
  );
  server.maxConnections = 32;
  server.listen(Number(host.port), "127.0.0.1");
  await once(server, "listening");
  return server;
}

async function providerRoute({ req, res, url, json, page, send }) {
  if (req.method === "GET" && url.pathname === "/.well-known/openid-configuration")
    return json(metadata);
  if (req.method === "GET" && url.pathname === "/jwks") return json(await provider.jwks());
  if (req.method === "GET" && url.pathname === "/authorize") {
    const ticket = provider.request(url.href);
    return page(consentPage(single(url.searchParams, "ui_locales"), ticket));
  }
  if (req.method === "POST" && !url.search && url.pathname === "/decision") {
    const choices = await form(req, issuer);
    if (choices.size !== 2) invalid();
    return redirect(res, provider.decide(single(choices, "ticket"), single(choices, "choice")));
  }
  if (req.method === "POST" && !url.search && url.pathname === "/token") {
    if (req.headers.origin || req.headers.cookie) invalid();
    return json(await provider.exchange(await form(req)));
  }
  return send("text/plain", "Not found", 404);
}

async function shopRoute({ req, res, url, page, send }, broker) {
  let browser = sessionCookie(req);
  const s = book.inspect(browser);
  const ctx = s?.context ?? context(url.searchParams);
  if (req.method === "GET") {
    if (url.pathname === "/")
      return redirect(
        res,
        account + "?" + new URLSearchParams({ country: ctx.country, lang: ctx.language }),
      );
    if (url.pathname === prefix + "/brand.svg") return send("image/svg+xml", logo);
    if (url.pathname === prefix + "/shop") {
      // The portable page defines its own stricter hashed script policy.
      res.setHeader(
        "Content-Security-Policy",
        "frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      return send("text/html; charset=utf-8", shopFile);
    }
    if (url.pathname === account) {
      if (!s || url.search) {
        const next = book.move(browser, context(url.searchParams));
        return redirect(res, account, next);
      }
      return page(accountPage(s));
    }
    if (url.pathname === prefix + "/callback") {
      if (!s?.waiting) return page(expiredPage(ctx.language), 400);
      try {
        const identity = await broker.finish(browser, url.href);
        const next = book.finish(browser, identity);
        return redirect(res, account, next);
      } catch {
        broker.cancel(browser);
        if (book.inspect(browser)?.waiting) {
          const next = book.cancel(browser);
          redirect(res, account, next);
          return;
        }
        return page(expiredPage(ctx.language), 400);
      }
    }
  }
  if (req.method === "POST" && url.pathname === prefix + "/action" && !url.search) {
    const data = await form(req, site);
    if (!s || data.size !== 2 || !equal(s.csrf, single(data, "csrf")))
      return page(expiredPage(ctx.language), 403);
    const action = single(data, "action");
    try {
      let next;
      switch (action) {
        case "mail":
        case "google":
          next = book.original(browser, action);
          break;
        case "prove-mail":
        case "prove-google":
          next = book.prove(browser, action.slice(6));
          break;
        case "assistant": {
          const trial = book.start(browser);
          return redirect(res, broker.start(trial, ctx.language), trial);
        }
        case "link":
          next = book.link(browser);
          break;
        case "create":
          next = book.create(browser);
          break;
        case "unlink":
          next = book.unlink(browser);
          break;
        case "cancel":
          broker.cancel(browser);
          next = book.cancel(browser);
          break;
        case "signout":
          broker.cancel(browser);
          next = book.signOut(browser);
          break;
        default:
          invalid();
      }
      return redirect(res, account, next);
    } catch {
      return page(expiredPage(ctx.language), 400);
    }
  }
  return send("text/plain", "Not found", 404);
}

const servers = [];
const close = () => {
  for (const srv of servers) {
    srv.close();
    srv.closeAllConnections();
  }
};
try {
  servers.push(await serve(issuer, providerRoute));
  const broker = signInBroker(await connectLocalIssuer());
  servers.push(await serve(site, (input) => shopRoute(input, broker)));
  console.log("BORVAT local identity test ready at " + site + account);
  process.on("SIGTERM", close);
  process.on("SIGINT", close);
} catch {
  close();
  console.error("Could not start the local identity test on loopback ports 4196 and 4197.");
  process.exitCode = 1;
}
