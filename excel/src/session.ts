// One refresh: the worker's tick over this workbook, then what the functions show.
import { CONTENT, LAYOUT as L } from "../../worker/template/template.ts";
import type { Cell, Sheets } from "../../worker/src/google.ts";
import type { Relay } from "../../worker/src/orders.ts";
import { restore } from "../../worker/src/sensitivity.ts";
import { tick } from "../../worker/src/sync.ts";
import type { Market, Snapshot } from "./functions.ts";

// Live data the Google Sheet's formulas read. Here the functions hold it in memory, and
// writing it every refresh would wipe the undo history.
const UNREAD = new Set([L.meta, L.network, L.shareInUse, L.markets, L.positions, L.accounts]);

// Tabs the shared tick writes to only where they exist, so any of these may be the user's own.
const OPTIONAL = ["Recurring", "ModelCells", "Odds", "Intents", "Watches", "Alerts", "Policy"];

/** The workbook without those of them that lack our headings: the tick then neither reads nor writes them. */
function ours(sheets: Sheets, skipped: Set<string>): Sheets {
  return {
    ...sheets,
    async meta(fields) {
      const all = await sheets.meta(fields);
      const kept = [];
      for (const tab of all.sheets) {
        // Excel tab names ignore case
        const name = OPTIONAL.find((t) => t.toLowerCase() === tab.properties.title.toLowerCase());
        if (name) {
          const [range, [want]] = CONTENT.find(([r]) => r.startsWith(`${name}!A1`))!;
          const [got] = await sheets.get([range]);
          if (want.some((heading, i) => got[0]?.[i] !== heading)) {
            skipped.add(tab.properties.title);
            continue;
          }
        }
        kept.push(tab);
      }
      return { ...all, sheets: kept };
    },
  };
}

export function session(sheets: Sheets, relay: () => Relay, bound: () => boolean) {
  let snapshot: Snapshot | null = null;
  const listeners = new Set<() => void>();
  let running: Promise<void> | null = null;

  // prediction markets the formulas ask for, with how many cells ask
  const watched = new Map<string, number>();
  const markets = new Map<string, Market>();
  const skipped = new Set<string>();
  // nothing is read from or written to a workbook the user has not connected
  const connected = () => {
    if (!bound()) throw new Error('press "Connect this workbook" to sync this file');
  };
  const notify = () => {
    for (const listener of listeners) listener();
  };

  async function read(id: string) {
    try {
      markets.set(id, { odds: await relay()(`/v1/pm/${encodeURIComponent(id)}`) });
    } catch (e) {
      // the last answer stays until it is too old
      markets.set(id, { ...markets.get(id), error: (e as Error).message });
    }
  }

  async function once() {
    connected();
    const seen: { wallet: string; state: any }[] = [];
    const call = relay();
    const capture: Relay = async (path, method, body) => {
      const result = await call(path, method, body);
      if (path.startsWith("/v1/state?")) seen.push({ wallet: new URLSearchParams(path.split("?")[1]).get("wallet") ?? "", state: result });
      return result;
    };
    // Excel is testnet only
    await sheets.set([["Settings!B3", [["testnet"]]]]);
    skipped.clear();
    const checked = ours(sheets, skipped);
    const quiet: Sheets = { ...checked, set: (data, input) => sheets.set(data.filter(([range]) => !UNREAD.has(range)), input) };
    await tick(quiet, capture, null, false, "", null, "excel");
    const [names, hedges] = await sheets.get(["Drivers!A2:A51", "Drivers!K2:O51"]);
    // the model's drivers too; one of the same name in Drivers wins
    const tabs = (await checked.meta()).sheets.map((s: any) => s.properties.title);
    const [model] = tabs.includes("ModelCells") ? await sheets.get(["ModelCells!A2:M201"]) : [[]];
    const byDriver = new Map<string, Cell[]>(model.filter((r) => r[0] && r[1] === "driver").map((r) => [String(r[0]).trim(), r.slice(8, 13)]));
    names.forEach((r, i) => r[0] && byDriver.set(String(r[0]).trim(), hedges[i]));
    snapshot = {
      asOf: seen[0].state.asOf,
      markets: seen[0].state.markets,
      accounts: new Map(seen.filter((x) => x.wallet).map((x) => [x.wallet, x.state.account?.positions ?? []])),
      hedges: byDriver,
    };
  }

  return {
    get: () => snapshot,
    /** What the last refresh left alone, for the pane to say; empty when nothing was. */
    notice: () => (skipped.size ? `Left alone, headings differ from Caltab's: ${[...skipped].join(", ")}` : ""),
    market: (id: string) => markets.get(id),
    /** Reads a market now and on every readMarkets until the returned function is called. */
    watch(id: string) {
      watched.set(id, (watched.get(id) ?? 0) + 1);
      if (!markets.has(id)) {
        markets.set(id, {});
        read(id).then(notify);
      }
      return () => {
        const left = watched.get(id)! - 1;
        if (left) watched.set(id, left);
        else {
          watched.delete(id);
          markets.delete(id);
        }
      };
    },
    /** One at a time: keyless Jupiter allows few requests. */
    async readMarkets() {
      for (const id of [...watched.keys()]) await read(id);
      if (watched.size) notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Never two ticks at once. Functions are re-evaluated even on failure, so old data turns #N/A. */
    refresh(): Promise<void> {
      running ??= once().finally(() => {
        running = null;
        notify();
      });
      return running;
    },
    /** Puts the cells back, then asks the tick to run the drivers. */
    async runSensitivities() {
      connected();
      await running?.catch(() => {});
      await sheets.set([["Settings!B2", [[true]]]]);
      await this.refresh();
    },
    async recover() {
      connected();
      await restore(sheets);
    },
  };
}
