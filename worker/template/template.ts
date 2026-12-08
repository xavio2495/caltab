// Tabs the worker owns, and the Named functions that read them.

export const LAYOUT = {
  walletCell: "Settings!B1",
  runCell: "Settings!B2",
  positionsFrom: "Settings!B3",
  drivers: "Drivers!A2:G51",
  stored: "Drivers!H2:J51",
  hedges: "Drivers!K2:O51",
  place: "Drivers!P2:P51",
  orders: "Orders!A2:J101",
  orderIds: "Orders!A2:A101",
  orderStatus: "Orders!A2:K101",
  orderStates: "Orders!K2:R101",
  estimates: "Orders!S2:S101",
  known: "_caltab!AH1",
  reverify: "Audit!B1",
  audit: "Audit!A3:H1000",
  meta: "_caltab!B1",
  markets: "_caltab!A5:H304",
  positions: "_caltab!J5:S104",
  accounts: "_caltab!U5:Y104",
};

export const TABS = ["Settings", "Drivers", "Orders", "Audit", "Risk", "_caltab"];

const MARKET = "_caltab!$A$5:$A$304";
const STALE = 'NOW()-_caltab!$B$1>10/1440, "#N/A: data older than 10 minutes"';
const col = (c: string, last = 304) => `_caltab!$${c}$5:$${c}$${last}`;

/** The Sheets API cannot create Named functions; these are entered once into the template sheet. */
// LET names avoid r and c, which read as R1C1 notation. ARRAYFORMULA keeps multi-cell results whole.
export const NAMED_FUNCTIONS = [
  {
    name: "PERP_PRICE",
    args: ["market"],
    description: "Phoenix mark price in USD",
    formula: `=IFS(${STALE}, ISNA(XMATCH(market, ${MARKET})), "#N/A: unknown market "&market, TRUE, LET(val, INDEX(${col("B")}, XMATCH(market, ${MARKET})), IF(val="", "#N/A: no mark for "&market, val)))`,
  },
  {
    name: "PERP_QUOTE",
    args: ["market"],
    description: "Mark, index, price time (UTC)",
    formula: `=ARRAYFORMULA(IFS(${STALE}, ISNA(XMATCH(market, ${MARKET})), "#N/A: unknown market "&market, TRUE, LET(line, XMATCH(market, ${MARKET}), val, INDEX(${col("B")}, line), IF(val="", "#N/A: no mark for "&market, HSTACK(val, INDEX(${col("C")}, line), INDEX(${col("D")}, line))))))`,
  },
  {
    name: "FUNDING",
    args: ["market"],
    description: "Funding percent per interval, next funding time (UTC), interval in hours",
    formula: `=ARRAYFORMULA(IFS(${STALE}, ISNA(XMATCH(market, ${MARKET})), "#N/A: unknown market "&market, TRUE, LET(line, XMATCH(market, ${MARKET}), val, INDEX(${col("E")}, line), IF(val="", "#N/A: no funding for "&market, HSTACK(val, INDEX(${col("G")}, line), INDEX(${col("F")}, line))))))`,
  },
  {
    name: "POSITIONS",
    args: ["wallet"],
    description: "Subaccount, market, size, entry, mark, uPnL, initial margin, liquidation price",
    formula: `=ARRAYFORMULA(IF(${STALE}, IFNA(FILTER(_caltab!$K$5:$R$104, ${col("J", 104)}=wallet), "#N/A: no positions for this wallet (set it in Settings)")))`,
  },
  {
    name: "LIQ_DISTANCE",
    args: ["wallet", "market"],
    description: "Percent move from the mark to the liquidation price",
    formula: `=ARRAYFORMULA(IF(${STALE}, LET(val, IFNA(FILTER(${col("S", 104)}, ${col("J", 104)}=wallet, ${col("L", 104)}=market), ""), IF(INDEX(val, 1)="", "#N/A: no liquidation price", val))))`,
  },
  {
    name: "HEDGE",
    args: ["driver"],
    description: "Units (+ buy, - sell), notional USD, average fill, residual swing",
    formula: `=ARRAYFORMULA(IFS(${STALE}, ISNA(XMATCH(driver, Drivers!$A$2:$A$51)), "#N/A: no driver "&driver, TRUE, LET(line, XMATCH(driver, Drivers!$A$2:$A$51), state, INDEX(Drivers!$O$2:$O$51, line), IF(state<>"ok", "#N/A: "&state, INDEX(Drivers!$K$2:$N$51, line, 0)))))`,
  },
];

/** What to type into Data > Named functions, one block per function. */
export const paste = () =>
  NAMED_FUNCTIONS.map((f) => `Function name: ${f.name}\nDescription: ${f.description}\nArgument placeholders: ${f.args.join(", ")}\nFormula definition:\n${f.formula}\n`).join("\n");

const live = (expr: string) => `=ARRAYFORMULA(IF(B7:B106="", "", ${expr}))`;
const lookup = (c: string) => `XLOOKUP(B7:B106, ${MARKET}, ${col(c)})`;
const shocks = ["K", "L", "M", "N", "O"];
const after = ["P", "Q", "R", "S", "T"];

/** Cells written once by setup. */
export const CONTENT: [string, (string | number | boolean)[][]][] = [
  ["Settings!A1:B4", [["Wallet (public key)", ""], ["Run sensitivities", false], ["Positions: testnet or mainnet (read only)", "testnet"], ["Orders network", "Testnet"]]],
  ["Drivers!A1:P1", [["name", "driver cell", "kind (binary/continuous)", "bump", "target cell", "market (YES price if binary)", "hedge line cell (or none)", "swing", "driver move", "model hash", "units (+ buy, - sell)", "notional USD", "average fill", "residual swing", "status", "place hedge"]]],
  ["Orders!A1:S1", [["id", "market", "side (buy/sell)", "units", "limit", "not before (UTC)", "not after (UTC)", "mode (sign/presigned)", "reduce only", "cap units", "status", "message", "review and sign", "fill price", "fill units", "fee", "transaction", "filled at (UTC)", "past fill rate % for this limit"]]],
  ["Audit!A1:B1", [["re-verify all", false]]],
  ["Audit!A2:H2", [["row id", "verdict", "market", "side", "units", "limit", "transaction", "receipt"]]],
  ["_caltab!A1", [["as of (UTC)"]]],
  ["_caltab!A4:Y4", [["market", "mark", "index", "price time", "funding %", "interval h", "next funding", "status", "", "wallet", "subaccount", "market", "size", "entry", "mark", "uPnL", "initial margin", "liq price", "liq distance %", "", "wallet", "subaccount", "effective collateral", "initial margin", "margin use %"]]],
  ["Risk!A4:B4", [["Positions from", "=Settings!B3"]]],
  ["Risk!C1", [['=IF(NOW()-$B$1>10/1440, "STALE: these numbers are older than 10 minutes, do not rely on them", "")']]],
  ["Risk!A1:B3", [["Data as of (UTC)", "=_caltab!B1"], ["Margin use % (highest subaccount)", `=IF(NOW()-_caltab!$B$1>10/1440, "#N/A: stale", IF(COUNT(${col("Y", 104)}), MAX(${col("Y", 104)}), "#N/A: no account"))`], ["Funding per day USD (+ received)", '=IF(NOW()-_caltab!$B$1>10/1440, "#N/A: stale", IF(COUNT(J7:J106), SUM(J7:J106), "#N/A: no positions"))']]],
  ["Risk!J5:T5", [["", "P&L at shock %", "", "", "", "weekend gap", "liq distance % after shock", "", "", "", ""]]],
  // shock sizes are inputs; O6 is the weekend gap
  ["Risk!A6:T6", [["subaccount", "market", "size", "entry", "mark", "uPnL", "initial margin", "liq price", "liq distance %", "funding/day", -10, -5, 5, 10, -8, "=K6", "=L6", "=M6", "=N6", "=O6"]]],
  ["Risk!A7", [[`=IFNA(FILTER(_caltab!$K$5:$S$104, ${col("J", 104)}=Settings!$B$1, ${col("L", 104)}<>""), "")`]]],
  ["Risk!J7", [[live(`-C7:C106*E7:E106*${lookup("E")}/100*24/${lookup("F")}`)]]],
  ...shocks.map((c): [string, string[][]] => [`Risk!${c}7`, [[live(`C7:C106*E7:E106*${c}$6/100`)]]]),
  ...after.map((c): [string, string[][]] => [`Risk!${c}7`, [[live(`IF(H7:H106="", "none", (H7:H106/(E7:E106*(1+${c}$6/100))-1)*100)`)]]]),
];
