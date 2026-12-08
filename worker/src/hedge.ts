// Sizing is in units (base units or shares), never in dollars.

export type Level = [price: number, size: number];

const roundTo = (x: number, lot: number) => Number((Math.round(x / lot) * lot).toFixed(10));

/**
 * `swing` is the change in the target between the two states, `move` the change in the
 * hedge's price between the same states (1 for a binary share, 2 * bump for a perp).
 * Positive units: buy (long, or YES). Negative: sell (short, or NO).
 */
export function size(swing: number, move: number, lot: number) {
  if (![swing, move, lot].every(Number.isFinite) || move === 0 || lot <= 0) throw new Error("bad hedge input");
  const units = roundTo(-swing / move, lot) || 0;
  return { units, residual: Math.abs(swing + units * move) };
}

/** Average fill for `units` against the book side it would take (levels best first). */
export function fill(units: number, book: { bids: Level[]; asks: Level[] }) {
  let left = Math.abs(units);
  let cost = 0;
  for (const [price, available] of units > 0 ? book.asks : book.bids) {
    const take = Math.min(left, available);
    cost += take * price;
    left -= take;
    if (left <= 1e-9) return { notional: cost, avgFill: cost / Math.abs(units) };
  }
  throw new Error(`book too thin: ${Number(left.toFixed(6))} units unfilled`);
}
