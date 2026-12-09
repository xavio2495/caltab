// Would settling a 5-minute market on hidden instants be harder to push than the last print or a known
// 60 s average? Replays Binance's public 1 s klines; reads only.
// usage: node scripts/clock-replay.ts [symbol] [days] [end, ISO time]
// The same arguments give the same table: the draws are seeded.
const WINDOW_S = 300;

/** A small seeded generator (mulberry32), so a run can be repeated exactly. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `prices` are one a second, the last one at settlement. A rule gives the price it settles on. */
export type Rule = (prices: number[], random: () => number) => number;
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
export const last: Rule = (p) => p[p.length - 1];
export const twap = (seconds: number): Rule => (p) => mean(p.slice(-seconds));
/** `k` instants drawn over the last `seconds`, the highest and lowest dropped. */
export const hidden = (k: number, seconds: number): Rule => (p, random) => {
  const drawn = Array.from({ length: k }, () => p[p.length - 1 - Math.floor(random() * seconds)]).sort((a, b) => a - b);
  return mean(drawn.slice(1, -1));
};

/**
 * Over many windows (strike = the first price): how often a push of `bps` held for the last `seconds`
 * turns the outcome. The pusher knows only the prices before the push: it pushes against the side the
 * price is on then, and never learns the draw. The push is added to the real prices, so it assumes
 * nobody trades against it.
 */
export function turned(windows: number[][], rule: Rule, bps: number, seconds: number, seed = 1) {
  const random = seeded(seed);
  let flips = 0;
  for (const prices of windows) {
    const draw = Math.floor(random() * 2 ** 31);
    const strike = prices[0];
    const above = rule(prices, seeded(draw)) >= strike;
    const seen = prices[Math.max(0, prices.length - 1 - Math.ceil(seconds))];
    const push = (seen >= strike ? -1 : 1) * strike * (bps / 10_000);
    const pushed = prices.map((x, i) => (i >= prices.length - seconds ? x + push : x));
    if (rule(pushed, seeded(draw)) >= strike !== above) flips++;
  }
  return (100 * flips) / windows.length;
}

/** How often a rule's outcome differs from the last print's, with nobody pushing. */
export function differs(windows: number[][], rule: Rule, seed = 1) {
  const random = seeded(seed);
  return (100 * windows.filter((p) => rule(p, seeded(Math.floor(random() * 2 ** 31))) >= p[0] !== p[p.length - 1] >= p[0]).length) / windows.length;
}

async function closes(symbol: string, from: number, to: number) {
  const out = new Map<number, number>();
  for (let start = from; start < to; ) {
    const res = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1s&startTime=${start}&endTime=${to - 1}&limit=1000`, { signal: AbortSignal.timeout(30_000) });
    if (res.status === 429) await new Promise((done) => setTimeout(done, 30_000));
    else if (!res.ok) throw new Error(`binance ${res.status}`);
    else {
      const rows = (await res.json()) as [number, string, string, string, string][];
      if (!rows.length) break;
      for (const r of rows) out.set(r[0] / 1000, Number(r[4]));
      start = rows[rows.length - 1][0] + 1000;
    }
  }
  return out;
}

if (import.meta.main) {
  const [symbol = "BTCUSDT", days = "7", end = "2026-12-08T00:00:00Z"] = process.argv.slice(2);
  const to = Math.floor(Date.parse(end) / 1000 / WINDOW_S) * WINDOW_S;
  const from = to - Number(days) * 86_400;
  const price = await closes(symbol, from * 1000, to * 1000);
  const windows: number[][] = [];
  for (let start = from; start + WINDOW_S <= to; start += WINDOW_S) {
    const w = Array.from({ length: WINDOW_S }, (_, i) => price.get(start + i)!);
    if (w.every((x) => x !== undefined)) windows.push(w);
  }
  const rules: [string, Rule][] = [["last print", last], ["known 60 s average", twap(60)], ["5 hidden of 60 s", hidden(5, 60)], ["9 hidden of 60 s", hidden(9, 60)], ["9 hidden of 120 s", hidden(9, 120)], ["known 120 s average", twap(120)]];
  const pushes: [number, number][] = [[2, 10], [5, 10], [5, 31], [5, 50], [10, 10], [10, 31]];
  console.log(`${symbol}, ${windows.length} five-minute windows from ${new Date(from * 1000).toISOString()} to ${new Date(to * 1000).toISOString()}`);
  console.log(`| settles on | differs from last print % | ${pushes.map(([bps, s]) => `turned by ${bps} bp for ${s} s %`).join(" | ")} |`);
  console.log(`|---|---|${pushes.map(() => "---|").join("")}`);
  for (const [name, rule] of rules) console.log(`| ${name} | ${differs(windows, rule).toFixed(1)} | ${pushes.map(([bps, s]) => turned(windows, rule, bps, s).toFixed(1)).join(" | ")} |`);
}
