// Read-only relay API. It holds no key and calls only Phoenix.
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { account, markets } from "./state.ts";

const PHOENIX = process.env.PHOENIX_API_URL || "https://perp-api.phoenix.trade";
const sha = (s: string) => createHash("sha256").update(s).digest();

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function relay(token: string, get: (path: string) => Promise<any> = phoenix) {
  if (token.length < 32) throw new Error("RELAY_TOKEN must be at least 32 characters");
  const want = sha(`Bearer ${token}`);
  const cache = new Map<string, { until: number; value: Promise<any> }>();
  // Shared cache for exchange-wide data, so refreshes do not run into Phoenix rate limits.
  const cached = (path: string, ms: number) => {
    const hit = cache.get(path);
    if (hit && hit.until > Date.now()) return hit.value;
    const value = get(path);
    cache.set(path, { until: Date.now() + ms, value });
    value.catch(() => cache.delete(path));
    return value;
  };

  async function route(url: URL) {
    if (url.pathname === "/v1/state") {
      const wallet = url.searchParams.get("wallet");
      if (wallet && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) throw new HttpError(400, "bad wallet");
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
    throw new HttpError(404, "not found");
  }

  return createServer(async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      if (!timingSafeEqual(sha(req.headers.authorization ?? ""), want)) throw new HttpError(401, "unauthorized");
      if (req.method !== "GET") throw new HttpError(405, "method not allowed");
      send(200, await route(new URL(req.url ?? "/", "http://relay")));
    } catch (e) {
      const err = e as HttpError;
      if (!err.status) console.error(err.message);
      send(err.status ?? 502, { error: err.status ? err.message : "upstream error" });
    }
  });
}

async function phoenix(path: string) {
  const res = await fetch(PHOENIX + path, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new HttpError([404, 429].includes(res.status) ? res.status : 502, `phoenix ${res.status}`);
  return res.json();
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 8787);
  relay(process.env.RELAY_TOKEN ?? "").listen(port, () => console.log(`relay on :${port}`));
}
