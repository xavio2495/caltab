// Hands the latest hedge results to the relay, so the owner's AI can read them and draft from one.
// Values of the model's own cells go only when the owner has switched sharing on.
import { reason } from "./google.ts";
import type { Relay } from "./orders-core.ts";
import type { HedgeResult } from "./surface.ts";

/** Our own words, which name nothing of the model's. */
const PLAIN = ["ok", "run sensitivities first", "stale: model changed, run sensitivities"];

export async function share(relay: Relay, surface: string, asOf: number, shareValues: boolean, hedges: HedgeResult[]) {
  // the relay refuses the whole upload over one field too long, so such a driver is left out
  const drivers = hedges
    .filter((h) => h.driver.length <= 100 && h.market.length <= 64)
    .slice(0, 250)
    .map(({ value, target, kind = "continuous", status, ...h }) => ({
      // a status can quote the model (cell names, references), so without sharing only our own words go
      ...h, kind, status: shareValues || PLAIN.includes(status) ? status.slice(0, 300) : "not computed: see the sheet or page", ...(shareValues ? { value, ...(target && target.name.length <= 100 ? { target } : {}) } : {}),
    }));
  // a relay that does not take them, or is down, must not hold up the orders
  await relay(`/v1/hedges/${surface}`, "PUT", { asOf, shareValues, drivers }).catch((e) => console.error(`hedges not shared: ${reason(e)}`));
}
