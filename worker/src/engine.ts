// The model engine: evaluates the user's named cells itself, moves each driver in memory, and
// sizes the hedge. Nothing is written to the surface to find a sensitivity.
import { compile, key, type Formula } from "./formula.ts";
import { fill, size, type Level } from "./hedge.ts";
import type { HedgeResult, ModelCell } from "./surface.ts";

const MAX_CELLS = 200;
type Cell = ModelCell & { formula?: string; compiled?: Formula; broken?: string };

export function model(cells: ModelCell[]) {
  if (cells.length > MAX_CELLS) throw new Error(`a model has at most ${MAX_CELLS} cells`);
  const byName = new Map<string, Cell>();
  for (const c of cells) {
    const id = key(c.name);
    if (!id) continue;
    if (byName.has(id)) throw new Error(`two cells are called "${c.name}"`);
    const cell: Cell = { ...c };
    if (c.formula?.trim()) {
      try {
        cell.compiled = compile(c.formula);
      } catch (e) {
        cell.broken = (e as Error).message;
      }
    } else if (typeof c.value !== "number" || !Number.isFinite(c.value)) cell.broken = "give it a number or a formula";
    byName.set(id, cell);
  }

  /** The value of one cell, with some cells held at other values. */
  function value(name: string, held = new Map<string, number>()) {
    const memo = new Map(held);
    const open = new Set<string>();
    const get = (id: string): number => {
      const known = memo.get(id);
      if (known !== undefined) return known;
      const cell = byName.get(id);
      if (!cell) throw new Error(`no cell called "${id}"`);
      if (cell.broken) throw new Error(`${cell.name}: ${cell.broken}`);
      if (open.has(id)) throw new Error(`${cell.name} depends on itself`);
      open.add(id);
      const x = cell.compiled ? cell.compiled.run(get) : cell.value!;
      open.delete(id);
      if (!Number.isFinite(x)) throw new Error(`${cell.name} is not a number (a division by zero?)`);
      memo.set(id, x);
      return x;
    };
    return get(key(name));
  }

  /** Every cell `name` reads, directly or through others. */
  function reads(name: string, seen = new Set<string>()) {
    for (const id of byName.get(key(name))?.compiled?.names ?? []) {
      if (!seen.has(id)) {
        seen.add(id);
        reads(id, seen);
      }
    }
    return seen;
  }

  const role = (r: ModelCell["role"]) => [...byName.values()].filter((c) => c.role === r);
  return { value, reads, role };
}

/** The target's change between the driver's two states, and the driver's change between them. */
export function sensitivity(m: ReturnType<typeof model>, driver: ModelCell, target: ModelCell) {
  let states = [0, 1];
  if (driver.kind !== "binary") {
    if (!((driver.bump ?? 0) > 0)) throw new Error("bump must be above 0");
    const now = m.value(driver.name);
    states = [now - driver.bump!, now + driver.bump!];
  }
  const [low, high] = states.map((x) => m.value(target.name, new Map([[key(driver.name), x]])));
  return { swing: high - low, move: states[1] - states[0] };
}

export type Books = (market: string) => Promise<{ bids: Level[]; asks: Level[] }>;
type Markets = Record<string, { lotSize: number } | undefined>;

/** Units, notional, average fill and residual for one swing: from the book, or at the YES price. */
export async function sizeHedge(kind: string | undefined, market: string, swing: number, move: number, markets: Markets, books: Books) {
  if (kind === "binary") {
    // for a binary driver the market is the YES price
    const p = Number(market);
    if (!(p > 0 && p < 1)) throw new Error("market must be the YES price, between 0 and 1");
    const { units, residual } = size(swing, move, 1);
    const price = units > 0 ? p : 1 - p;
    return { units, notional: Math.abs(units) * price, avgFill: price, residual };
  }
  const m = markets[market];
  if (!m) throw new Error(`unknown market ${market}`);
  const { units, residual } = size(swing, move, m.lotSize);
  if (!units) return { units, notional: 0, avgFill: null, residual };
  return { units, ...fill(units, await books(market)), residual };
}

/** One result per driver of the model. */
export async function run(cells: ModelCell[], markets: Markets, books: Books): Promise<HedgeResult[]> {
  const m = model(cells);
  const targets = m.role("target");
  const read = (name: string) => {
    try {
      return m.value(name);
    } catch {
      return null;
    }
  };
  const out: HedgeResult[] = [];
  for (const d of m.role("driver")) {
    const result: HedgeResult = { driver: d.name, market: d.market ?? "", swing: null, units: null, notional: null, avgFill: null, residual: null, status: "" };
    result.kind = d.kind === "binary" ? "binary" : "continuous";
    result.value = read(d.name);
    if (targets.length === 1) result.target = { name: targets[0].name, value: read(targets[0].name) };
    try {
      if (targets.length !== 1) throw new Error("the model needs exactly one target cell");
      const hedged = m.role("hedge").find((h) => m.reads(targets[0].name).has(key(h.name)));
      if (hedged) throw new Error(`circular: ${targets[0].name} includes the hedge line ${hedged.name}`);
      const { swing, move } = sensitivity(m, d, targets[0]);
      result.swing = swing;
      Object.assign(result, await sizeHedge(d.kind, d.market ?? "", swing, move, markets, books), { status: "ok" });
    } catch (e) {
      result.status = (e as Error).message;
    }
    out.push(result);
  }
  return out;
}
