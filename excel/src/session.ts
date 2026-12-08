// One refresh: the worker's tick over this workbook, then what the functions show.
import { LAYOUT as L } from "../../worker/template/template.ts";
import type { Cell, Sheets } from "../../worker/src/google.ts";
import type { Relay } from "../../worker/src/orders.ts";
import { restore } from "../../worker/src/sensitivity.ts";
import { tick } from "../../worker/src/sync.ts";
import type { Snapshot } from "./functions.ts";

// Live data the Google Sheet's formulas read. Here the functions hold it in memory, and
// writing it every refresh would wipe the undo history.
const UNREAD = new Set([L.meta, L.markets, L.positions, L.accounts]);

export function session(sheets: Sheets, relay: () => Relay) {
  let snapshot: Snapshot | null = null;
  const listeners = new Set<() => void>();
  let running: Promise<void> | null = null;

  async function once() {
    const seen: { wallet: string; state: any }[] = [];
    const call = relay();
    const capture: Relay = async (path, method, body) => {
      const result = await call(path, method, body);
      if (path.startsWith("/v1/state?")) seen.push({ wallet: new URLSearchParams(path.split("?")[1]).get("wallet") ?? "", state: result });
      return result;
    };
    // Excel is testnet only
    await sheets.set([["Settings!B3", [["testnet"]]]]);
    const quiet: Sheets = { ...sheets, set: (data, input) => sheets.set(data.filter(([range]) => !UNREAD.has(range)), input) };
    await tick(quiet, capture, null);
    const [names, hedges] = await sheets.get(["Drivers!A2:A51", "Drivers!K2:O51"]);
    snapshot = {
      asOf: seen[0].state.asOf,
      markets: seen[0].state.markets,
      accounts: new Map(seen.filter((x) => x.wallet).map((x) => [x.wallet, x.state.account?.positions ?? []])),
      hedges: new Map(names.flatMap((r, i): [string, Cell[]][] => (r[0] ? [[String(r[0]).trim(), hedges[i]]] : []))),
    };
  }

  return {
    get: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Never two ticks at once. Functions are re-evaluated even on failure, so old data turns #N/A. */
    refresh(): Promise<void> {
      running ??= once().finally(() => {
        running = null;
        for (const listener of listeners) listener();
      });
      return running;
    },
    /** Puts the cells back, then asks the tick to run the drivers. */
    async runSensitivities() {
      await running?.catch(() => {});
      await sheets.set([["Settings!B2", [[true]]]]);
      await this.refresh();
    },
    recover: () => restore(sheets),
  };
}
