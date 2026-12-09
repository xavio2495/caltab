// A tenant's own data for spreadsheets and BI tools, as JSON or CSV. Row links are not in it: a link
// opens an order's page, so it is not something to copy around in a report.
export class Csv {
  text: string;
  constructor(text: string) {
    this.text = text;
  }
}

const TIMES = ["notBefore", "notAfter", "time"];

/** Every field quoted; one a spreadsheet would run as a formula is kept as text. */
export function csv(columns: string[], records: Record<string, unknown>[]) {
  const cell = (column: string, value: unknown) => {
    let text = value === null || value === undefined ? "" : TIMES.includes(column) ? new Date(value as number).toISOString() : String(value);
    if (/^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [columns.map((c) => `"${c}"`).join(","), ...records.map((r) => columns.map((c) => cell(c, r[c])).join(","))].join("\r\n") + "\r\n";
}

export const COLUMNS = {
  rows: ["id", "surface", "market", "side", "units", "limitPrice", "notBefore", "notAfter", "mode", "status", "reduceOnly"],
  fills: ["id", "market", "side", "units", "price", "fee", "time", "signature"],
  positions: ["market", "size", "entry", "mark", "unrealizedPnl"],
};
