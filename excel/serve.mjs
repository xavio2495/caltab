// Serves dist/ to Excel on https://localhost:3000, with the certificate from `npm run certs`.
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { homedir } from "node:os";
import { extname } from "node:path";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
const certs = `${homedir()}/.office-addin-dev-certs`;

createServer({ cert: readFileSync(`${certs}/localhost.crt`), key: readFileSync(`${certs}/localhost.key`) }, (req, res) => {
  const name = new URL(req.url, "https://localhost").pathname.slice(1) || "taskpane.html";
  try {
    // only plain file names, so nothing outside dist/ can be asked for
    if (!/^[\w-]+\.\w+$/.test(name)) throw new Error("not a file");
    const body = readFileSync(new URL(`./dist/${name}`, import.meta.url));
    // custom function metadata is fetched from Excel's own origin
    res.writeHead(200, { "content-type": TYPES[extname(name)], "access-control-allow-origin": "*", "cache-control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(3000, "localhost", () => console.log("add-in on https://localhost:3000"));
