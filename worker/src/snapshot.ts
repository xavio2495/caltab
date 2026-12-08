// Hosted sheets share one account's quota, so a tick's inputs are read together, once. A range is
// read afresh as soon as the tick has written into it, and wherever a stale answer could cost typing.
import { LAYOUT as L, TABS } from "../template/template.ts";
import type { Cell, Sheets, Write } from "./google.ts";

/** Read only to be used: nothing typed is written back over from them. */
const INPUTS = [
  "_caltab!AF1", L.version, L.walletCell, L.runCell, L.drivers, L.positionsFrom, L.share, L.template,
  L.stored, L.history, L.audit, L.alerts, L.watchState, L.known, "Policy!A1:B1",
];
/**
 * Ticks, ids and sentences a person types that a step acts on, and formulas that follow this tick's
 * own marks: taken from the early read only while empty or unticked, so the step then does nothing.
 * Never a range that is written back or searched for a free row (watches, recurring): always fresh.
 */
const IF_EMPTY = [L.place, L.reverify, L.oddsIds, L.intents, L.model];
/**
 * The order rows, read beside a step's own rows: used from the early read only when that step has
 * none (no intent, no hedge ticked) and so does not look at them.
 */
const unused = (range: string, asked: string[], have: Map<string, Cell[][]>) =>
  (range === L.orderStatus && asked.includes(L.intents) && have.has(L.intents)) ||
  (range === L.orders && asked.includes(L.place) && have.has(L.place));

const column = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
function box(range: string) {
  const [tab, cells = "A1:ZZ1000000"] = range.split("!");
  const [a, b = a] = cells.split(":").map((x) => x.match(/^\$?([A-Z]+)\$?(\d+)$/)!);
  return { tab: tab.replaceAll("'", ""), top: Number(a[2]), left: column(a[1]), bottom: Number(b[2]), right: column(b[1]) };
}
/** A write names where it starts; its size comes from the values. */
function written([range, values]: Write) {
  const at = box(range);
  return { ...at, bottom: Math.max(at.bottom, at.top + values.length - 1), right: Math.max(at.right, at.left + Math.max(...values.map((r) => r.length)) - 1) };
}
const overlap = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
  a.tab === b.tab && a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

export function snapshot(s: Sheets): Sheets {
  let early: Promise<Map<string, Cell[][]>> | undefined;
  const read = async () => {
    const tabs = (await s.meta()).sheets.map((x: any) => x.properties.title);
    const ranges = [...INPUTS, ...IF_EMPTY, L.orderStatus, L.orders].filter((r) => tabs.includes(r.split("!")[0]));
    const grids = ranges.length ? await s.get(ranges) : [];
    return new Map(ranges.flatMap((r, i) => (IF_EMPTY.includes(r) && grids[i].some((row) => row.some((v) => v !== "" && v !== false)) ? [] : [[r, grids[i]] as const])));
  };
  const forget = async (drop: (range: string) => boolean) => {
    const have = await early;
    for (const range of [...(have?.keys() ?? [])]) if (drop(range)) have!.delete(range);
  };
  return {
    ...s,
    async get(ranges, render) {
      if (render === "FORMULA") return s.get(ranges, render);
      const have = await (early ??= read());
      const kept = (r: string) => have.has(r) && ((r !== L.orderStatus && r !== L.orders) || unused(r, ranges, have));
      const missing = ranges.filter((r) => !kept(r));
      const fresh = missing.length ? await s.get(missing) : [];
      return ranges.map((r) => (kept(r) ? have.get(r)! : fresh[missing.indexOf(r)]));
    },
    async set(data, input) {
      const boxes = data.map(written);
      // a cell of the user's own may feed any formula, so everything is read again after it
      const mine = boxes.every((b) => TABS.includes(b.tab));
      // also when the call fails: it may have been applied all the same
      try {
        await s.set(data, input);
      } finally {
        await forget((range) => !mine || boxes.some((b) => overlap(box(range), b)));
      }
    },
    async clear(ranges) {
      try {
        await s.clear(ranges);
      } finally {
        await forget(() => true);
      }
    },
    async update(requests) {
      const done = await s.update(requests);
      early = undefined;
      return done;
    },
  };
}
