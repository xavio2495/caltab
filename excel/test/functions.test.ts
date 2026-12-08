import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { account, markets } from "../../relay/src/state.ts";
import { excelSheets } from "../src/excel-sheets.ts";
import { functions, NotAvailable, type Snapshot } from "../src/functions.ts";
import { register } from "../src/register.ts";
import { session } from "../src/session.ts";
import { fakeExcel } from "./fake-excel.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const fx = read("../../relay/test/fixtures/phoenix.json");
const wallet = fx.traderState.authority;
const AS_OF = 1_796_744_600_000;
const state = () => ({ asOf: AS_OF, markets: markets(fx.markets, fx.stats, null, AS_OF), account: account(fx.traderState, fx.markets, fx.stats) });

const snapshot: Snapshot = {
  asOf: AS_OF,
  markets: { ...state().markets, NIL: { mark: null, index: null, priceTime: null, fundingRatePct: null } },
  accounts: new Map([[wallet, [
    { subaccount: 0, market: "SOL", size: 2, entry: 100, mark: 100, unrealizedPnl: 0, initialMargin: null, liquidationPrice: 80 },
    { subaccount: 0, market: "BTC", size: 1, entry: 1, mark: 1, unrealizedPnl: 0, initialMargin: null, liquidationPrice: null },
  ]]]),
  hedges: new Map([["tariff", [110_000, 41_800, 0.38, 0, "ok"]], ["old", ["", "", "", "", "stale: model changed, run sensitivities"]]]),
};
const f = functions(() => snapshot, () => AS_OF + 1000);

test("values come from the snapshot and nulls are never invented", () => {
  assert.equal(f.PERP_PRICE("SOL"), snapshot.markets.SOL.mark);
  assert.equal(f.PERP_QUOTE("SOL")[0].length, 3);
  assert.equal(f.FUNDING("SOL")[0][2], snapshot.markets.SOL.fundingIntervalSeconds / 3600);
  assert.equal(f.POSITIONS()[0].length, 9);
  assert.deepEqual(f.POSITIONS(wallet)[2].slice(7), ["", ""]);
  assert.equal(Math.round(Number(f.LIQ_DISTANCE("", "SOL")[0][0])), -20);
  assert.deepEqual(f.HEDGE("tariff"), [[110_000, 41_800, 0.38, 0]]);
  for (const bad of [() => f.PERP_PRICE("NIL"), () => f.PERP_PRICE("XXX"), () => f.FUNDING("NIL"), () => f.LIQ_DISTANCE(wallet, "BTC"), () => f.POSITIONS("other"), () => f.HEDGE("old"), () => f.HEDGE("none")])
    assert.throws(bad, NotAvailable);
});

test("old or missing data is not available", () => {
  assert.throws(() => functions(() => snapshot, () => AS_OF + 11 * 60_000).PERP_PRICE("SOL"), /older than 10 minutes/);
  assert.throws(() => functions(() => null).PERP_PRICE("SOL"), /waiting/);
});

test("a refresh streams new values into registered functions", async () => {
  const x = fakeExcel(["Settings", "Drivers", "Orders", "Audit", "_caltab"]);
  x.put("Settings!B1", wallet);
  x.put("Settings!B3", "mainnet");
  const asked: string[] = [];
  const live = session(excelSheets(x), () => async (path) => {
    asked.push(path);
    return path === "/v1/rows" ? { rows: [] } : { ...state(), asOf: Date.now() };
  }, () => true);
  const handlers: Record<string, (...a: any[]) => void> = {};
  class CellError {
    code: string;
    constructor(code: string) {
      this.code = code;
    }
  }
  register({ associate: (n: string, h: any) => (handlers[n] = h), Error: CellError, ErrorCode: { notAvailable: "#N/A" } }, live);
  const results: unknown[] = [];
  const invocation: any = { setResult: (v: unknown) => results.push(v) };
  handlers.PERP_PRICE("SOL", invocation);
  await live.refresh();
  assert.ok(results[0] instanceof CellError);
  assert.equal(results[1], state().markets.SOL.mark);
  assert.match(asked[0], /network=testnet/);
  invocation.onCanceled();
  await live.refresh();
  assert.equal(results.length, 2);
});

test("the metadata lists exactly the functions, with the same arguments", () => {
  const meta = read("../src/functions.json").functions;
  assert.deepEqual(meta.map((m: any) => m.id), Object.keys(f));
  for (const m of meta) assert.equal(m.parameters.length, (f as any)[m.id].length, m.id);
});
