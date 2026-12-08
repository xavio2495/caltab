// The latest hedge results each surface computed from the user's model, and the one thing an agent may
// do with them: draft a pending order from a current one. The checks live here, beside the agent's caps.
import { RowError, type rowStore } from "./rows.ts";
import type { drafts } from "./agent.ts";
import type { Venue } from "./order.ts";

const SURFACES = ["sheet", "excel", "notion"];
const FRESH_MS = 10 * 60_000;
const NUMBERS = ["swing", "units", "notional", "avgFill", "residual"] as const;
const FIELDS = ["driver", "market", "kind", ...NUMBERS, "status", "value", "target"];

// names are matched as the surfaces match them
const norm = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const bad = (why: string) => new RowError(400, why);
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const num = (v: unknown) => v === null || (typeof v === "number" && Number.isFinite(v));

export function hedgeStore(rows: ReturnType<typeof rowStore>, agentDrafts: ReturnType<typeof drafts>) {
  const { db } = rows;
  db.exec("CREATE TABLE IF NOT EXISTS hedges (surface TEXT PRIMARY KEY, body TEXT NOT NULL)");
  const list = () =>
    (db.prepare("SELECT surface, body FROM hedges ORDER BY surface").all() as { surface: string; body: string }[]).map((x) => ({ surface: x.surface, ...JSON.parse(x.body) }));

  return {
    list,

    // Replaces a surface's results. The user's own model values are kept only if they chose to share them.
    put(surface: string, body: any) {
      if (!SURFACES.includes(surface)) throw new RowError(404, "unknown surface");
      const { asOf, shareValues, drivers, ...rest } = body ?? {};
      if (Object.keys(rest).length) throw bad(`unknown field ${Object.keys(rest)[0]}`);
      if (!Number.isFinite(asOf) || asOf > Date.now() + 60_000) throw bad("asOf is the time the results were computed, in ms");
      if (typeof shareValues !== "boolean") throw bad("shareValues must be true or false");
      if (!Array.isArray(drivers) || drivers.length > 250) throw bad("drivers is a list of at most 250");
      const kept = drivers.map((d: any) => {
        if (typeof d !== "object" || d === null || Object.keys(d).some((k) => !FIELDS.includes(k))) throw bad("unknown field in a driver");
        if (!text(d.driver, 100) || !norm(d.driver) || !text(d.market, 64) || !text(d.status, 300) || (d.kind !== "binary" && d.kind !== "continuous"))
          throw bad("a driver has driver, market, kind and status");
        if (NUMBERS.some((k) => d[k] !== undefined && !num(d[k]))) throw bad(`${d.driver}: ${NUMBERS.join(", ")} are numbers or null`);
        const { value, target, ...result } = d;
        if (!shareValues) return result;
        if (value !== undefined && !num(value)) throw bad(`${d.driver}: value is a number`);
        if (target !== undefined && !(text(target?.name, 100) && num(target.value))) throw bad(`${d.driver}: target has a name and a value`);
        return { ...result, ...(value !== undefined && { value }), ...(target && { target: { name: target.name, value: target.value } }) };
      });
      db.prepare("INSERT OR REPLACE INTO hedges (surface, body) VALUES (?, ?)").run(surface, JSON.stringify({ asOf, shareValues, drivers: kept }));
      return { stored: kept.length };
    },

    // A pending sign-at-time order from one current result.
    draft(id: string, body: any, venue: Venue, mark: (market: string) => number) {
      const { hedge, windowMinutes = 60, slippagePct = 1, ...rest } = body ?? {};
      if (Object.keys(rest).length) throw bad(`an agent may not set ${Object.keys(rest)[0]}`);
      if (!text(hedge?.surface, 16) || !text(hedge?.driver, 100)) throw bad("hedge names a surface and a driver");
      if (!Number.isInteger(windowMinutes) || windowMinutes < 5 || windowMinutes > 1440) throw bad("windowMinutes is from 5 to 1440");
      if (!(typeof slippagePct === "number" && slippagePct >= 0 && slippagePct <= 2)) throw bad("slippagePct is from 0 to 2");
      const set = list().find((s) => s.surface === hedge.surface);
      const d = set?.drivers.find((x: any) => norm(x.driver) === norm(hedge.driver));
      if (!d) throw new RowError(404, "no hedge result for this driver");
      if (Date.now() - set.asOf >= FRESH_MS) throw new RowError(409, "the hedge results are older than 10 minutes; refresh the model");
      if (d.status !== "ok") throw new RowError(409, `the hedge is not current: ${d.status}`);
      if (d.kind === "binary") throw new RowError(409, "a binary driver's hedge is a prediction market, which cannot be ordered here");
      const market = venue.markets.find((m) => m.symbol === d.market);
      if (!market) throw new RowError(409, `${d.market} is not a listed market`);
      if (!d.units || !(d.avgFill > 0)) throw new RowError(409, "the hedge has nothing to trade");
      if (!Number.isFinite(d.swing)) throw new RowError(409, "the hedge has no swing");
      // The same model can run on several surfaces, so the exposure is the market and the driver.
      const key = `${d.market}:${norm(d.driver)}`;
      const taken = rows.hedged(key);
      // otherwise asking twice would hedge twice
      if (taken.some((r) => r.open)) throw new RowError(409, "an order for this hedge is already waiting");
      // results do not net what is already held; within 1% it is the same exposure, drift aside
      if (taken.some((r) => r.done && Math.abs(r.swing - d.swing) <= 0.01 * Math.abs(r.swing)))
        throw new RowError(409, "already hedged at this swing; place it yourself if you want more");

      const buy = d.units > 0;
      const lot = 10 ** -market.baseLotsDecimals;
      const tick = (market.tickSize * 10 ** market.baseLotsDecimals) / 1e6;
      const units = Number((Math.floor(Math.abs(d.units) / lot + 1e-9) * lot).toFixed(9));
      const limit = Number(((buy ? Math.ceil : Math.floor)((d.avgFill * (1 + (buy ? slippagePct : -slippagePct) / 100)) / tick) * tick).toFixed(9));
      const now = Date.now();
      // a couple of seconds over, because the window is cut to whole seconds
      const made = agentDrafts.put(id, { market: d.market, side: buy ? "buy" : "sell", units, limitPrice: limit, notBefore: now, notAfter: now + windowMinutes * 60_000 + 2000, reduceOnly: false }, venue, mark);
      rows.tag(id, { key, swing: d.swing });
      return made;
    },
  };
}
