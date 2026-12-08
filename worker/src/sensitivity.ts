// Flips or bumps a driver cell, reads the target, and puts the cell back.
import type { Cell, Sheets } from "./google.ts";

export const JOURNAL = "_caltab!AF1";
const PROBE = 1_000_000;
type Entry = { cell: string; original: Cell; written: number[] };

export type Driver = { name: string; cell: string; kind: string; bump: number; target: string; hedgeLine: string };

const one = async (s: Sheets, cell: string, render?: "FORMULA") => (await s.get([cell], render))[0][0]?.[0] ?? "";

async function number(s: Sheets, cell: string) {
  const v = await one(s, cell);
  if (typeof v !== "number") throw new Error(`${cell} is not a number`);
  return v;
}

/** Puts back every journalled cell that still holds a value we wrote. Also run after a crash. */
export async function restore(s: Sheets) {
  const raw = await one(s, JOURNAL);
  if (!raw) return;
  for (const { cell, original, written } of JSON.parse(String(raw)) as Entry[]) {
    const now = await one(s, cell, "FORMULA");
    // anything else means the user typed over it; theirs wins
    if (!written.includes(now as number)) continue;
    if (original === "") await s.clear([cell]);
    else await s.set([[cell, [[original]]]], typeof original === "string" && original.startsWith("=") ? "USER_ENTERED" : "RAW");
  }
  await s.clear([JOURNAL]);
}

/** Returns the target's change between the two states and the driver's change between them. */
export async function sensitivity(s: Sheets, d: Driver) {
  const original = await one(s, d.cell, "FORMULA");
  let states = [0, 1];
  if (d.kind === "continuous") {
    if (!(d.bump > 0)) throw new Error("bump must be above 0");
    const value = await number(s, d.cell);
    states = [value - d.bump, value + d.bump];
  } else if (d.kind !== "binary") throw new Error("kind must be binary or continuous");

  const journal: Entry[] = [{ cell: d.cell, original, written: states }];
  if (d.hedgeLine) journal.push({ cell: d.hedgeLine, original: await one(s, d.hedgeLine, "FORMULA"), written: [0, PROBE] });
  await s.set([[JOURNAL, [[JSON.stringify(journal)]]]]);

  const at = async (cell: string, value: number) => {
    await s.set([[cell, [[value]]]]);
    return number(s, d.target);
  };
  try {
    const low = await at(d.cell, states[0]);
    const high = await at(d.cell, states[1]);
    if (d.hedgeLine) {
      const zero = await at(d.hedgeLine, 0);
      const probe = await at(d.hedgeLine, PROBE);
      if (Math.abs(probe - zero) > 1e-6) throw new Error(`circular: ${d.target} includes the hedge line ${d.hedgeLine}`);
    }
    return { swing: high - low, move: states[1] - states[0] };
  } finally {
    await restore(s);
  }
}
