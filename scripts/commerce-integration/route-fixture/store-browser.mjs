// Read-only loopback double for one PostgREST RPC. The response is the
// actual reviewed SQL projection in a fresh, synthetic in-memory cluster.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { publishedFixture, longSlug } from "../profile-lab/fixture.mjs";

export async function profileServer() {
  const db = await publishedFixture();
  const key = "public-fixture-only";
  const seen = [],
    denied = [];
  let paused = false;
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    try {
      assert.equal(req.socket.remoteAddress, "127.0.0.1");
      assert.equal(req.headers.apikey, key);
      assert.equal(req.headers.authorization, "Bearer " + key);
      assert.equal(req.headers.cookie, undefined);
      assert.equal(req.headers.referer, undefined);
      const url = new URL(req.url, "http://127.0.0.1");
      assert.equal(url.pathname, "/rest/v1/rpc/public_get_store_profile");
      let args;
      if (req.method === "GET") args = Object.fromEntries(url.searchParams);
      else {
        assert.equal(req.method, "POST");
        let body = "";
        for await (const part of req) {
          body += part;
          assert.ok(body.length <= 1024);
        }
        args = JSON.parse(body);
      }
      assert.deepEqual(Object.keys(args), ["p_slug"]);
      const slug = args.p_slug;
      assert.ok(typeof slug === "string" && slug.length <= 64);
      seen.push(slug);
      if (paused) {
        res.statusCode = 503;
        return res.end(JSON.stringify({ message: "private failure" }));
      }
      if (slug === "mismatch")
        return res.end(JSON.stringify(await db.read("linde")));
      return res.end(JSON.stringify(await db.read(slug)));
    } catch (e) {
      denied.push(e.name);
      res.statusCode = 403;
      res.end(JSON.stringify({ message: "unexpected access" }));
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    env: {
      SUPABASE_URL: "http://127.0.0.1:" + server.address().port,
      SUPABASE_PUBLISHABLE_KEY: key,
    },
    seen,
    denied,
    pause: (value) => {
      paused = value;
    },
    revoke: () => db.revoke(),
    close: async () => {
      const stopped = once(server, "close");
      server.close();
      server.closeAllConnections();
      await stopped;
      await db.close();
    },
  };
}

export async function storeJourney({ page, api, origin, view, check }) {
  const navigate = async (slug) => {
    const response = await page.goto(origin + "/store/" + slug, {
      waitUntil: "domcontentloaded",
    });
    assert.equal(response.status(), 200);
    // Inspect the initial document too, then require an interactive page
    // before leaving a deep link for the next shop.
    assert.match(
      await response.text(),
      /<button[^>]*data-testid="shop-market"[^>]*disabled[^>]*>/,
    );
    await page.locator('[data-testid="shop-market"]:enabled').waitFor();
    return response;
  };
  const heading = (name) =>
    page.getByRole("heading", { level: 1, name, exact: true });
  const main = page.locator("main");
  const unavailable = "Winkel tijdelijk niet bereikbaar";
  const absent = "Geen openbare winkel gevonden";
  const html = await navigate("LINDE");
  const original = await html.text();
  assert.ok(
    original.includes("Linde West"),
    "published name in the initial response",
  );
  assert.doesNotMatch(
    original,
    /owner@|confidential|hulp@|media\.example\.invalid|https:\/\/example\.invalid|2040-01-01/,
  );
  assert.match(html.headers()["cache-control"], /no-store/);
  await heading("Linde West").waitFor();
  assert.equal(await main.count(), 1);
  assert.match(await main.innerText(), /Nederland/);
  assert.match(await main.innerText(), /België/);
  assert.match(await main.innerText(), /Duitsland/);
  assert.match(await main.innerText(), /Frankrijk/);
  assert.match(
    await main.innerText(),
    /Identiteit van het bedrijf gecontroleerd/,
  );
  assert.match(await main.innerText(), /Meld een retour aan via BORVAT/);
  assert.equal(await main.getByTestId("legal-guarantee").count(), 1);
  assert.equal(await main.getByTestId("borvat-trust-badge").count(), 0);
  await view("store-published");
  check(
    "server-rendered store binds one published profile to one approved company with no external media, seller contact or private fields",
  );
  await page.setViewportSize({ width: 320, height: 900 });
  await view("store-published-mobile");
  for (const [region, language, destination, policy] of [
    ["BE", "fr", "Pays-Bas", "Retours et garantie"],
    ["DE", "de", "Niederlande", "Rückgabe und Gewährleistung"],
    ["FR", "ar", "هولندا", "المرتجعات والضمان"],
  ]) {
    const response = await navigate(
      "linde?country=" + region + "&lang=" + language,
    );
    const markup = await response.text();
    assert.ok(markup.includes('lang="' + language + "-" + region + '"'));
    assert.ok(markup.includes(destination), destination);
    assert.ok(markup.includes("Linde West"));
    assert.doesNotMatch(
      markup,
      /owner@|confidential|hulp@|media\.example\.invalid/,
    );
    await heading("Linde West").waitFor();
    await main.getByRole("heading", { name: policy, exact: true }).waitFor();
    assert.equal(
      await main.getByTestId("legal-guarantee").getAttribute("lang"),
      language,
    );
    assert.match(await main.innerText(), /Meld een retour aan via BORVAT/);
    assert.equal(await main.getByTestId("borvat-trust-badge").count(), 0);
    await view("store-" + region + "-" + language);
  }
  check(
    "server-rendered shop names, approved identity and seller wording remain distinct from translated controls and the local legal notice",
  );
  await navigate("noord-test");
  await heading("Noord Handel").waitFor();
  assert.doesNotMatch(await main.innerText(), /Linde|Utrecht|Meld een retour/);
  await view("store-second");
  check(
    "the other store of the same legal company does not inherit wording or shipping countries",
  );
  for (const slug of ["hidden", "pending", "absent"]) {
    await navigate(slug);
    await heading(absent).waitFor();
    assert.doesNotMatch(
      await main.innerText(),
      /Verborgen winkel|geverifieerd|goedgekeurd|binnenkort/i,
    );
  }
  await view("store-hidden");
  const reads = api.seen.length;
  for (const slug of [
    longSlug + "b",
    "a-",
    "-invalid",
    "ab",
    "hulp%40example.invalid",
  ]) {
    await navigate(slug);
    await heading(absent).waitFor();
    assert.doesNotMatch(await page.title(), /hulp|invalid|a{64}/);
  }
  assert.equal(api.seen.length, reads);
  await navigate(longSlug);
  await heading("Verborgen winkel").waitFor();
  check(
    "the exact SQL slug boundary is respected, malformed and longer slugs never resolve another store",
  );
  await navigate("mismatch");
  await heading(unavailable).waitFor();
  assert.doesNotMatch(await main.innerText(), /Linde|Utrecht/);
  const before = api.seen.length;
  api.pause(true);
  await navigate("linde");
  await heading(unavailable).waitFor();
  assert.doesNotMatch(
    await main.innerText(),
    /private failure|Linde|niet gepubliceerd/,
  );
  await view("store-outage");
  const retry = main.getByRole("button", {
    name: "Opnieuw proberen",
    disabled: false,
  });
  await retry.waitFor();
  assert.deepEqual(api.seen.slice(before), ["linde"]);
  api.pause(false);
  await retry.click();
  await heading("Linde West").waitFor();
  assert.deepEqual(api.seen.slice(before), ["linde", "linde"]);
  check(
    "an inconsistent reply or service outage has its own recoverable state and cannot certify a shop",
  );
  await api.revoke();
  await page.reload({ waitUntil: "domcontentloaded" });
  await heading(absent).waitFor();
  assert.doesNotMatch(await main.innerText(), /Linde|Utrecht/);
  assert.deepEqual(api.denied, []);
  check(
    "withdrawn company approval hides the previously published profile on a new read",
  );
}
