// Bundles the add-in, worker sources included, into dist/.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export const options = {
  bundle: true,
  format: "iife",
  target: "es2022",
  logLevel: "warning",
  nodePaths: [here("./node_modules")],
  alias: { "node:crypto": here("./shim/crypto.js"), "node:fs": here("./shim/fs.js"), "node:child_process": here("./shim/child_process.js") },
  // only used to name the bundled fill-rate file
  define: { "import.meta.url": '"file:///caltab/src/worker.js"' },
};
