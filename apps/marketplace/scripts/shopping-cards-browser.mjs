// Optional interop check with a separate, pinned test installation. The app
// never imports a host SDK. Exercise real MCP over stdio + AppBridge in two
// intercepted browser origins with the compiled, CSP-locked iframe resource.
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { register } from "tsx/esm/api";
const unregister = register();
const { offerReference } = await import("../src/lib/commercial/offer-reference.ts");
unregister();

const modules = resolve(process.env.BORVAT_MCP_TEST_MODULES, "@modelcontextprotocol");
const version = (name) => JSON.parse(readFileSync(join(modules, name, "package.json"))).version;
assert.equal(version("ext-apps"), "2.0.4");
assert.equal(version("client"), "2.5.0");
const fromModule = async (path) => import(pathToFileURL(join(modules, path)));
const { Client } = await fromModule("client/dist/index.mjs");
const { StdioClientTransport } = await fromModule("client/dist/stdio.mjs");
const { RESOURCE_MIME_TYPE } = await fromModule("ext-apps/dist/src/app-bridge.js");
const client = new Client(
  { name: "local-test-host", version: "0.1.0" },
  {
    capabilities: {
      extensions: {
        "io.modelcontextprotocol/ui": { mimeTypes: [RESOURCE_MIME_TYPE] },
      },
    },
  },
);
const server = resolve(
  process.env.BORVAT_PLUGIN_FIXTURE ?? "apps/marketplace/dist/borvat-shopping",
  "server.mjs",
);
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["--import", resolve("./scripts/foundation/no-external-network.mjs"), server],
  stderr: "pipe",
});
const pkg = join(modules, "ext-apps/dist/src/app-bridge.js");
const code = await build({
  entryPoints: [pkg],
  platform: "browser",
  target: "es2022",
  globalName: "Mcp",
  format: "iife",
  write: false,
  bundle: true,
  minify: true,
});
const drivers = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
const browser = await drivers[engine].launch({
  headless: true,
  executablePath:
    engine === "chromium" ? process.env.CHROMIUM_PATH : process.env.BORVAT_TEST_EXECUTABLE,
});
const audit = engine === "chromium" && !!process.env.AXE_MODULE;
const base = "http://127.0.0.1:4141/",
  sandbox = "http://127.0.0.1:4142/";
const save = process.env.BORVAT_ASSISTANT_CAPTURES;
const facts = [];
const name = "show_borvat_selection";
try {
  await client.connect(transport);
  assert.deepEqual(client.getServerCapabilities(), { tools: {}, resources: {} });
  const { tools } = await client.listTools();
  assert.equal(tools.length, 5);
  assert.equal(tools[4].name, name);
  for (const other of tools.slice(0, 4)) assert.equal(other._meta?.ui, undefined);
  const uri = tools[4]._meta.ui.resourceUri;
  const { resources } = await client.listResources();
  assert.deepEqual(
    resources.map((x) => x.uri),
    [uri],
  );
  const get = await client.readResource({ uri });
  const resource = get.contents[0];
  assert.equal(resource.mimeType, RESOURCE_MIME_TYPE);
  const html = resource.text;
  assert.deepEqual(resource._meta.ui.csp, {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  });
  assert.match(html, /Content-Security-Policy/);
  const query = async (args) => {
    const value = await client.callTool({ name, arguments: args });
    assert.equal(value.isError, false);
    return value;
  };
  for (const [country, language, width, theme] of [
    ["BE", "fr", 700, "light"],
    ["NL", "nl", 580, "light"],
    ["DE", "de", 320, "light"],
    ["BE", "nl", 390, "dark"],
    ["FR", "fr", 420, "dark"],
    ["NL", "ar", 380, "light"],
    ["NL", "en", 800, "dark"],
  ]) {
    const c = await browser.newContext({ viewport: { width, height: 1100 } });
    const p = await c.newPage(),
      errors = [],
      network = [],
      requests = [];
    p.setDefaultTimeout(5200);
    p.on("pageerror", (e) => errors.push(e.message));
    if (audit) await p.addInitScript({ path: process.env.AXE_MODULE });
    await p.route("**/*", (route) => {
      const url = route.request().url();
      if (url === base)
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><title>Test</title><style>body{margin:0}iframe{display:block;width:100%;border:0}</style><iframe title="Test card" sandbox="allow-scripts allow-same-origin"></iframe>',
        });
      if (url === sandbox)
        return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
      network.push("unexpected request");
      return route.abort();
    });
    const input = {
      country,
      language,
      offerIds: ["demo-offer-15", "demo-offer-headphones-b"],
      maxDeliveredCents: 7500,
    };
    const result = await query(input);
    let refresh = "normal";
    await p.exposeFunction("readSelection", async (params) => {
      requests.push(params.name);
      assert.equal(params.name, name);
      assert.deepEqual(params.arguments, input);
      if (refresh === "failed")
        return { isError: true, content: [{ type: "text", text: "PRIVATE_MARKER" }] };
      const fresh = await query(input);
      if (refresh.startsWith("team")) {
        fresh.structuredContent.source = "team-lab";
        fresh.structuredContent.shopBase = "http://127.0.0.1:4175";
        const row = fresh.structuredContent.offers[0];
        if (refresh === "team-price") {
          row.packCents += 1;
          row.deliveredCents += 1;
        }
        if (refresh === "team-stale")
          fresh.structuredContent.observedAt = "2023-01-01T00:00:00.000Z";
        if (refresh === "team-date") row.estimatedArrival.to = "2099-12-20";
        row.shopCode = offerReference(row.shopCode.split("-")[2], country, language, row);
      }
      if (refresh === "withdrawn") {
        fresh.structuredContent.offers.shift();
        fresh.structuredContent.omitted++;
        fresh.structuredContent.samePack = false;
      }
      return fresh;
    });
    try {
      await p.goto(base);
      await p.addScriptTag({ content: code.outputFiles[0].text });
      await p.evaluate(
        async ({ sandbox, input, result, theme }) => {
          const frame = document.querySelector("iframe");
          const app = new window.Mcp.AppBridge(
            null,
            { name: "TestHost", version: "1.0.0" },
            { serverTools: {}, openLinks: {}, updateModelContext: { text: {} } },
            { hostContext: { theme } },
          );
          window.testApp = app;
          window.shares = [];
          window.links = [];
          app.oninitialized = async () => {
            await app.sendToolInput({ arguments: input });
            await app.sendToolResult(result);
          };
          app.onupdatemodelcontext = async (params) => {
            window.shares.push(params);
            return {};
          };
          app.oncalltool = (params) => window.readSelection(params);
          app.onopenlink = async (params) => {
            window.links.push(params);
            return { isError: true };
          };
          app.onsizechange = ({ height }) => {
            if (height > 0 && height < 5000) frame.style.height = height + "px";
          };
          await app.connect(
            new window.Mcp.PostMessageTransport(frame.contentWindow, frame.contentWindow),
          );
          frame.src = sandbox;
        },
        { sandbox, input, result, theme },
      );
      const frame = p.frameLocator("iframe");
      const controls = frame.locator("input[type=radio]");
      const button = frame.locator("button.primary");
      const reload = frame.locator("button.refresh");
      await controls.first().waitFor();
      assert.equal(await controls.count(), 2);
      assert.equal(await frame.locator(".low").count(), 1);
      assert.equal(await frame.locator("html").getAttribute("lang"), language);
      assert.equal(await frame.locator("html").getAttribute("data-theme"), theme);
      assert.equal(
        await frame.locator("html").getAttribute("dir"),
        language === "ar" ? "rtl" : "ltr",
      );
      assert(await button.isDisabled());
      await controls.nth(1).check();
      assert(await button.isEnabled());
      assert.equal((await p.evaluate(() => window.shares)).length, 0);
      const child = p.frames().find((f) => f.url() === sandbox);
      assert(await child.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (audit) {
        const issues = await child.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
            })
          ).violations.map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)]),
        );
        assert.deepEqual(issues, []);
      }
      if (save && engine === "chromium")
        await p.locator("iframe").screenshot({
          path: join(save, "card-" + country + "-" + language + ".jpg"),
          quality: 90,
        });
      await button.click();
      await frame.locator(".feedback:not(:empty)").waitFor();
      assert.deepEqual(await p.evaluate(() => window.shares), [
        { structuredContent: { country, language, offerId: input.offerIds[1] } },
      ]);
      await reload.click();
      await controls.first().waitFor();
      assert(await button.isDisabled());
      refresh = "withdrawn";
      await reload.click();
      await controls.first().waitFor();
      await frame.locator(".notice").first().waitFor();
      assert.equal(await controls.count(), 1);
      assert.equal(await controls.first().inputValue(), input.offerIds[1]);
      assert.equal(await frame.locator(".low").count(), 0);
      // New call in a clean widget is simulated at the message boundary for
      // malformed or changed host responses. No open-link leaves the parent.
      const send = (value) => p.evaluate((v) => window.testApp.sendToolResult(v), value);
      const team = structuredClone(result);
      team.structuredContent.source = "team-lab";
      team.structuredContent.shopBase = "http://127.0.0.1:4175";
      for (refresh of ["team-price", "team-date", "team-stale", "failed"]) {
        await send(team);
        await controls.nth(1).waitFor();
        await controls.first().check();
        await button.click();
        await frame.locator(".notice").first().waitFor();
        if (refresh === "team-price" || refresh === "team-date") {
          await frame.locator("input.pick:checked").waitFor({ state: "detached" });
          assert.equal(await controls.count(), 2);
          assert(await button.isDisabled());
        } else await controls.first().waitFor({ state: "detached" });
        assert.deepEqual(await p.evaluate(() => window.links), []);
        assert.equal(await p.evaluate(() => window.shares.length), 1);
      }
      refresh = "team";
      await send(team);
      await controls.nth(1).waitFor();
      await controls.first().check();
      await button.click();
      await frame.locator("details[open]").waitFor();
      assert.equal(
        (await p.evaluate(() => window.links))[0].url,
        team.structuredContent.shopBase + team.structuredContent.offers[0].productPath,
      );
      await send(result);
      await frame.locator("details").waitFor({ state: "detached" });
      refresh = "failed";
      await reload.click();
      await controls.first().waitFor({ state: "detached" });
      assert(!(await frame.locator("main").innerText()).includes("PRIVATE_MARKER"));
      for (const patch of [
        { productPath: "https://example.invalid/" },
        { deliveredCents: 1 },
        { seller: "LOST_MARKER" },
        { offerId: "not-reviewed" },
        { shopCode: "not-reviewed" },
      ]) {
        await send(result);
        await controls.first().waitFor();
        const bad = structuredClone(result);
        Object.assign(bad.structuredContent.offers[0], patch);
        await send(bad);
        await controls.first().waitFor({ state: "detached" });
        assert(!(await frame.locator("main").innerText()).includes("LOST_MARKER"));
      }
      const different = await query({
        country,
        language,
        offerIds: ["demo-offer-1", "demo-offer-pack-2"],
      });
      await send(different);
      await controls.nth(1).waitFor();
      assert.equal(await frame.locator(".low").count(), 0);
      await p.evaluate(async () => {
        await window.testApp.teardownResource({});
        await window.testApp.close();
      });
      await controls.first().waitFor({ state: "detached" });
      assert.deepEqual(requests, Array(8).fill(name));
      assert.deepEqual(errors, []);
      assert.deepEqual(network, []);
      facts.push({
        country,
        language,
        width,
        theme,
        explicitSelection: 1,
        refreshes: requests.length,
        preventedHandoffs: 4,
        deniedLink: 1,
        badReplies: 5,
        audit,
      });
    } finally {
      await c.close();
    }
  }
  console.log(
    JSON.stringify({
      profile: "MCP Apps UI",
      engine,
      client: version("client"),
      bridge: version("ext-apps"),
      resourceBytes: Buffer.byteLength(html),
      uri,
      facts,
    }),
  );
} finally {
  await client.close();
  await browser.close();
}
