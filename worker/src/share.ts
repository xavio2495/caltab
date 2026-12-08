// Hands the latest hedge results to the relay, so the owner's AI can read them and draft from one.
// Values of the model's own cells go only when the owner has switched sharing on.
import type { Relay } from "./orders-core.ts";
import type { HedgeResult } from "./surface.ts";

export async function share(relay: Relay, surface: string, asOf: number, shareValues: boolean, hedges: HedgeResult[]) {
  const drivers = hedges.slice(0, 250).map(({ value, target, kind = "continuous", ...h }) => ({ ...h, kind, ...(shareValues ? { value, target } : {}) }));
  // a relay that does not take them, or is down, must not hold up the orders
  await relay(`/v1/hedges/${surface}`, "PUT", { asOf, shareValues, drivers }).catch((e) => console.error(`hedges not shared: ${(e as Error).message}`));
}
