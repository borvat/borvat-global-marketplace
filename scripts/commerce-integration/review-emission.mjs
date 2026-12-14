/**
 * Reproduce the two source-preservation checks from Git objects without running
 * any fixture, importing the affected modules or reading untracked files.
 * Requires the named commits (a full checkout) and the frozen application install.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const requireApp = createRequire(
  new URL("../../apps/marketplace/package.json", import.meta.url),
);
const ts = requireApp("typescript");
const esbuild = requireApp("esbuild");
const git = (...args) =>
  execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
const hash = (value) => createHash("sha256").update(value).digest("hex");

function emit(path, text) {
  const result = ts.transpileModule(text, {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      removeComments: true,
      noEmitHelpers: true,
      useDefineForClassFields: true,
    },
  });
  assert.equal(result.diagnostics.length, 0, "Syntax diagnostics for " + path);
  return esbuild.transformSync(result.outputText, {
    loader: "js",
    target: "esnext",
    format: "esm",
    minifyWhitespace: true,
    treeShaking: false,
    legalComments: "none",
  }).code;
}

function check(base, head, expectedFiles) {
  assert.equal(git("rev-parse", head + "^").trim(), base);
  const names = git(
    "diff",
    "--name-only",
    "--no-renames",
    "-z",
    base,
    head,
    "--",
    "apps/marketplace",
  )
    .split("\0")
    .filter(Boolean);
  const batch = [];
  for (const name of names) {
    if (name === "apps/marketplace/tsconfig.phases.json") continue;
    assert.match(
      name,
      /^apps\/marketplace\/(?:scripts|src|tests)\/.+\.[jt]sx?$/,
    );
    const before = git("show", base + ":" + name);
    const after = git("show", head + ":" + name);
    assert.notEqual(before, after);
    const a = emit(name, before),
      b = emit(name, after);
    assert.ok(a === b, "Emitted JavaScript changed in " + name);
    batch.push([name, hash(before), hash(after), hash(a)]);
  }
  assert.equal(batch.length, expectedFiles);
  return {
    base,
    head,
    identical: batch.length,
    batchSha256: hash(JSON.stringify(batch)),
  };
}

const before = "9b4547777e19378431653521881d097913f4173f";
const format = "c683f6f536a632d685dd1927f00b0e1fb35b0449";
const types = "e989f5db1aa8bf325367446a7e28aef67bcddd6a";
console.log(
  JSON.stringify(
    {
      scope:
        "Historical normalized TypeScript and JSX emission only. No external scenarios executed.",
      typescript: ts.version,
      esbuild: esbuild.version,
      formatting: check(before, format, 135),
      types: check(format, types, 13),
    },
    null,
    2,
  ),
);
