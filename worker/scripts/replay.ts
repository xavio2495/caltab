// How often would a limit set `band` away from the mark still fill `lead` later, and what
// does walking today's book cost? Reads Phoenix public data only.
// usage: node scripts/replay.ts [end time, Unix ms]
// Prints the tables and bakes the fill rates into template/fill-rates.json.
import { writeFileSync } from "node:fs";
import { fill, type Level } from "../src/hedge.ts";

const API = "https://perp-api.phoenix.trade";
const MARKETS = ["SOL", "BTC", "ETH", "SPY", "QQQ", "TLT", "GOLD", "WTIOIL", "COPPER", "EURUSD", "GBPUSD", "USDJPY"];
export const BANDS = [0.25, 0.5, 1, 2, 3];

export type Candle = { time: number; markClose: number };

/** Share of start times where the mark `lead` ms later is still inside the limit, buys and sells averaged. */
export function fillRate(candles: Candle[], lead: number, bandPct: number) {
  const at = new Map(candles.map((c) => [c.time, c.markClose]));
  let filled = 0;
  let total = 0;
  for (const { time, markClose } of candles) {
    const later = at.get(time + lead);
    if (later === undefined) continue;
    const move = (later / markClose - 1) * 100;
    filled += (move <= bandPct ? 1 : 0) + (move >= -bandPct ? 1 : 0);
    total += 2;
  }
  return total ? { rate: (filled / total) * 100, samples: total / 2 } : null;
}

async function get(path: string): Promise<any> {
  for (;;) {
    const res = await fetch(API + path, { signal: AbortSignal.timeout(30_000) });
    await new Promise((done) => setTimeout(done, 500));
    if (res.ok) return res.json();
    if (res.status !== 429) throw new Error(`${res.status} ${path}`);
    await new Promise((done) => setTimeout(done, 15_000));
  }
}

/** `pages` pages of 2,500 candles ending at `end`. */
async function candles(market: string, timeframe: string, end: number, pages: number) {
  const out = new Map<number, Candle>();
  for (let i = 0, before = end; i < pages; i++) {
    const page: Candle[] = await get(`/v1/candles/${market}?timeframe=${timeframe}&endTime=${before}&limit=2500`);
    if (!page.length) break;
    for (const c of page) out.set(c.time, c);
    before = page[0].time - 1;
  }
  return [...out.values()].sort((a, b) => a.time - b.time);
}

async function main(end: number) {
  // per market: [lead ms, rate at each band]
  const baked: Record<string, [number, number[]][]> = {};
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const table = async (title: string, timeframe: string, pages: number, leads: [string, number][]) => {
    console.log(`\n${title}\n| market | lead | samples | ${BANDS.map((b) => `${b}%`).join(" | ")} |`);
    const worst = leads.map(() => BANDS.map(() => 100));
    for (const market of MARKETS) {
      const data = await candles(market, timeframe, end, pages);
      if (!data.length) continue;
      for (const [i, [label, lead]] of leads.entries()) {
        const rates = BANDS.map((b) => fillRate(data, lead, b));
        if (!rates[0]) continue;
        (baked[market] ??= []).push([lead, rates.map((r) => Math.round(r!.rate * 10) / 10)]);
        rates.forEach((r, j) => (worst[i][j] = Math.min(worst[i][j], r!.rate)));
        console.log(`| ${market} | ${label} | ${rates[0].samples} | ${rates.map((r) => r!.rate.toFixed(1)).join(" | ")} |`);
      }
      console.error(`${market} ${timeframe}: ${day(data[0].time)} to ${day(data.at(-1)!.time)}`);
    }
    leads.forEach(([label], i) => console.log(`| lowest | ${label} | | ${worst[i].map((r) => r.toFixed(1)).join(" | ")} |`));
  };

  console.log(`Fill rate (%) by limit band, data up to ${new Date(end).toISOString()}`);
  await table("Scheduled ahead (hourly marks)", "1h", 1, [["1h", 3_600_000], ["8h", 8 * 3_600_000], ["24h", 24 * 3_600_000], ["72h", 72 * 3_600_000]]);
  await table("Signing delay (minute marks)", "1m", 4, [["1m", 60_000], ["5m", 300_000], ["15m", 900_000]]);
  for (const leads of Object.values(baked)) leads.sort((a, b) => a[0] - b[0]);
  writeFileSync(new URL("../template/fill-rates.json", import.meta.url), JSON.stringify({ end, bands: BANDS, markets: baked }) + "\n");

  console.log("\nCost of walking the current book, bps from mid (one snapshot)\n| market | $10k | $100k | $1M |");
  for (const market of MARKETS) {
    const book: { bids: Level[]; asks: Level[] } = await get(`/v1/view/orderbook/${market}`);
    if (!book.bids.length || !book.asks.length) continue;
    const mid = (book.bids[0][0] + book.asks[0][0]) / 2;
    const cells = [1e4, 1e5, 1e6].map((usd) => {
      try {
        const bps = [1, -1].map((side) => Math.abs(fill((side * usd) / mid, book).avgFill / mid - 1) * 10_000);
        return Math.max(...bps).toFixed(1);
      } catch {
        return "thin";
      }
    });
    console.log(`| ${market} | ${cells.join(" | ")} |`);
  }
}

if (import.meta.main) await main(Number(process.argv[2]) || Date.now());
