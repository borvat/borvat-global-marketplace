import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const mode = process.argv[2];
if (!["isolated", "default", "connected-test"].includes(mode))
  throw Error("Expected isolated, connected-test or default build profile");
const app = fileURLToPath(new URL("../../apps/marketplace/", import.meta.url));
const guard = new URL("../foundation/no-external-network.mjs", import.meta.url)
  .href;
const envFiles = readdirSync(app).filter(
  (name) => /^\.env(?:\.|$)/.test(name) && !name.endsWith(".example"),
);
if (envFiles.length)
  throw Error(
    "Remove environment files from the disposable test checkout before building",
  );
const env = Object.fromEntries(
  ["PATH", "HOME", "TMPDIR", "TEMP", "SYSTEMROOT"]
    .filter((k) => process.env[k])
    .map((k) => [k, process.env[k]]),
);
Object.assign(env, {
  VITE_BORVAT_RUNTIME: mode,
  NITRO_PRESET: "node-server",
  NODE_OPTIONS: "--import=" + guard,
});
// Exercise the real router and SDK with an inert build-time address. Only
// the browser fixture implements this endpoint. Never take keys or URLs
// from caller input, and keep both commercial rehearsals separate.
if (process.argv.includes("--synthetic-site")) {
  if (mode !== "default") throw Error("The site fixture requires the default profile");
  env.VITE_SUPABASE_URL = "https://catalogue.borvat.invalid";
  env.VITE_SUPABASE_PUBLISHABLE_KEY = "local-browser-test-only";
  if (process.argv.includes("--support-lab"))
    env.VITE_BORVAT_HELP = "rehearsal";
  if (process.argv.includes("--dispatch-lab"))
    env.VITE_BORVAT_DISPATCH = "rehearsal";
} else if (process.argv.includes("--dispatch-lab")) {
  throw Error("Dispatch fixtures require the synthetic SDK and a disposable database");
} else if (process.argv.includes("--support-lab")) {
  throw Error("Support fixtures require the synthetic SDK and a disposable database");
}
const child = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "build"],
  { cwd: app, env, stdio: "inherit" },
);
child.on("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1);
});
