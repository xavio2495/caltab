// Ready models. A row is ModelCells columns A to G, which are also the Notion Model properties.
type Row = [name: string, role: string, value: number | "", formula: string, market: string, kind: string, bump: number | ""];

const input = (name: string, value: number): Row => [name, "line", value, "", "", "", ""];
const line = (name: string, formula: string, role = "line"): Row => [name, role, "", formula, "", "", ""];
const price = (name: string, value: number, market: string, bump: number): Row => [name, "driver", value, "", market, "continuous", bump];

/** Prices are example numbers to overwrite; the models are linear, so the hedge size does not depend on them. */
export const TEMPLATES: Record<string, Row[]> = {
  treasury: [
    price("SOL price", 60, "SOL", 1),
    input("SOL held", 50),
    input("share to protect", 0.5),
    input("USDC cash", 4000),
    input("monthly payroll", 2500),
    line("treasury after payroll", "[SOL held] * [share to protect] * [SOL price] + [USDC cash] - [monthly payroll]", "target"),
  ],
  "prop desk": [
    price("SOL price", 60, "SOL", 1),
    price("BTC price", 60000, "BTC", 500),
    price("ETH price", 2500, "ETH", 25),
    input("SOL position", 20),
    input("BTC position", 0.02),
    input("ETH position", -0.4),
    line("book value", "[SOL position] * [SOL price] + [BTC position] * [BTC price] + [ETH position] * [ETH price]", "target"),
  ],
  budget: [
    price("EUR USD", 1.1, "EURUSD", 0.01),
    price("gold price", 2600, "GOLD", 20),
    // for a binary driver the market column is the YES price
    ["tariff passes", "driver", 0, "", "0.40", "binary", ""],
    input("EUR revenue", 2000),
    input("gold ounces bought", 0.5),
    input("tariff cost", 300),
    input("fixed costs", 500),
    line("revenue", "[EUR revenue] * [EUR USD]"),
    line("costs", "[gold ounces bought] * [gold price] + [tariff passes] * [tariff cost] + [fixed costs]"),
    line("operating profit", "revenue - costs", "target"),
  ],
};

/** For Notion's "Merge with CSV" into the Model database, so the pages are the owner's own. */
export const csv = (rows: Row[]) =>
  [["Name", "Role", "Value", "Formula", "Market", "Kind", "Bump"], ...rows].map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n") + "\n";
