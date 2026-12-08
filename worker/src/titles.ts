// Event titles as orders: "Sell 2 SOL at 58.6", written by the owner at the time to trade.
// Each becomes a pending Orders row; syncOrders then shows its status on the same event.
import { LAYOUT as L } from "../template/template.ts";
import { annotated, words, type Calendar, type Written } from "./calendar.ts";
import type { Sheets, Write } from "./google.ts";
import { parseIntent, resolveIntent } from "./intent.ts";
import { intentId, orderRow } from "./intents.ts";
import type { Relay } from "./orders.ts";
import { testnetPositions } from "./recurring.ts";

const OPEN = ["", "pending", "refused"];
const source = (e: { id: string }) => `calendar:${e.id}`;

export async function titles(s: Sheets, relay: Relay, cal: Calendar, wallet: string, network: string, state: any, now: number) {
  const written = await cal.written?.(now - 86_400_000);
  if (!written) return;
  const [orders] = await s.get([L.orderStatus]);
  const rows = Array.from({ length: 100 }, (_, i) => orders[i] ?? []);
  const position = testnetPositions(relay, wallet, network, state);
  const writes: Write[] = [];
  const changes: [string, object][] = [];
  const put = (slot: number, row: unknown[]) => {
    rows[slot] = row as (typeof rows)[number];
    writes.push([`Orders!A${slot + 2}:T${slot + 2}`, [rows[slot]]]);
  };

  for (const e of written) {
    const seen = e.extendedProperties?.private;
    const hash = intentId(words(e.summary), e.start?.dateTime ?? "", e.end?.dateTime ?? "");
    const slot = rows.findIndex((r) => r[1] && r[19] === source(e));
    // unchanged words are never read again: "at market" is fixed when first read
    if (seen?.caltabWords === hash) {
      if (slot < 0 && seen.caltabRow) {
        const change = annotated(e, "REMOVED", ["its row was removed from the Orders tab"]);
        if (change) changes.push([e.id, change]);
      }
      continue;
    }
    const answer = (tag: string, line: string, row = "") => {
      const change = annotated(e, tag, [line]);
      changes.push([e.id, { ...change, extendedProperties: { private: { caltabWords: hash, caltabSays: line, caltabRow: row } } }]);
    };
    // a signed or finished order is not changed by editing its event
    if (slot >= 0 && !OPEN.includes(String(rows[slot][10] ?? ""))) continue;

    const parsed = read(e, now, Object.keys(state.markets));
    if (parsed === null) continue;
    let problem = "fix" in parsed ? parsed.fix : "";
    if (!("fix" in parsed)) {
      try {
        const order = resolveIntent(parsed, state.markets[parsed.market], parsed.side === "close" ? await position(parsed.market) : 0);
        const free = slot >= 0 ? slot : rows.findIndex((r) => !r[1]);
        if ("fix" in order) problem = order.fix;
        else if (!wallet) problem = "set the wallet in the sheet's Settings";
        else if (free < 0) problem = "the Orders tab is full";
        else {
          const id = intentId("calendar", e.id, order.from);
          put(free, orderRow(id, order, source(e)));
          answer("PENDING", order.readback, id);
          continue;
        }
      } catch (error) {
        problem = (error as Error).message;
      }
    }
    // an unsigned order the words no longer describe is withdrawn
    if (slot >= 0) put(slot, Array(20).fill(""));
    answer("NEEDS FIX", problem);
  }

  // a deleted event withdraws its order, if nothing is signed and its window is still ahead
  const ids = new Set(written.map(source));
  rows.forEach((r, i) => {
    const ahead = typeof r[6] === "number" && (r[6] - 25_569) * 86_400_000 > now;
    if (r[1] && String(r[19] ?? "").startsWith("calendar:") && !ids.has(String(r[19])) && OPEN.includes(String(r[10] ?? "")) && ahead) put(i, Array(20).fill(""));
  });

  // rows first: an event says it is pending only once its row exists
  if (writes.length) await s.set(writes);
  for (const [id, change] of changes) await cal.change(id, change);
}

/** The parsed title, or null when the event is not an order. */
function read(e: Written, now: number, markets: string[]) {
  const from = Date.parse(e.start?.dateTime ?? "");
  const to = Date.parse(e.end?.dateTime ?? "");
  const parsed = parseIntent(words(e.summary), { now, markets, window: { from, to } });
  if ("ignore" in parsed) return null;
  if (e.recurrence) return { fix: "repeating events are not read yet; use the Recurring tab" };
  if (Number.isNaN(from) || Number.isNaN(to)) return { fix: "give the event a start and end time, not a whole day" };
  return parsed;
}
