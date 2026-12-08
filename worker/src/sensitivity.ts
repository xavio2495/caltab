// Flips or bumps a driver cell, reads the target, and puts the cell back.
import { randomBytes } from "node:crypto";
import type { Cell, Sheets } from "./google.ts";

export const JOURNAL = "_caltab!AF1";
const PROBE = 1_000_000;
/** This process; a fresh journal of another one belongs to a run still going. */
const RUN = randomBytes(6).toString("hex");
const FRESH_MS = 5 * 60_000;
type Entry = { cell: string; original: Cell; last?: number };
type Journal = { run?: string; at?: number; cells: Entry[] };

export type Driver = { name: string; cell: string; kind: string; bump: number; target: string; hedgeLine: string };

// a number read back may differ from the one written in the last digit
const same = (now: Cell, wrote: number) => typeof now === "number" && Math.abs(now - wrote) <= 1e-9 * Math.max(1, Math.abs(wrote));

const one = async (s: Sheets, cell: string, render?: "FORMULA") => (await s.get([cell], render))[0][0]?.[0] ?? "";

async function number(s: Sheets, cell: string) {
  const v = await one(s, cell);
  if (typeof v !== "number") throw new Error(`${cell} is not a number`);
  return v;
}

/**
 * Puts back every journalled cell that still holds the value we last wrote there, and returns
 * them. Also run after a crash. A cell holding anything else was typed over: theirs wins.
 */
export async function restore(s: Sheets) {
  const raw = await one(s, JOURNAL);
  if (!raw) return [];
  const { run, at, cells } = JSON.parse(String(raw)) as Journal;
  if (run && run !== RUN && Date.now() - (at ?? 0) < FRESH_MS) throw new Error("another run is changing model cells");
  const restored: string[] = [];
  for (const { cell, original, last } of cells) {
    if (last === undefined || !same(await one(s, cell, "FORMULA"), last)) continue;
    if (original === "") await s.clear([cell]);
    else await s.set([[cell, [[original]]]], typeof original === "string" && original.startsWith("=") ? "USER_ENTERED" : "RAW");
    restored.push(cell);
  }
  await s.clear([JOURNAL]);
  return restored;
}

/** Returns the target's change between the two states and the driver's change between them. */
export async function sensitivity(s: Sheets, d: Driver) {
  // never write a new journal over one that has not been undone
  await restore(s);
  const original = await one(s, d.cell, "FORMULA");
  let states = [0, 1];
  if (d.kind === "continuous") {
    if (!(d.bump > 0)) throw new Error("bump must be above 0");
    const value = await number(s, d.cell);
    states = [value - d.bump, value + d.bump].map((x) => Number(x.toPrecision(12)));
  } else if (d.kind !== "binary") throw new Error("kind must be binary or continuous");

  const cells: Entry[] = [{ cell: d.cell, original }];
  if (d.hedgeLine) cells.push({ cell: d.hedgeLine, original: await one(s, d.hedgeLine, "FORMULA") });

  const at = async (entry: Entry, value: number) => {
    const now = await one(s, entry.cell, "FORMULA");
    if (entry.last === undefined ? now !== entry.original : !same(now, entry.last)) {
      throw new Error(`${entry.cell} was edited during the run; your value is kept, run again`);
    }
    entry.last = value;
    // one call, applied as a whole: the journal always says what the cell was last given
    await s.set([
      [JOURNAL, [[JSON.stringify({ run: RUN, at: Date.now(), cells } satisfies Journal)]]],
      [entry.cell, [[value]]],
    ]);
    return number(s, d.target);
  };
  try {
    const low = await at(cells[0], states[0]);
    const high = await at(cells[0], states[1]);
    if (d.hedgeLine) {
      const zero = await at(cells[1], 0);
      const probe = await at(cells[1], PROBE);
      if (Math.abs(probe - zero) > 1e-6) throw new Error(`circular: ${d.target} includes the hedge line ${d.hedgeLine}`);
    }
    return { swing: high - low, move: states[1] - states[0] };
  } finally {
    await restore(s);
  }
}
