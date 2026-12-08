// The look of the tabs: black and white, with green and red only for up and down.
// Everything here is formatting; no cell value is written by these requests.
import { readFileSync } from "node:fs";

export const HISTORY_MARKETS = ["SOL", "BTC", "ETH", "GOLD", "SPY", "EURUSD"];
export const HISTORY_ROWS = 120;
const FILLS: { bands: number[]; markets: Record<string, [number, number[]][]> } = JSON.parse(readFileSync(new URL("./fill-rates.json", import.meta.url), "utf8"));

const gray = (v: number) => ({ red: v, green: v, blue: v });
const INK = gray(0.07);
const WHITE = gray(1);
const RED = { red: 0.7, green: 0.11, blue: 0.11 };
const GREEN = { red: 0.08, green: 0.45, blue: 0.2 };
const TINT = { red: { red: 0.98, green: 0.88, blue: 0.88 }, green: { red: 0.88, green: 0.95, blue: 0.89 }, blue: { red: 0.88, green: 0.92, blue: 0.97 }, gray: gray(0.93) };

const lead = (ms: number) => (ms < 3_600_000 ? `${ms / 60_000}m` : `${ms / 3_600_000}h`);

/** The Dashboard's own cells, rewritten on every setup. */
export const DASHBOARD: [string, (string | number)[][]][] = [
  // heads the price history; the worker records one only where this is present
  ["_caltab!A399:G399", [["time", ...HISTORY_MARKETS]]],
  // what the charts plot: Sheets starts a value axis at zero, which flattens a price; its change does not
  ["_caltab!I399:N399", [[...HISTORY_MARKETS]]],
  ["_caltab!I400", [['=ARRAYFORMULA(IF(B400:G519="", "", (B400:G519/B400:G400-1)*100))']]],
  ["Dashboard!A1:D1", [["market", "mark", "funding %", "last two hours"]]],
  [
    "Dashboard!A2:D7",
    HISTORY_MARKETS.map((m, i) => {
      const column = String.fromCharCode(66 + i);
      const at = (c: string) => `=IFERROR(XLOOKUP("${m}", _caltab!$A$5:$A$304, _caltab!$${c}$5:$${c}$304), "")`;
      return [m, at("B"), at("E"), `=IFERROR(SPARKLINE(_caltab!${column}400:${column}519), "")`];
    }),
  ],
  ["Dashboard!A9", [["Past fill rate % for a SOL limit this far from the mark, by how far ahead"]]],
  [
    "Dashboard!A10",
    [
      ["ahead", ...FILLS.bands.map((b) => `${b}% band`)],
      ...(FILLS.markets.SOL ?? []).map(([ms, rates]) => [lead(ms), ...rates]),
    ],
  ],
];

const NOTES: Record<string, string> = {
  Settings: "Your wallet's public address, and what the sheet shows. Never type a private key or seed phrase anywhere.",
  Drivers: "Name a driver cell and a target cell of your model, then tick 'run sensitivities' in Settings.",
  Orders: "One order per row. Every order is signed in your own wallet from its link.",
  Intents: "Write an order in words, read what was understood, tick 'create'.",
  Recurring: "Each line adds one dated order per day or week.",
  Watches: "Tells you when a level is crossed. It never trades.",
  Alerts: "Watches that have fired, newest first.",
  Odds: "Prediction-market odds, read only.",
  Audit: "Filled orders re-read from the chain through the relay.",
  Risk: "Funding, shocks and liquidation distance. Shock sizes in row 6 are yours to change.",
  Dashboard: "Charts of what the worker writes.",
  ModelCells: "Name cells, write formulas with those names, mark drivers and one target. Say \"hedge <driver>\" anywhere.",
};

type Format = "usd" | "pct" | "rate" | "units" | "time" | "clock" | "int";
const PATTERN: Record<Format, { type: string; pattern: string }> = {
  usd: { type: "NUMBER", pattern: "#,##0.00" },
  pct: { type: "NUMBER", pattern: "0.00" },
  // hourly funding is around a thousandth of a percent
  rate: { type: "NUMBER", pattern: "0.00000" },
  units: { type: "NUMBER", pattern: "#,##0.####" },
  time: { type: "DATE_TIME", pattern: "yyyy-mm-dd hh:mm" },
  clock: { type: "TIME", pattern: "hh:mm" },
  int: { type: "NUMBER", pattern: "0" },
};

type Tab = {
  /** zero-based header rows */
  header: number[];
  frozen?: [rows: number, cols: number];
  widths: number[];
  /** columns by letter, from row `from` (zero-based) */
  formats?: [cols: string, format: Format, from?: number][];
  lists?: [col: string, values: string[]][];
  checks?: [col: string, rows: number][];
  /** columns the worker writes: editing them only warns */
  written?: string[];
};

const SIDE = ["buy", "sell"];
const MODE = ["sign", "presigned"];
const ORDER_MODE = [...MODE, "tap (quick button)"];
const TABS: Record<string, Tab> = {
  Settings: { header: [], widths: [330, 420, 260] },
  Drivers: {
    header: [0], frozen: [1, 1], widths: [110, 110, 120, 70, 110, 130, 140, 80, 80, 90, 110, 100, 90, 100, 220, 90],
    formats: [["H", "usd"], ["I", "units"], ["K", "units"], ["L:N", "usd"]], lists: [["C", ["binary", "continuous"]]], checks: [["P", 50]], written: ["H:O"],
  },
  Orders: {
    header: [0], frozen: [1, 2], widths: [100, 70, 60, 80, 80, 130, 130, 90, 70, 70, 110, 240, 220, 80, 70, 50, 220, 130, 90, 120],
    formats: [["D", "units"], ["E", "usd"], ["F:G", "time"], ["J", "units"], ["N", "usd"], ["O", "units"], ["P", "usd"], ["R", "time"], ["S", "pct"]],
    lists: [["C", SIDE], ["H", ORDER_MODE]], checks: [["I", 100]], written: ["A", "K:T"],
  },
  Intents: { header: [0], frozen: [1, 0], widths: [420, 520, 130, 70, 110], checks: [["D", 50]], written: ["B:C", "E"] },
  Recurring: {
    header: [0], frozen: [1, 1], widths: [100, 70, 90, 90, 80, 70, 80, 90, 90, 90, 70, 50, 130, 100, 280],
    formats: [["F", "clock"], ["G:H", "int"], ["I", "pct"], ["M", "time"]],
    lists: [["C", ["reduce", "buy", "sell", "target"]], ["E", ["daily", "mon", "tue", "wed", "thu", "fri", "sat", "sun"]], ["J", MODE]], checks: [["L", 50]], written: ["A", "M:O"],
  },
  Watches: {
    header: [0], frozen: [1, 0], widths: [100, 110, 130, 100, 120, 80, 60, 160, 60, 60, 130, 90, 200], formats: [["K", "time"]],
    lists: [["C", ["price_above", "price_below", "funding_above", "funding_below", "liq_below", "pm_yes_above", "pm_yes_below", "time"]]], checks: [["G", 50]], written: ["A", "I:M"],
  },
  Alerts: { header: [0], frozen: [1, 0], widths: [130, 100, 420, 130, 220], formats: [["A", "time"]], written: ["A:E"] },
  Odds: { header: [0], frozen: [1, 0], widths: [260, 90, 60, 60, 420, 130], formats: [["C:D", "pct"], ["F", "time"]], written: ["B:F"] },
  Audit: { header: [1], frozen: [2, 1], widths: [110, 160, 70, 60, 80, 80, 360, 180], formats: [["E", "units", 2], ["F", "usd", 2]], written: ["A:H"] },
  Risk: {
    header: [5, 108], frozen: [0, 1], widths: [220, 120, 80, 80, 80, 80, 80, 90, 80, 90, 90, 80, 80, 80, 80, 80, 80, 80, 80, 80, 80],
    formats: [["D", "units", 6], ["E:I", "usd", 6], ["J", "pct", 6], ["K", "rate", 6], ["L:P", "usd", 6], ["Q:U", "pct", 6], ["B", "usd", 1]],
  },
  ModelCells: {
    header: [0], frozen: [1, 1], widths: [140, 90, 100, 260, 110, 100, 70, 100, 100, 100, 90, 100, 240], formats: [["H", "units"], ["I", "units"], ["J:L", "usd"]],
    lists: [["B", ["driver", "line", "target", "hedge"]], ["F", ["binary", "continuous"]]], written: ["H:M"],
  },
  Dashboard: { header: [0, 9], widths: [90, 90, 90, 160, 80, 80], formats: [["B", "usd", 1], ["C", "rate", 1]], written: ["A:F"] },
};

const column = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Requests that style the Caltab tabs, replacing what an earlier setup put there. */
export function styleRequests(found: any[]): unknown[] {
  const out: unknown[] = [];
  const ids = new Map<string, number>(found.map((x) => [x.properties.title, x.properties.sheetId]));
  const grid = (tab: string, row: number, rows: number, col: number, cols = 1) => ({
    sheetId: ids.get(tab), startRowIndex: row, endRowIndex: row + rows, startColumnIndex: col, endColumnIndex: col + cols,
  });
  const span = (tab: string, cols: string, row: number, rows: number) => {
    const [a, b = a] = cols.split(":");
    return grid(tab, row, rows, column(a), column(b) - column(a) + 1);
  };
  const cell = (range: object, format: object, fields: string) => out.push({ repeatCell: { range, cell: { userEnteredFormat: format }, fields } });

  // what an earlier setup added to these tabs goes first, so nothing piles up
  for (const sheet of found) {
    if (!TABS[sheet.properties.title] && sheet.properties.title !== "_caltab") continue;
    for (let i = (sheet.conditionalFormats?.length ?? 0) - 1; i >= 0; i--) out.push({ deleteConditionalFormatRule: { sheetId: sheet.properties.sheetId, index: i } });
    for (const b of sheet.bandedRanges ?? []) out.push({ deleteBanding: { bandedRangeId: b.bandedRangeId } });
    for (const p of sheet.protectedRanges ?? []) if (p.description === "Caltab") out.push({ deleteProtectedRange: { protectedRangeId: p.protectedRangeId } });
    for (const c of sheet.charts ?? []) if (sheet.properties.title === "Dashboard") out.push({ deleteEmbeddedObject: { objectId: c.chartId } });
  }

  for (const [title, tab] of Object.entries(TABS)) {
    const sheetId = ids.get(title);
    if (sheetId === undefined) continue;
    const [frozenRowCount, frozenColumnCount] = tab.frozen ?? [0, 0];
    out.push({
      updateSheetProperties: {
        properties: { sheetId, gridProperties: { frozenRowCount, frozenColumnCount }, tabColorStyle: { rgbColor: ["Orders", "Risk", "Dashboard"].includes(title) ? INK : gray(0.6) } },
        fields: "gridProperties(frozenRowCount,frozenColumnCount),tabColorStyle",
      },
    });
    tab.widths.forEach((pixelSize, i) =>
      out.push({ updateDimensionProperties: { range: { sheetId, dimension: "COLUMNS", startIndex: i, endIndex: i + 1 }, properties: { pixelSize }, fields: "pixelSize" } }),
    );
    for (const row of tab.header) {
      cell(grid(title, row, 1, 0, tab.widths.length), { backgroundColor: INK, textFormat: { foregroundColor: WHITE, bold: true }, verticalAlignment: "MIDDLE", wrapStrategy: "WRAP" }, "userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy)");
    }
    for (const [cols, format, from = 1] of tab.formats ?? []) {
      cell(span(title, cols, from, title === "Risk" && from === 1 ? 1 : 200), { numberFormat: PATTERN[format], horizontalAlignment: "RIGHT" }, "userEnteredFormat(numberFormat,horizontalAlignment)");
    }
    for (const [col, values] of tab.lists ?? []) {
      out.push({ setDataValidation: { range: span(title, col, 1, 100), rule: { condition: { type: "ONE_OF_LIST", values: values.map((v) => ({ userEnteredValue: v })) }, showCustomUi: true, strict: false } } });
    }
    for (const [col, rows] of tab.checks ?? []) out.push({ setDataValidation: { range: span(title, col, 1, rows), rule: { condition: { type: "BOOLEAN" } } } });
    for (const cols of tab.written ?? []) {
      out.push({ addProtectedRange: { protectedRange: { range: span(title, cols, 1, 200), description: "Caltab", warningOnly: true } } });
    }
    if (tab.header.length === 1 && title !== "Risk") {
      out.push({ addBanding: { bandedRange: { range: grid(title, tab.header[0], 101, 0, tab.widths.length), rowProperties: { headerColor: INK, firstBandColor: WHITE, secondBandColor: gray(0.965) } } } });
    }
    out.push({ updateCells: { range: grid(title, 0, 1, 0), rows: [{ values: [{ note: NOTES[title] }] }], fields: "note" } });
  }

  const settings = ids.get("Settings");
  if (settings !== undefined) {
    cell(grid("Settings", 0, 5, 0), { textFormat: { bold: true } }, "userEnteredFormat.textFormat.bold");
    for (const row of [1, 4]) out.push({ setDataValidation: { range: grid("Settings", row, 1, 1), rule: { condition: { type: "BOOLEAN" } } } });
    out.push({ setDataValidation: { range: grid("Settings", 2, 1, 1), rule: { condition: { type: "ONE_OF_LIST", values: [{ userEnteredValue: "testnet" }, { userEnteredValue: "mainnet" }] }, strict: true, showCustomUi: true } } });
  }
  if (ids.has("Audit")) out.push({ setDataValidation: { range: grid("Audit", 0, 1, 1), rule: { condition: { type: "BOOLEAN" } } } });

  const rule = (tab: string, range: object, formula: string, format: object) => {
    if (ids.has(tab)) out.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [range], booleanRule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: formula }] }, format } } } });
  };
  const status = grid("Orders", 1, 100, 10);
  rule("Orders", status, '=$K2="pending"', { textFormat: { bold: true } });
  rule("Orders", status, '=OR($K2="signed", $K2="sent")', { backgroundColor: TINT.blue });
  rule("Orders", status, '=$K2="filled"', { backgroundColor: TINT.green, textFormat: { foregroundColor: GREEN, bold: true } });
  rule("Orders", status, '=OR($K2="missed", $K2="cancelled", LEFT($K2,3)="ran")', { backgroundColor: TINT.gray, textFormat: { foregroundColor: gray(0.4) } });
  rule("Orders", grid("Orders", 1, 100, 0, 20), '=$K2="refused"', { backgroundColor: TINT.red });
  rule("Intents", grid("Intents", 1, 50, 1), '=LEFT($B2,11)="[NEEDS FIX]"', { backgroundColor: TINT.red, textFormat: { foregroundColor: RED } });
  rule("Audit", grid("Audit", 2, 998, 0, 8), '=$B3="verified"', { backgroundColor: TINT.green });
  rule("Audit", grid("Audit", 2, 998, 0, 8), '=LEFT($B3,8)="MISMATCH"', { backgroundColor: TINT.red });
  // profit and loss: positions, funding and the shock columns
  for (const [cols, first] of [["G", "G7"], ["K:P", "K7"]] as const) {
    rule("Risk", span("Risk", cols, 6, 100), `=AND(ISNUMBER(${first}), ${first}<0)`, { textFormat: { foregroundColor: RED } });
    rule("Risk", span("Risk", cols, 6, 100), `=AND(ISNUMBER(${first}), ${first}>0)`, { textFormat: { foregroundColor: GREEN } });
  }
  // under 10% from liquidation
  rule("Risk", span("Risk", "J", 6, 100), "=AND(ISNUMBER(J7), ABS(J7)<10)", { backgroundColor: TINT.red, textFormat: { foregroundColor: RED, bold: true } });
  // added last, so it wins: stale numbers never look live
  rule("Risk", grid("Risk", 0, 320, 0, 21), "=NOW()-$B$1>10/1440", { backgroundColor: gray(0.85), textFormat: { foregroundColor: gray(0.5), strikethrough: true } });

  if (ids.has("_caltab")) cell(grid("_caltab", 399, HISTORY_ROWS, 0), { numberFormat: { type: "TIME", pattern: "HH:mm" } }, "userEnteredFormat.numberFormat");
  out.push(...charts(ids));
  return out;
}

function charts(ids: Map<string, number>) {
  const dashboard = ids.get("Dashboard");
  const data = ids.get("_caltab");
  if (dashboard === undefined || data === undefined) return [];
  const source = (sheetId: number | undefined, row: number, rows: number, col: number) => ({
    sourceRange: { sources: [{ sheetId, startRowIndex: row, endRowIndex: row + rows, startColumnIndex: col, endColumnIndex: col + 1 }] },
  });
  const chart = (title: string, chartType: string, domain: object, series: object[], at: number, legend = "NO_LEGEND", headerCount = 0) => {
    // two to a row, to the right of the tables
    const anchorCell = { sheetId: dashboard, rowIndex: Math.floor(at / 2) * 14, columnIndex: 7 + (at % 2) * 5 };
    return {
      addChart: {
        chart: {
          spec: {
            title,
            hiddenDimensionStrategy: "SHOW_ALL",
            basicChart: {
              chartType, legendPosition: legend, headerCount,
              domains: [{ domain }],
              series: series.map((s, i) => ({ series: s, targetAxis: "LEFT_AXIS", colorStyle: { rgbColor: gray([0.07, 0.35, 0.55, 0.7, 0.82][i % 5]) } })),
              axis: [{ position: "LEFT_AXIS", viewWindowOptions: { viewWindowMode: "PRETTY" } }],
            },
          },
          position: { overlayPosition: { anchorCell, widthPixels: 460, heightPixels: 270 } },
        },
      },
    };
  };
  const rates = FILLS.markets.SOL?.length ?? 0;
  return [
    ...HISTORY_MARKETS.map((m, i) => chart(`${m} mark, % change over two hours (UTC)`, "LINE", source(data, 399, HISTORY_ROWS, 0), [source(data, 399, HISTORY_ROWS, 8 + i)], i)),
    chart("Funding % per interval", "COLUMN", source(dashboard, 1, 6, 0), [source(dashboard, 1, 6, 2)], 6),
    chart("Unrealised P&L by position, USD", "COLUMN", source(data, 4, 100, 11), [source(data, 4, 100, 15)], 7),
    chart("Hedge swing per driver, USD", "COLUMN", source(ids.get("Drivers"), 1, 50, 0), [source(ids.get("Drivers"), 1, 50, 7)], 8),
    chart("SOL: past fill rate % by lead time and band", "COLUMN", source(dashboard, 9, rates + 1, 0), FILLS.bands.map((_, i) => source(dashboard, 9, rates + 1, 1 + i)), 9, "BOTTOM_LEGEND", 1),
  ];
}
