import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript" };
createServer(async (req, res) => {
  const path = req.url === "/" ? "index.html" : req.url.slice(1);
  try { const body = await readFile(join(process.cwd(), path)); res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
}).listen(process.env.PORT || 4173, () => console.log("seller-center on", process.env.PORT || 4173));
