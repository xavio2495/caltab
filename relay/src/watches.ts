// Watches: conditions the worker evaluates. The relay stores them, enforces the cooldown, and makes
// the draft row a watch asks for, so a watch an agent made stays inside the agent's limits.
import { address } from "@solana/kit";
import { drafts } from "./agent.ts";
import type { Venue } from "./order.ts";
import { RowError, type rowStore } from "./rows.ts";

const CONDITIONS = ["price_above", "price_below", "funding_above", "funding_below", "liq_below", "pm_yes_above", "pm_yes_below", "time"];
const FIELDS = ["market", "condition", "value", "wallet", "cooldownMinutes", "paused", "note", "action"];
const ORDER = ["side", "units", "limitPrice", "windowMinutes", "reduceOnly"];

type Watch = {
  id: string; source: "sheet" | "mcp"; market: string; condition: string; value: number; wallet?: string; cooldownMinutes: number;
  paused: boolean; note?: string; action: { kind: "notify" } | { kind: "draft"; order: any }; lastFired: number | null; lastValue: number | null;
};

export function watchStore(rows: ReturnType<typeof rowStore>, agentDrafts: ReturnType<typeof drafts>, max = Infinity) {
  const { db, tenant } = rows;
  const load = (id: string): Watch | null => {
    const hit = db.prepare("SELECT body FROM watches WHERE id = ? AND tenant = ?").get(id, tenant) as { body: string } | undefined;
    return hit ? JSON.parse(hit.body) : null;
  };
  const store = (w: Watch) => db.prepare("INSERT OR REPLACE INTO watches (id, body, tenant) VALUES (?, ?, ?)").run(w.id, JSON.stringify(w), tenant);
  const own = (id: string, source: Watch["source"]) => {
    const old = load(id);
    // the agent's token changes only what an agent made
    if (old && source === "mcp" && old.source !== "mcp") throw new RowError(403, "an agent can only change its own watches");
    return old;
  };
  const bad = (why: string) => new RowError(400, why);

  return {
    list: () => (db.prepare("SELECT body FROM watches WHERE tenant = ? ORDER BY id").all(tenant) as { body: string }[]).map((x) => JSON.parse(x.body) as Watch),

    put(id: string, body: any, source: Watch["source"]) {
      const old = own(id, source);
      if (typeof body !== "object" || body === null) throw bad("body must be an object");
      const extra = Object.keys(body).find((k) => !FIELDS.includes(k));
      if (extra) throw bad(`unknown field ${extra}`);
      const { market, condition, value, wallet, cooldownMinutes, paused, note, action = { kind: "notify" } } = body;
      if (typeof market !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(market)) throw bad("market is a symbol or a prediction market id");
      if (!CONDITIONS.includes(condition)) throw bad(`condition is one of ${CONDITIONS.join(", ")}`);
      if (!Number.isFinite(value)) throw bad("value must be a number");
      if (!Number.isInteger(cooldownMinutes) || cooldownMinutes < 1 || cooldownMinutes > 525_600) throw bad("cooldownMinutes must be a whole number from 1");
      if (typeof paused !== "boolean") throw bad("paused must be true or false");
      if (note !== undefined && (typeof note !== "string" || note.length > 500)) throw bad("note is at most 500 characters");
      if (wallet !== undefined) {
        try {
          address(wallet);
        } catch {
          throw bad("bad wallet");
        }
      } else if (condition === "liq_below") throw bad("liq_below needs a wallet");
      if (action?.kind === "draft") {
        const o = action.order;
        if (typeof o !== "object" || o === null || Object.keys(o).some((k) => !ORDER.includes(k))) throw bad(`a draft order has ${ORDER.join(", ")}`);
        if ((o.side !== "buy" && o.side !== "sell") || !(o.units > 0) || !(o.limitPrice > 0) || typeof o.reduceOnly !== "boolean") throw bad("bad draft order");
        if (!Number.isInteger(o.windowMinutes) || o.windowMinutes < 5 || o.windowMinutes > 10_080) throw bad("windowMinutes is a whole number from 5");
        if (source === "sheet" && !wallet) throw bad("a draft watch needs a wallet");
      } else if (action?.kind !== "notify" || Object.keys(action).length !== 1) throw bad("action is notify or draft");
      // each firing can cost the user a notification and an agent a draft, so an agent's watches are bounded
      if (source === "mcp") {
        if (cooldownMinutes < 15) throw bad("an agent's watch has a cooldown of at least 15 minutes");
        const mine = (db.prepare("SELECT body FROM watches WHERE tenant = ?").all(tenant) as { body: string }[]).filter((x) => JSON.parse(x.body).source === "mcp").length;
        if (!old && mine >= 20) throw new RowError(429, "the agent already has 20 watches; delete one first");
      }
      if (!old && (db.prepare("SELECT count(*) AS n FROM watches WHERE tenant = ?").get(tenant) as { n: number }).n >= max) throw new RowError(429, `${max} watches is the limit; delete one first`);
      const watch: Watch = { id, source: old?.source ?? source, market, condition, value, wallet, cooldownMinutes, paused, note, action, lastFired: old?.lastFired ?? null, lastValue: old?.lastValue ?? null };
      store(watch);
      return watch;
    },

    delete(id: string, source: Watch["source"]) {
      if (!own(id, source)) throw new RowError(404, "no such watch");
      db.prepare("DELETE FROM watches WHERE id = ? AND tenant = ?").run(id, tenant);
      return { deleted: true };
    },

    // The worker saw the condition hold.
    fired(id: string, body: any, venue: Venue, mark: (market: string) => number) {
      const watch = load(id);
      if (!watch) throw new RowError(404, "no such watch");
      const { at, value } = body ?? {};
      const now = Date.now();
      if (!Number.isFinite(at) || Math.abs(at - now) > 600_000) throw bad("at must be the current time in ms");
      if (!Number.isFinite(value)) throw bad("value must be a number");
      if (watch.paused) throw new RowError(409, "the watch is paused");
      if (watch.lastFired !== null && at - watch.lastFired < watch.cooldownMinutes * 60_000) throw new RowError(409, "the watch is cooling down");

      let rowId: string | null = null;
      let draftError: string | undefined;
      if (watch.action.kind === "draft") {
        const { windowMinutes, ...order } = watch.action.order;
        // a couple of seconds over, because the window is cut to whole seconds
        const draft = { market: watch.market, ...order, notBefore: now, notAfter: now + windowMinutes * 60_000 + 2000 };
        const next = agentDrafts.newId();
        try {
          if (watch.source === "mcp") agentDrafts.put(next, draft, venue, mark, "watch");
          else rows.put(next, { ...draft, wallet: watch.wallet, mode: "sign" }, venue, mark, "agent", false, { surface: "watch" });
          rowId = next;
        } catch (e) {
          draftError = (e as Error).message;
        }
      }
      const updated = { ...watch, lastFired: at, lastValue: value };
      store(updated);
      // surfaces read it within minutes; a week is kept
      db.prepare("DELETE FROM fired WHERE tenant = ? AND at < ?").run(tenant, now - 7 * 86_400_000);
      db.prepare("INSERT INTO fired (watch, at, value, row, tenant) VALUES (?, ?, ?, ?, ?)").run(id, at, value, rowId, tenant);
      return { ...updated, rowId, ...(draftError && { draftError }) };
    },

    since: (ms: number) =>
      db.prepare("SELECT watch AS watchId, at, value, row AS rowId FROM fired WHERE tenant = ? AND at > ? ORDER BY at LIMIT 500").all(tenant, ms) as object[],
  };
}
