// One tick for a surface with no spreadsheet behind it. The relay is the order book: orders are
// put there from the owner's words, and everything shown is read back from it.
import { verdict } from "./audit.ts";
import { annotated, mirror, tagFor, words, type Calendar, type Written } from "./calendar.ts";
import { model, run } from "./engine.ts";
import { key } from "./formula.ts";
import { parseIntent, understand, type Hedge, type Order, type Parsed } from "./intent.ts";
import { intentId } from "./intents.ts";
import { actionsFor, FINISHED, isLost, offer, relayRows, withdraw, type Known, type OrderBody, type Relay, type States } from "./orders-core.ts";
import { testnetPositions } from "./recurring.ts";
import type { Answer, AuditLine, ModelCell, ModelValue, OrderView, Published, Settings, Surface } from "./surface.ts";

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

/** Orders whose page or event existed last time, to withdraw the unsigned ones when it is gone. */
type Memory = { pages: string[]; events: Record<string, string> };

export async function runSurface(surface: Surface, relay: Relay, cal: Calendar | null, now: number) {
  const problems: string[] = [];
  const attempt = async <T>(what: () => Promise<T>, instead: T) => what().catch((e) => (problems.push((e as Error).message), instead));
  // without trusted settings there is no wallet to order for, so nothing is drafted
  const settings = await attempt<Settings | null>(() => surface.settings(), null);
  const { wallets, positions: network } = settings ?? { wallets: [], positions: "testnet" as const };
  const wallet = wallets[0] ?? "";
  const url = (w: string) => `/v1/state?network=${network}${w ? `&wallet=${encodeURIComponent(w)}` : ""}`;
  const accounts: { wallet: string; state: any }[] = [];
  for (const w of wallets.length ? wallets.slice(0, 5) : [""]) accounts.push({ wallet: w, state: await relay(url(w)) });
  const state = accounts[0].state;

  const read = await attempt<ModelCell[] | null>(() => surface.model(), null);
  const cells = read ?? [];
  const computed: ModelValue[] = [];
  const hedges = await attempt(async () => {
    const m = model(cells);
    for (const c of cells) {
      try {
        computed.push({ name: c.name, value: m.value(c.name) });
      } catch (e) {
        computed.push({ name: c.name, value: null, error: (e as Error).message });
      }
    }
    return run(cells, state.markets, (market) => relay(`/v1/book/${market}`));
  }, []);
  const world = { markets: state.markets, hedges: new Map<string, Hedge>(hedges.map((h) => [key(h.driver), h])) };
  const position = testnetPositions(relay, wallet, network, state);
  const states = await relayRows(relay);
  const markets = Object.keys(state.markets);

  // memory that cannot be trusted is empty: nothing is withdrawn on its say-so
  const memory: Memory = { pages: [], events: {}, ...(await attempt<Partial<Memory>>(async () => JSON.parse((await surface.memory()) || "{}"), {})) };
  // null: which orders have a page is not known, so none is withdrawn, drafted or placed from the surface
  const here = await attempt<string[] | null>(() => surface.orderPages(), null);
  const written = (await cal?.written?.(now - 86_400_000)) ?? null;
  // an unsigned order whose page or event the owner removed is withdrawn
  const gone = here ? memory.pages.filter((id) => !here.includes(id)) : [];
  for (const [id, event] of written ? Object.entries(memory.events) : [])
    if (!written!.some((e) => e.id === event) && !(await cal!.exists(event))) gone.push(id);
  if (gone.length) {
    const held = Object.fromEntries(gone.flatMap((id) => (states.get(id)?.status === "pending" ? [[id, {} as OrderBody]] : [])));
    for (const h of await withdraw(relay, states, held, new Set())) problems.push(`order ${h.id} was removed but the relay still holds it: ${h.reason}`);
    for (const id of gone) if (!states.has(id)) delete memory.events[id];
  }

  if (written && cal && settings) {
    for (const e of written) {
      const made = await fromEvent(e, { relay, states, wallet, world, position, markets, now });
      if (!made) continue;
      if (made.rowId) memory.events[made.rowId] = e.id;
      await cal.change(e.id, made.change);
    }
  }

  // which event each order was written on: the event says so itself, and memory covers the ones not read
  const onEvent: Record<string, string> = {};
  for (const e of written ?? []) if (e.extendedProperties?.private?.caltabRow) onEvent[e.extendedProperties.private.caltabRow] = e.id;
  Object.assign(onEvent, memory.events);

  for (const intent of settings && here ? await surface.intents() : []) {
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

  for (const driver of settings && here ? await surface.placements() : []) {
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
    status: problems.join("; "),
    model: computed,
    markets: Object.entries<any>(state.markets).map(([symbol, m]) => ({ symbol, mark: m.mark, index: m.index, fundingRatePct: m.fundingRatePct, nextFundingTime: m.nextFundingTime })),
    positions: !settings ? null : accounts.flatMap(({ wallet: w, state: s }) =>
      (s.account?.positions ?? []).map((p: any) => ({
        wallet: w, subaccount: p.subaccount, market: p.market, size: p.size, entry: p.entry, mark: p.mark, unrealizedPnl: p.unrealizedPnl,
        liquidationPrice: p.liquidationPrice > 0 ? p.liquidationPrice : null,
      })),
    ),
    hedges: read ? hedges : null,
    orders,
    audit,
  };
  await surface.publish(published);
  if (here) memory.pages = (await surface.orderPages()).filter((id) => states.get(id)?.status === "pending");
  // events are remembered only while it can still matter, so the memory does not grow for ever
  const old = (id: string) => FINISHED.includes(states.get(id)?.status) && !(fields(states.get(id))?.notAfter! >= now - 86_400_000);
  memory.events = Object.fromEntries(Object.entries(onEvent).filter(([id]) => states.has(id) && !old(id)));
  await surface.remember(JSON.stringify(memory));

  if (!cal) return;
  const held = Object.fromEntries([...states].flatMap(([id, row]) => (fields(row) ? [[id, row]] : [])));
  const actions = actionsFor(states, held);
  // an order written as a calendar event lives on that event, not on a second one
  // events of orders whose times this relay does not send are left as they are
  // and a long-finished one gets no new event: the one it was written on may no longer be read
  await mirror(cal, actions.filter((a) => !onEvent[a.id] && !old(a.id)), [...states.keys()].filter((id) => !held[id] || old(id)));
  for (const a of actions) {
    const event = written?.find((e) => e.id === onEvent[a.id]);
    const change = event && annotated(event, tagFor(a.status), [event.extendedProperties?.private?.caltabSays ?? "", a.link, a.receipt ?? ""]);
    if (change) await cal.change(event!.id, change);
  }
}

type World = { relay: Relay; states: States; wallet: string; world: Parameters<typeof understand>[1]; position: (market: string) => Promise<number>; markets: string[]; now: number };

/** The owner's event title as an order: what to write on the event, or null when there is nothing new. */
async function fromEvent(e: Written, { relay, states, wallet, world, position, markets, now }: World) {
  const hash = intentId(words(e.summary), e.start?.dateTime ?? "", e.end?.dateTime ?? "");
  if (e.extendedProperties?.private?.caltabWords === hash) return null;
  const window = { from: Date.parse(e.start?.dateTime ?? ""), to: Date.parse(e.end?.dateTime ?? "") };
  const parsed = parseIntent(words(e.summary), { now, markets, window, priceOptional: true });
  if ("ignore" in parsed) return null;
  const answer = (tag: string, line: string, rowId = "") => ({
    rowId,
    change: { ...annotated(e, tag, [line]), extendedProperties: { private: { caltabWords: hash, caltabSays: line, caltabRow: rowId } } },
  });
  if (e.recurrence) return answer("NEEDS FIX", "repeating events are not read here yet");
  if (Number.isNaN(window.from) || Number.isNaN(window.to)) return answer("NEEDS FIX", "give the event a start and end time, not a whole day");
  const order = "fix" in parsed ? parsed : await understand(parsed as Parsed, world, position);
  if ("fix" in order) return answer("NEEDS FIX", order.fix);
  if (!wallet) return answer("NEEDS FIX", "set the wallet first");
  const placed = await place(relay, states, intentId("calendar", e.id, order.from), wallet, order);
  return placed.rowId ? answer("PENDING", order.readback, placed.rowId) : answer("NEEDS FIX", placed.status);
}
