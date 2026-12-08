// The owner's treasury limits on order value (units × limit price), for orders from every source.
// Reduce-only orders are outside them: a limit must never stop risk being closed.

export type Policy = { perDayUsd?: number; markets?: Record<string, { perOrderUsd?: number; perDayUsd?: number }> };
// day: the UTC day an order counts on, or null while it counts on none
export type Counted = { market: string; usd: number; day: string | null };

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const cents = (usd: number) => Math.round(usd * 100) / 100;

/** Why this is not a policy, or null. */
export function badPolicy(body: any): string | null {
  const object = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
  const limits = (v: any, keys: string[]) =>
    object(v) && Object.entries(v).every(([k, n]) => keys.includes(k) && typeof n === "number" && Number.isFinite(n) && n >= 0);
  if (!object(body)) return "a policy is an object";
  const { markets = {}, ...whole } = body;
  if (!limits(whole, ["perDayUsd"])) return "a policy has perDayUsd and markets; limits are USD, 0 or more";
  if (!object(markets) || Object.keys(markets).length > 100) return "markets is an object of at most 100";
  for (const [market, v] of Object.entries(markets))
    if (!/^[A-Z0-9]{1,16}$/.test(market) || !limits(v, ["perOrderUsd", "perDayUsd"]))
      return `markets.${market}: an upper-case symbol with perOrderUsd and perDayUsd`;
  return null;
}

export function usage(counted: Counted[], day: string) {
  const markets: Record<string, number> = {};
  let totalUsd = 0;
  for (const c of counted) {
    if (c.day !== day) continue;
    totalUsd += c.usd;
    markets[c.market] = cents((markets[c.market] ?? 0) + c.usd);
  }
  return { day, totalUsd: cents(totalUsd), markets };
}

/** Why this order is over the policy, naming the rule and what is left, or null. */
export function breach(policy: Policy, others: Counted[], order: Counted): string | null {
  const limit = policy.markets?.[order.market];
  const over = (usd: number) => usd > 1e-9;
  const size = `this order is ${cents(order.usd)} USD`;
  if (limit?.perOrderUsd !== undefined && over(order.usd - limit.perOrderUsd))
    return `policy: ${order.market} per order limit is ${limit.perOrderUsd} USD; ${size}`;
  if (order.day === null) return null;
  const used = usage(others, order.day);
  for (const [rule, max, spent] of [
    [`${order.market} per day`, limit?.perDayUsd, used.markets[order.market] ?? 0],
    ["all markets per day", policy.perDayUsd, used.totalUsd],
  ] as const)
    if (max !== undefined && over(spent + order.usd - max))
      return `policy: ${rule} limit is ${max} USD on ${order.day} UTC, ${cents(Math.max(0, max - spent))} USD left; ${size}`;
  return null;
}

/** A policy as a sentence, for the tenant's log. */
export function sentence(policy: Policy): string {
  const usd = (n: number) => `${n.toLocaleString("en-US")} USD`;
  const parts = [
    ...(policy.perDayUsd === undefined ? [] : [`all markets ${usd(policy.perDayUsd)} a day`]),
    ...Object.entries(policy.markets ?? {}).flatMap(([market, l]) => {
      const set = [l.perOrderUsd === undefined ? "" : `${usd(l.perOrderUsd)} an order`, l.perDayUsd === undefined ? "" : `${usd(l.perDayUsd)} a day`].filter(Boolean);
      return set.length ? [`${market} ${set.join(", ")}`] : [];
    }),
  ];
  return parts.length ? `Limits set: ${parts.join("; ")}` : "Limits removed";
}
