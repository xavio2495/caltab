// Relay API. It holds no key and calls only Phoenix.
import { createHash, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { RowError, rowStore } from "./rows.ts";
import { account, markets } from "./state.ts";

const PHOENIX = process.env.PHOENIX_API_URL || "https://perp-api.phoenix.trade";
const sha = (s: string) => createHash("sha256").update(s).digest();

export function relay(
  token: string,
  get: (path: string) => Promise<any> = phoenix,
  { db = ":memory:", publicUrl = "http://localhost:8787", bandPct = 2 } = {},
) {
  if (token.length < 32) throw new Error("RELAY_TOKEN must be at least 32 characters");
  const want = sha(`Bearer ${token}`);
  const rows = rowStore(db, token, publicUrl, bandPct);
  const cache = new Map<string, { until: number; value: Promise<any> }>();
  // Shared cache for exchange-wide data, so refreshes do not run into Phoenix rate limits.
  const cached = (path: string, ms: number) => {
    const hit = cache.get(path);
    if (hit && hit.until > Date.now()) return hit.value;
    for (const [k, v] of cache) if (v.until <= Date.now()) cache.delete(k);
    const value = get(path);
    cache.set(path, { until: Date.now() + ms, value });
    value.catch(() => cache.delete(path));
    return value;
  };

  async function route(method: string, url: URL, req: IncomingMessage) {
    const row = url.pathname.match(/^\/v1\/rows\/([0-9a-f]{12})$/);
    if (row && method === "DELETE") return rows.delete(row[1]);
    if (row && method === "PUT") {
      const body = await json(req);
      const [snapshot, stats] = await Promise.all([cached("/v1/exchange/snapshot", 60_000), cached("/v1/markets/stats/latest", 2_000)]);
      const venue = { exchange: snapshot.exchange, markets: Object.values(snapshot.markets) as any[] };
      return rows.put(row[1], body, venue, (m) => stats.markets.find((s: any) => s.symbol === m)?.mark_price);
    }
    if (method !== "GET") throw new RowError(405, "method not allowed");
    if (url.pathname === "/v1/rows") return { rows: rows.list() };
    if (url.pathname === "/v1/state") {
      const wallet = url.searchParams.get("wallet");
      if (wallet && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) throw new RowError(400, "bad wallet");
      const symbols = url.searchParams.get("markets")?.split(",") ?? null;
      const [list, stats, state] = await Promise.all([
        cached("/v1/view/exchange/markets", 60_000),
        cached("/v1/markets/stats/latest", 2_000),
        wallet ? cached(`/v1/trader/state/${wallet}`, 2_000) : null,
      ]);
      return {
        asOf: Date.now(),
        markets: markets(list, stats.markets, symbols, Date.now()),
        account: state ? account(state, list, stats.markets) : null,
      };
    }
    const book = url.pathname.match(/^\/v1\/book\/([A-Za-z0-9]{1,16})$/);
    if (book) {
      const { symbol, slot, bids, asks } = await cached(`/v1/view/orderbook/${book[1]}`, 2_000);
      return { asOf: Date.now(), market: symbol, slot, bids, asks };
    }
    throw new RowError(404, "not found");
  }

  return createServer(async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      if (!timingSafeEqual(sha(req.headers.authorization ?? ""), want)) throw new RowError(401, "unauthorized");
      send(200, await route(req.method ?? "GET", new URL(req.url ?? "/", "http://relay"), req));
    } catch (e) {
      const err = e as RowError;
      if (!err.status) console.error(err.message);
      send(err.status ?? 502, { error: err.status ? err.message : "upstream error" });
    }
  });
}

async function json(req: IncomingMessage) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 4096) throw new RowError(400, "body too large");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new RowError(400, "body is not JSON");
  }
}

async function phoenix(path: string) {
  const res = await fetch(PHOENIX + path, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new RowError([404, 429].includes(res.status) ? res.status : 502, `phoenix ${res.status}`);
  return res.json();
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 8787);
  const dir = process.env.DATA_DIR || "data";
  mkdirSync(dir, { recursive: true });
  relay(process.env.RELAY_TOKEN ?? "", phoenix, {
    db: `${dir}/rows.db`,
    publicUrl: process.env.PUBLIC_URL || `http://localhost:${port}`,
    bandPct: Number(process.env.ROW_BAND_PCT || 2),
  }).listen(port, () => console.log(`relay on :${port}`));
}
