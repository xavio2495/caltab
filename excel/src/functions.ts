// The sheet's functions over the last refresh. Same arguments and columns as the Google Sheet.
import { CONTENT } from "../../worker/template/template.ts";
import type { Cell } from "../../worker/src/google.ts";

const STALE_MS = 10 * 60_000;
const HEADERS = CONTENT.find(([range]) => range === "_caltab!A4:Y4")![1][0].slice(9, 18);

export type Snapshot = {
  asOf: number;
  markets: Record<string, any>;
  /** Positions by wallet; the first is the default one. */
  accounts: Map<string, any[]>;
  /** Drivers columns K to O by driver name. */
  hedges: Map<string, Cell[]>;
};

/** The relay's last answer for one prediction market, or why there is none. */
export type Market = { odds?: any; error?: string };

/** Shown in the cell as #N/A with this message. */
export class NotAvailable extends Error {}

const na = (why: string): never => {
  throw new NotAvailable(why);
};
const serial = (ms: number | null) => (ms === null ? "" : ms / 86_400_000 + 25_569);
const value = (v: unknown) => (v ?? "") as Cell;

function fresh(s: Snapshot | null, now: number): Snapshot {
  if (!s) return na("waiting for data (open the Caltab pane)");
  return now - s.asOf > STALE_MS ? na("data older than 10 minutes") : s;
}
const market = (s: Snapshot, symbol: string) => s.markets[symbol] ?? na(`unknown market ${symbol}`);
const marked = (s: Snapshot, symbol: string) => {
  const m = market(s, symbol);
  return m.mark === null ? na(`no mark for ${symbol}`) : m;
};
const positions = (s: Snapshot, wallet: string | null | undefined) => {
  const w = wallet || s.accounts.keys().next().value || "";
  return { wallet: w, list: s.accounts.get(w) ?? na("no positions for this wallet (set it in Settings)") };
};

export function functions(get: () => Snapshot | null, now: () => number = Date.now, pm: (id: string) => Market | undefined = () => undefined) {
  const data = () => fresh(get(), now());
  return {
    PERP_PRICE: (symbol: string): number => marked(data(), symbol).mark,

    PERP_QUOTE(symbol: string): Cell[][] {
      const m = marked(data(), symbol);
      return [[m.mark, value(m.index), serial(m.priceTime)]];
    },

    FUNDING(symbol: string): Cell[][] {
      const m = market(data(), symbol);
      if (m.fundingRatePct === null) return na(`no funding for ${symbol}`);
      return [[m.fundingRatePct, serial(m.nextFundingTime), m.fundingIntervalSeconds / 3600]];
    },

    POSITIONS(wallet?: string | null): Cell[][] {
      const { wallet: w, list } = positions(data(), wallet);
      if (!list.length) return na("no positions for this wallet (set it in Settings)");
      return [
        HEADERS as Cell[],
        ...list.map((p) => [
          w, p.subaccount, p.market, value(p.size), value(p.entry), value(p.mark), value(p.unrealizedPnl), value(p.initialMargin),
          // Phoenix reports -1 when there is no liquidation price.
          p.liquidationPrice > 0 ? p.liquidationPrice : "",
        ]),
      ];
    },

    LIQ_DISTANCE(wallet: string | null, symbol: string): Cell[][] {
      const out = positions(data(), wallet).list
        .filter((p) => p.market === symbol)
        .map((p) => (p.liquidationPrice > 0 && p.mark ? [(p.liquidationPrice / p.mark - 1) * 100] : [""]));
      return out.length && out[0][0] !== "" ? out : na("no liquidation price");
    },

    HEDGE(driver: string): Cell[][] {
      const [units, notional, avgFill, residual, status] = data().hedges.get(driver) ?? na(`no driver ${driver}`);
      return status === "ok" ? [[units, notional, avgFill, residual]] : na(String(status || "run sensitivities first"));
    },

    PM(id: string): Cell[][] {
      const { odds, error } = pm(id) ?? {};
      if (!odds || now() - odds.time > STALE_MS) return na(error ?? "waiting for data (open the Caltab pane)");
      // the Sheet's columns in its order, then the source
      return [[value(odds.yes), value(odds.no), odds.status, value(odds.question), serial(odds.time), odds.source]];
    },
  };
}
