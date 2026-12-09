// Bundles the add-in, worker sources included, into dist/.
import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export const options = {
  bundle: true,
  format: "iife",
  target: "es2022",
  logLevel: "warning",
  nodePaths: [here("./node_modules")],
  alias: { "node:crypto": here("./shim/crypto.js"), "node:fs": here("./shim/fs.js"), "node:child_process": here("./shim/child_process.js"), "node:dns": here("./shim/net.js"), "node:https": here("./shim/net.js"), "node:net": here("./shim/net.js") },
  // only used to name the bundled fill-rate file
  define: { "import.meta.url": '"file:///caltab/src/worker.js"' },
};

/** A plain dark square, so no image files are committed. */
function icon(size) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size);
  head.writeUInt32BE(size, 4);
  head.set([8, 0], 8); // 8-bit greyscale
  const pixels = Buffer.alloc((size + 1) * size, 10);
  for (let y = 0; y < size; y++) pixels[y * (size + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(pixels)), chunk("IEND", Buffer.alloc(0))]);
}

/** `base` is where the files will be served; with it, a manifest pointing there is written too. */
export async function dist(dir = here("./dist"), base = "") {
  mkdirSync(dir, { recursive: true });
  await build({ ...options, entryPoints: [here("./src/taskpane.ts")], outfile: `${dir}/taskpane.js` });
  for (const file of ["taskpane.html", "functions.json"]) copyFileSync(here(`./src/${file}`), `${dir}/${file}`);
  // Inter is served with the add-in, so nothing is fetched from a font service
  const inter = here("./node_modules/@fontsource-variable/inter/");
  copyFileSync(`${inter}files/inter-latin-wght-normal.woff2`, `${dir}/inter.woff2`);
  copyFileSync(`${inter}LICENSE`, `${dir}/inter-license.txt`);
  for (const size of [16, 32, 80]) writeFileSync(`${dir}/icon-${size}.png`, icon(size));
  if (!base) return;
  if (!base.startsWith("https://")) throw new Error("Office loads add-ins over https only");
  const manifest = readFileSync(here("./manifest.xml"), "utf8");
  writeFileSync(`${dir}/manifest.xml`, manifest.replaceAll("https://localhost:3000", base.replace(/\/$/, "")));
}

/** Excel needs the exact address the files are served from. */
export const hosted = () => process.env.CALTAB_ADDIN_URL || "https://caltab.xavio.dev/excel";

// node build.mjs [folder] [public address of that folder]; no folder builds for localhost
if (import.meta.main) await dist(process.argv[2], process.argv[3] ?? (process.argv[2] ? hosted() : ""));
