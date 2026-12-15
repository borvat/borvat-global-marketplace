/** Invoke the archive entry as a desktop host would. No client account. */
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const dir = resolve(process.env.BORVAT_DESKTOP_FIXTURE ?? "apps/marketplace/dist/borvat-mcpb");
const read = (file) => readFileSync(join(dir, file));
const manifest = JSON.parse(read("manifest.json"));
const command = manifest.server.mcp_config;
const target = join(dir, manifest.server.entry_point);
const guard = ["--import", resolve("./scripts/foundation/no-external-network.mjs")];
const env = { PATH: process.env.PATH };
const expected = [
  "compare_borvat_offers",
  "find_borvat_pairings",
  "get_borvat_product",
  "search_borvat",
];
const card = "show_borvat_selection";

test("Desktop manifest exposes a single entry point, a local icon and no user configuration", (t) => {
  t.diagnostic("Node " + process.version);
  assert.equal(manifest.manifest_version, "0.3");
  assert.equal(manifest.name, "borvat-shopping");
  assert.equal(manifest.server.type, "node");
  assert.equal(manifest.tools_generated, true);
  assert.equal(manifest.user_config, undefined);
  assert.deepEqual(command, { command: "node", args: ["${__dirname}/server/server.mjs"] });
  assert.equal(manifest.server.entry_point, "server/server.mjs");
  const png = read(manifest.icon);
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [512, 512]);
  const server = read(manifest.server.entry_point).toString("utf8");
  assert.doesNotMatch(
    server,
    /--http|--team|node:(?:fs|net|http|child_process)|\bfetch\(|\.listen\(|\.connect\(|\/api\/commerce\/|process\.env\b|\bimport\(|\brequire\(/,
  );
});

test("The desktop variant refuses both server flags before starting", () => {
  for (const arg of ["--team", "--http"]) {
    const res = spawnSync(process.execPath, [...guard, target, arg], {
      cwd: dir,
      env,
      encoding: "utf8",
      timeout: 3500,
    });
    assert.equal(res.status, 2);
    assert.equal(res.stdout, "");
    assert.match(res.stderr, /accepts no options/);
  }
});
for (const visual of [false, true])
  test(
    "Standard client loads the " + (visual ? "visual" : "text") + " bundle from a path with spaces",
    { timeout: 15000 },
    async (t) => {
      const protocol = "text/html;profile=mcp-app";
      const capabilities = visual
        ? { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: [protocol] } } }
        : {};
      const client = new Client({ name: "local-desktop-test", version: "0.1.0" }, { capabilities });
      const args = command.args.map((arg) => arg.replace("${__dirname}", dir));
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [...guard, ...args],
        stderr: "pipe",
        env,
        cwd: dir,
      });
      t.after(() => client.close());
      await client.connect(transport);
      assert.equal(client.getServerVersion().version, manifest.version);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map((t) => t.name).sort(), visual ? [...expected, card] : expected);
      for (const spec of tools) {
        assert.equal(spec.annotations.readOnlyHint, true);
        assert.doesNotMatch(JSON.stringify(spec.outputSchema), /127\.0\.0\.1|team-lab/);
      }
      for (const [country, language, query] of [
        ["NL", "nl", "koptelefoon"],
        ["BE", "fr", "casque"],
        ["DE", "de", "Kopfhörer"],
        ["FR", "fr", "casque"],
        ["BE", "nl", "koptelefoon"],
        ["NL", "ar", "سماعات"],
      ]) {
        const get = async (name, args) => {
          const result = await client.callTool({ name, arguments: { country, language, ...args } });
          assert.equal(result.isError, false);
          const data = result.structuredContent;
          assert.deepEqual(data, JSON.parse(result.content[0].text));
          assert.equal(data.source, "offline-example");
          assert.equal(data.country, country);
          assert.equal(data.language, language);
          return data;
        };
        const options = await get("search_borvat", { query, maxDeliveredCents: 7500 });
        const offerIds = options.results[0].matchingOfferIds;
        assert.deepEqual(offerIds, ["demo-offer-15", "demo-offer-headphones-b"]);
        const selected = await get("get_borvat_product", { offerId: offerIds[1] });
        const comparison = await get("compare_borvat_offers", { offerIds });
        assert(comparison.samePack);
        assert.deepEqual(comparison.results[1], selected.selected);
        assert.equal(selected.selected.deliveredCents, 7295);
        assert.match(
          selected.selected.productPath,
          /offer=demo-offer-headphones-b&price=delivered$/,
        );
        const pairs = await get("find_borvat_pairings", { offerId: "demo-offer-alternative" });
        assert(pairs.combinations.length > 0);
        if (visual)
          assert.equal((await get(card, { offerIds, maxDeliveredCents: 7000 })).offers.length, 1);
      }
      if (visual) {
        const uri = tools.find((t) => t.name === card)._meta.ui.resourceUri;
        const { contents } = await client.readResource({ uri });
        assert.equal(contents.length, 1);
        assert.equal(contents[0].mimeType, protocol);
        assert.match(contents[0].text, /Content-Security-Policy/);
      }
    },
  );
