// Bundle tool handlers with only the auth, transport and audit boundaries replaced.
import { build } from "esbuild";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
export async function toolHandlers(names) {
  for (const name of names) assert.match(name, /^[a-z_]+$/);
  const dir = fileURLToPath(new URL("../src/lib/mcp/tools/", import.meta.url));
  const files = await build({
    write: false,
    bundle: true,
    platform: "node",
    format: "esm",
    metafile: true,
    stdin: {
      contents: names.map((n) => `export {default as ${n}} from "./${n}.ts"`).join(";\n"),
      resolveDir: dir,
      loader: "ts",
    },
    plugins: [
      {
        name: "in-memory",
        setup(host) {
          host.onResolve({ filter: /^(?:zod|@lovable.dev\/mcp-js)$/ }, ({ path }) => ({
            path: import.meta.resolve(path),
            external: true,
          }));
          host.onResolve({ filter: /^\.\.?\/(?:context|supabase)$/ }, () => ({
            path: "scope",
            namespace: "local",
          }));
          host.onLoad({ filter: /.*/, namespace: "local" }, () => ({
            contents: `
      export const supabaseForUser=ctx=>ctx.db;
      export const readMemory=async()=>{throw Error("unnecessary access to account preferences");};
      export const logAudit=async(ctx,...args)=>ctx.audit.push(args);
      export const requireRole=async(ctx,...roles)=>ctx.isAuthenticated()&&roles.includes(ctx.role)?ctx.role:null;
      export const ok=(text,structuredContent)=>({content:[{type:"text",text}],structuredContent});
      export const err=text=>({content:[{type:"text",text}],isError:true});
    `,
          }));
        },
      },
    ],
  });
  for (const f of Object.keys(files.metafile.inputs))
    assert.doesNotMatch(
      f,
      /integrations\/supabase|\.server\.|@supabase\/|mcp\/(context|supabase)\.ts/,
    );
  return import(
    "data:text/javascript;base64," + Buffer.from(files.outputFiles[0].contents).toString("base64")
  );
}
