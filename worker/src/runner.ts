// One tick for a surface with no spreadsheet behind it. The relay is the order book: orders are
// put there from the owner's words, and everything shown is read back from it.
import { verdict } from "./audit.ts";
import { mirror, type Calendar } from "./calendar.ts";
import { run } from "./engine.ts";
import { key } from "./formula.ts";
import { parseIntent, understand, type Hedge, type Order, type Parsed } from "./intent.ts";
import { intentId } from "./intents.ts";
import { actionsFor, isLost, offer, relayRows, type Known, type OrderBody, type Relay, type States } from "./orders-core.ts";
import { testnetPositions } from "./recurring.ts";
import type { Answer, AuditLine, OrderView, Published, Surface } from "./surface.ts";

const body = (wallet: string, o: Order): OrderBody => ({
  wallet, market: o.market, side: o.side, units: o.units, limitPrice: o.limit, notBefore: o.from, notAfter: o.to, mode: "sign", reduceOnly: o.reduceOnly, maxUnits: o.units,
});

/** The order fields a relay row carries, if this relay sends them. */
const fields = (state: any): OrderBody | null => (typeof state?.notBefore === "number" && state.market ? state : null);

const describe = (b: OrderBody) =>
  `${b.side === "buy" ? "Buy" : "Sell"} ${b.units} ${b.market}, ${b.side === "buy" ? "at most" : "at least"} ${b.limitPrice}, ${new Date(b.notBefore).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** Puts a new order and reports it; an order already there, or lost to another relay, is left alone. */
async function place(relay: Relay, states: States, id: string, wallet: string, order: Order): Promise<Answer> {
  const known: Known = {};
  const { status, problem, state } = states.has(id) ? { status: String(states.get(id).status), problem: "", state: states.get(id) } : await offer(relay, states, known, id, body(wallet, order));
  return { readback: order.readback, status: problem ? `${status}: ${problem}` : status, ...(state ? { rowId: id, link: state.link, tx: state.receipt } : {}) };
}

export async function runSurface(surface: Surface, relay: Relay, cal: Calendar | null, now: number) {
  const { wallets, positions: network } = await surface.settings();
  const wallet = wallets[0] ?? "";
  const url = (w: string) => `/v1/state?network=${network}${w ? `&wallet=${encodeURIComponent(w)}` : ""}`;
  const accounts: { wallet: string; state: any }[] = [];
  for (const w of wallets.length ? wallets.slice(0, 5) : [""]) accounts.push({ wallet: w, state: await relay(url(w)) });
  const state = accounts[0].state;

  const hedges = await run(await surface.model(), state.markets, (market) => relay(`/v1/book/${market}`));
  const world = { markets: state.markets, hedges: new Map<string, Hedge>(hedges.map((h) => [key(h.driver), h])) };
  const position = testnetPositions(relay, wallet, network, state);
  const states = await relayRows(relay);
  const markets = Object.keys(state.markets);

  for (const intent of await surface.intents()) {
    if (intent.rowId && !intent.create) {
      const made = states.get(intent.rowId);
      const b = fields(made);
      await surface.answer(intent.id, made ? { readback: b ? describe(b) : "", status: made.status, rowId: intent.rowId, link: made.link, tx: made.receipt } : { readback: "", status: "unknown to this relay", rowId: intent.rowId });
      continue;
    }
    let answer: Answer;
    try {
      const parsed = parseIntent(intent.words, { now, markets, window: intent.window, priceOptional: true });
      if ("ignore" in parsed) continue;
      const order = "fix" in parsed ? parsed : await understand(parsed as Parsed, world, position);
      if ("fix" in order) answer = { readback: `[NEEDS FIX] ${order.fix}`, status: "needs fix" };
      else if (!intent.create) answer = { readback: order.readback, status: "" };
      else if (!wallet) answer = { readback: order.readback, status: "set the wallet first" };
      else {
        const id = intentId(surface.name, intent.id, order.from);
        // the same words made this order before and the relay no longer knows it: never offer it twice
        if (intent.rowId === id && isLost(states, id, "signed")) answer = { readback: order.readback, status: "unknown to this relay", rowId: id };
        else answer = await place(relay, states, id, wallet, order);
      }
    } catch (e) {
      answer = { readback: `[NEEDS FIX] ${(e as Error).message}`, status: "needs fix" };
    }
    await surface.answer(intent.id, answer);
  }

  for (const driver of await surface.placements()) {
    const from = Math.ceil((now + 5 * 60_000) / 60_000) * 60_000;
    const order = await understand({ side: "hedge", market: key(driver), size: { pct: 100 }, price: { within: 1 }, from, to: from + 3_600_000 }, world, position);
    if ("fix" in order) await surface.clearPlacement(driver, order.fix);
    else if (!wallet) await surface.clearPlacement(driver, "set the wallet first");
    else {
      const id = intentId(surface.name, "hedge", key(driver), from);
      const placed = await place(relay, states, id, wallet, order);
      await surface.clearPlacement(driver, placed.status === "pending" ? order.readback : placed.status, placed.rowId);
    }
  }

  const orders: OrderView[] = [];
  const audit: AuditLine[] = [];
  for (const [id, row] of states) {
    const b = fields(row);
    if (!b) continue;
    orders.push({ id, market: b.market, side: b.side, units: b.units, limit: b.limitPrice, from: b.notBefore, to: b.notAfter, status: row.status, link: row.link, tx: row.receipt });
    // shortcut: every filled order is re-read each tick, remember verdicts once there are many
    if (row.status !== "filled") continue;
    try {
      const got = await relay(`/v1/rows/${id}/audit`);
      audit.push({ id, verdict: verdict(id, b, got, state.markets[b.market]?.tickSizeUsd ?? 0), tx: row.receipt, memo: got.memo ?? "" });
    } catch (e) {
      audit.push({ id, verdict: `not checked: ${(e as Error).message}`, tx: row.receipt, memo: "" });
    }
  }

  const published: Published = {
    asOf: state.asOf,
    markets: Object.entries<any>(state.markets).map(([symbol, m]) => ({ symbol, mark: m.mark, index: m.index, fundingRatePct: m.fundingRatePct, nextFundingTime: m.nextFundingTime })),
    positions: accounts.flatMap(({ wallet: w, state: s }) =>
      (s.account?.positions ?? []).map((p: any) => ({
        wallet: w, subaccount: p.subaccount, market: p.market, size: p.size, entry: p.entry, mark: p.mark, unrealizedPnl: p.unrealizedPnl,
        liquidationPrice: p.liquidationPrice > 0 ? p.liquidationPrice : null,
      })),
    ),
    hedges,
    orders,
    audit,
  };
  await surface.publish(published);

  if (!cal) return;
  const held = Object.fromEntries([...states].flatMap(([id, row]) => (fields(row) ? [[id, row]] : [])));
  // events of orders whose times this relay does not send are left as they are
  await mirror(cal, actionsFor(states, held), [...states.keys()].filter((id) => !held[id]));
}
