// Prediction-market odds, read only. Nothing here builds or sends a transaction.
// A Solana address is a PREDICT pm-AMM market account; any other id is a Jupiter prediction market.
import { createHash } from "node:crypto";
import { RowError } from "./rows.ts";

export type Status = "live" | "expired" | "resolved" | "unfunded" | "closed";
export type Odds = { source: "predict" | "jupiter"; status: Status; question: string | null; yes: number | null; no: number | null; time: number; sourceTime: number | null };

const PROGRAM = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
const MARKET = createHash("sha256").update("account:Market").digest().subarray(0, 8);
const JUPITER = "https://api.jup.ag/prediction/v1";

// Standard normal CDF, the approximation PREDICT's own app uses.
function cdf(z: number) {
  if (z < -8) return 0;
  if (z > 8) return 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + (z < 0 ? -erf : erf));
}

/** A live price, or the outcome once resolved. Anything else has no number. */
const settled = (status: Status, yes: number | null) => ({ status, yes, no: yes === null ? null : 1 - yes });

/** The market account's question, state and YES price, as PREDICT's app computes it. */
export function predictMarket(data: Buffer, now: number) {
  if (data.length < 379 || !data.subarray(0, 8).equals(MARKET)) throw new RowError(404, "not a PREDICT market");
  // unsigned fixed point with 48 fraction bits
  const fixed = (at: number) => Number(data.readBigUInt64LE(at) + (data.readBigUInt64LE(at + 8) << 64n)) / 2 ** 48;
  const end = Number(data.readBigInt64LE(184));
  const [lZero, x, y] = [fixed(192), fixed(208), fixed(224)];
  const accrued = Number(data.readBigInt64LE(240));
  const [resolved, winner] = [data[312] === 1, data[313]];
  // reserves are as of the last accrual, so they are paired with the liquidity of that moment
  const liquidity = lZero * Math.sqrt(Math.max(end - accrued, 1));

  const state = resolved
    ? winner === 1 || winner === 2 ? settled("resolved", winner === 1 ? 1 : 0) : settled("closed", null)
    : now >= end * 1000 ? settled("expired", null)
    : liquidity > 0 && (x > 0 || y > 0) ? settled("live", cdf((y - x) / liquidity))
    : settled("unfunded", null);

  const question = data.subarray(315, 379).toString("utf8").replace(/\0+$/, "") || null;
  return { question, ...state, sourceTime: accrued > 0 ? accrued * 1000 : null };
}

export function pmReader(env: NodeJS.ProcessEnv = process.env, request: typeof fetch = fetch) {
  // mainnet by default: these are public odds, shown only. The URL may carry a key, so it is never logged.
  const rpcUrl = env.PREDICT_RPC || "https://api.mainnet-beta.solana.com";
  const cache = new Map<string, { until: number; value: Promise<any> }>();
  const cached = <T>(key: string, ms: number, load: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    for (const [k, v] of cache) if (v.until <= Date.now()) cache.delete(k);
    const value = load();
    cache.set(key, { until: Date.now() + ms, value });
    value.catch(() => cache.delete(key));
    return value;
  };

  async function ask(url: string, init: RequestInit, name: string) {
    const res = await request(url, { ...init, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!res?.ok) throw new RowError(res && [404, 429].includes(res.status) ? res.status : 502, `${name} ${res?.status ?? "unreachable"}`);
    return res.json() as Promise<any>;
  }

  async function predict(id: string): Promise<Odds> {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [id, { encoding: "base64", commitment: "confirmed" }] });
    const reply = await ask(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body }, "predict rpc");
    // invalid params: shaped like an address but not one
    if (reply.error) throw new RowError(reply.error.code === -32602 ? 404 : 502, reply.error.code === -32602 ? "not a PREDICT market" : "predict rpc error");
    const account = reply.result.value;
    if (account?.owner !== PROGRAM) throw new RowError(404, "not a PREDICT market");
    const time = Date.now();
    return { source: "predict", ...predictMarket(Buffer.from(account.data[0], "base64"), time), time };
  }

  const jup = (path: string) => ask(`${JUPITER}${path}`, { headers: env.JUPITER_API_KEY ? { "x-api-key": env.JUPITER_API_KEY } : {} }, "jupiter");

  async function jupiter(id: string): Promise<Odds> {
    const market = await jup(`/markets/${id}`);
    const time = Date.now();
    // a market title alone can be just a strike, so the event's title goes first
    const event = market.eventId
      ? await cached(`event ${market.eventId}`, 3_600_000, () => jup(`/events/${encodeURIComponent(market.eventId)}`)).catch(() => null)
      : null;
    const title: string | undefined = event?.metadata?.title;
    // buy prices, as on the venue's buttons, in millionths of a dollar
    const price = (v: unknown) => (typeof v === "number" ? v / 1_000_000 : null);
    const state =
      market.result === "yes" || market.result === "no" ? settled("resolved", market.result === "yes" ? 1 : 0)
      : market.status !== "open" ? settled("closed", null)
      : typeof market.closeTime === "number" && time >= market.closeTime * 1000 ? settled("expired", null)
      : { status: "live" as const, yes: price(market.pricing?.buyYesPriceUsd), no: price(market.pricing?.buyNoPriceUsd) };
    return {
      source: "jupiter",
      question: !title ? null : market.title && market.title !== title ? `${title} | ${market.title}` : title,
      ...state,
      time,
      sourceTime: null,
    };
  }

  return (id: string): Promise<Odds> =>
    cached(id, 10_000, () => (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id) ? predict(id) : jupiter(id)));
}
