// The relay's treasury limits beside what today's orders take of them. Shown only: they are set on
// the relay, so editing a sheet or a page cannot loosen them.
import type { ApiError, Cell, Sheets } from "./google.ts";
import type { Relay } from "./orders-core.ts";

export type PolicyLine = { market: string; perOrderUsd: number | null; perDayUsd: number | null; usedUsd: number; leftUsd: number | null };

export async function policyLines(relay: Relay) {
  const { policy, today } = await relay("/v1/policy");
  const line = (market: string, limit: any, usedUsd: number): PolicyLine => ({
    market, usedUsd,
    perOrderUsd: limit?.perOrderUsd ?? null,
    perDayUsd: limit?.perDayUsd ?? null,
    leftUsd: limit?.perDayUsd === undefined ? null : Math.max(0, Math.round((limit.perDayUsd - usedUsd) * 100) / 100),
  });
  const markets = [...new Set([...Object.keys(policy.markets ?? {}), ...Object.keys(today.markets)])].sort();
  return {
    day: String(today.day),
    lines: [line("all markets", policy, today.totalUsd), ...markets.map((m) => line(m, policy.markets?.[m], today.markets[m] ?? 0))],
  };
}

export async function policyTab(s: Sheets, relay: Relay) {
  if (!(await s.meta()).sheets.some((x: any) => x.properties.title === "Policy")) return;
  const blank = Array.from({ length: 101 }, () => ["", "", "", "", ""] as Cell[]);
  try {
    const { day, lines } = await policyLines(relay);
    lines.slice(0, 101).forEach((l, i) => (blank[i] = [l.market, l.perOrderUsd ?? "", l.perDayUsd ?? "", l.usedUsd, l.leftUsd ?? ""]));
    await s.set([["Policy!A2:E102", blank], ["Policy!G1", [[`UTC day ${day}. Limits are set on the relay (PUT /v1/policy); an empty cell means no limit.`]]]]);
  } catch (e) {
    // numbers that can no longer be read are not left standing
    const why = (e as ApiError).status === 404 ? "this relay has no treasury limits" : `limits not read: ${(e as Error).message}`;
    await s.set([["Policy!A2:E102", blank], ["Policy!G1", [[why]]]]);
  }
}
