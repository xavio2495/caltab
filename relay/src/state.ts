// Maps Phoenix public API responses to the shape in schema/state.schema.json.
// A value Phoenix does not give is null, never a stand-in number.

const num = (v: unknown): number | null => {
  const n = Number(typeof v === "object" && v !== null ? (v as { ui: unknown }).ui : (v ?? NaN));
  return Number.isFinite(n) ? n : null;
};

// Phoenix reports -1 when no price would liquidate the position.
const price = (v: unknown) => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};

export function markets(list: any[], stats: any[], symbols: string[] | null, now: number) {
  const bySymbol = new Map(stats.map((s) => [s.symbol, s]));
  const out: Record<string, unknown> = {};
  for (const m of list) {
    if (symbols && !symbols.includes(m.symbol)) continue;
    const s = bySymbol.get(m.symbol);
    const every: number = m.fundingIntervalSeconds;
    out[m.symbol] = {
      status: m.marketStatus,
      mark: num(s?.mark_price),
      index: num(s?.oracle_price),
      priceTime: s ? Number(s.timestamp_ms) : null,
      fundingRatePct: num(s?.current_funding_rate),
      fundingIntervalSeconds: every,
      nextFundingTime: (Math.floor(now / 1000 / every) + 1) * every * 1000,
      takerFee: m.takerFee,
      tickSizeUsd: (m.tickSize * 10 ** m.baseLotsDecimals) / 1e6,
      lotSize: 10 ** -m.baseLotsDecimals,
    };
  }
  return out;
}

export function account(state: any, list: any[], stats: any[]) {
  const decimals = new Map(list.map((m) => [m.symbol, m.baseLotsDecimals]));
  const marks = new Map(stats.map((s) => [s.symbol, num(s.mark_price)]));
  const positions: unknown[] = [];
  const subaccounts = state.snapshot.subaccounts.map((sub: any) => {
    const margin = sub.margin;
    for (const p of sub.positions ?? []) {
      const d = decimals.get(p.symbol);
      const size = d === undefined ? null : Number(p.basePositionLots) / 10 ** d;
      const entry = num(p.entryPriceUsd);
      const mark = marks.get(p.symbol) ?? null;
      const pm = margin?.positions?.[p.symbol];
      positions.push({
        subaccount: sub.subaccountIndex,
        market: p.symbol,
        size,
        entry,
        mark,
        unrealizedPnl: size === null || entry === null || mark === null ? null : size * (mark - entry),
        initialMargin: num(pm?.initialMargin),
        maintenanceMargin: num(pm?.maintenanceMargin),
        liquidationPrice: price(pm?.liquidationPrice),
      });
    }
    return {
      subaccount: sub.subaccountIndex,
      // Quote lots (millionths of a USDC), despite being documented as a decimal.
      collateral: num(sub.collateral) === null ? null : Number(sub.collateral) / 1e6,
      effectiveCollateral: num(margin?.effectiveCollateral),
      initialMargin: num(margin?.initialMargin),
      maintenanceMargin: num(margin?.maintenanceMargin),
      unrealizedPnl: num(margin?.unrealizedPnl),
      riskTier: margin?.riskTier ?? null,
    };
  });
  return { wallet: state.authority, slot: state.slot, subaccounts, positions };
}
