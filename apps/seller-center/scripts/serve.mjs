/** Local synthetic review only. Resolve requests against a closed asset list. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/src/styles.css", ["src/styles.css", "text/css"]],
  ["/src/app.js", ["src/app.js", "text/javascript"]],
]);

export function sellerServer(root = new URL("../dist/", import.meta.url)) {
  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const asset = assets.get(req.url.split("?")[0]);
    if (!asset) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(new URL(asset[0], root));
      res.writeHead(200, { "Content-Type": asset[1] + "; charset=utf-8" });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.writeHead(404).end();
    }
  });
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const port = Number(process.env.PORT ?? 4173);
  const { buildSeller } = await import("./build.mjs");
  await buildSeller();
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new RangeError("Invalid local port");
  sellerServer().listen(port, "127.0.0.1", () =>
    console.log("Seller review at http://127.0.0.1:" + port),
  );
}
