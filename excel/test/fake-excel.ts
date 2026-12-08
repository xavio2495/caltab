// Just enough of the Excel JavaScript API for the adapter.
const col = (s: string) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const cellAt = (a: string) => {
  const [, c, r] = a.match(/^\$?([A-Z]+)\$?(\d+)$/)!;
  return [Number(r) - 1, col(c)];
};

type Value = string | number | boolean;
type Formula = (v: (tab: string, address: string) => number) => number;

export function fakeExcel(tabs: string[] = []) {
  const sheets = new Map<string, Map<string, Value | Formula>>(tabs.map((t) => [t, new Map()]));
  const spills = new Map<string, [number, number]>();
  const hidden = new Set<string>();
  const formats = new Map<string, string>();
  const writes: string[] = [];

  const read = (tab: string, r: number, c: number): Value => {
    const v = sheets.get(tab)!.get(`${r},${c}`) ?? "";
    return typeof v === "function" ? v((t, a) => Number(read(t, ...(cellAt(a) as [number, number])))) : v;
  };

  function range(tab: string, r1: number, c1: number, r2: number, c2: number): any {
    const grid = <T>(f: (r: number, c: number) => T) =>
      Array.from({ length: r2 - r1 + 1 }, (_, i) => Array.from({ length: c2 - c1 + 1 }, (_, j) => f(r1 + i, c1 + j)));
    return {
      r1, c1, r2, c2,
      rowCount: r2 - r1 + 1,
      columnCount: c2 - c1 + 1,
      isNullObject: false,
      load() {},
      get values() {
        return grid((r, c) => read(tab, r, c));
      },
      set values(rows: Value[][]) {
        if (rows.length !== r2 - r1 + 1 || rows.some((row) => row.length !== c2 - c1 + 1)) throw new Error("size mismatch");
        writes.push(`${tab}!${r1},${c1}`);
        rows.forEach((row, i) => row.forEach((v, j) => {
          const key = `${r1 + i},${c1 + j}`;
          // as typing would: a leading apostrophe keeps text, a bare "=" would be a formula
          if (typeof v === "string" && v.startsWith("'")) sheets.get(tab)!.set(key, v.slice(1));
          else if (v === "") sheets.get(tab)!.delete(key);
          else sheets.get(tab)!.set(key, v);
        }));
      },
      get formulas() {
        return grid((r, c) => (typeof sheets.get(tab)!.get(`${r},${c}`) === "function" ? "=f" : read(tab, r, c)));
      },
      set numberFormat(v: string[][]) {
        formats.set(`${tab}!${r1},${c1}`, v[0][0]);
      },
      clear() {
        writes.push(`${tab}!${r1},${c1}`);
        grid((r, c) => sheets.get(tab)!.delete(`${r},${c}`));
      },
      getCell: (i: number, j: number) => range(tab, r1 + i, c1 + j, r1 + i, c1 + j),
      getResizedRange: (dr: number, dc: number) => range(tab, r1, c1, r2 + dr, c2 + dc),
      getBoundingRect: (o: any) => range(tab, Math.min(r1, o.r1), Math.min(c1, o.c1), Math.max(r2, o.r2), Math.max(c2, o.c2)),
      getSpillingToRangeOrNullObject: () => {
        const size = spills.get(`${tab}!${r1},${c1}`);
        return size ? range(tab, r1, c1, r1 + size[0] - 1, c1 + size[1] - 1) : { isNullObject: true, load() {} };
      },
    };
  }

  const sheet = (name: string) => ({
    name,
    getRange(address: string) {
      const [a, b] = address.split(":");
      return range(name, ...(cellAt(a) as [number, number]), ...(cellAt(b ?? a) as [number, number]));
    },
    getUsedRangeOrNullObject() {
      const keys = [...sheets.get(name)!.keys()].map((k) => k.split(",").map(Number));
      if (!keys.length) return { isNullObject: true };
      const rows = keys.map((k) => k[0]);
      const cols = keys.map((k) => k[1]);
      return range(name, Math.min(...rows), Math.min(...cols), Math.max(...rows), Math.max(...cols));
    },
    set visibility(v: string) {
      if (v === "Hidden") hidden.add(name);
    },
  });

  const context = {
    sync: async () => {},
    workbook: {
      application: { calculate() {} },
      worksheets: {
        load() {},
        get items() {
          return [...sheets.keys()].map(sheet);
        },
        getItem(name: string) {
          if (!sheets.has(name)) throw new Error(`no sheet ${name}`);
          return sheet(name);
        },
        add(name: string) {
          sheets.set(name, new Map());
          return sheet(name);
        },
      },
    },
  };

  const key = (ref: string): [string, string] => {
    const [tab, address] = ref.split("!");
    return [tab, cellAt(address).join(",")];
  };
  return {
    run: async (_options: unknown, work: (c: any) => Promise<any>) => work(context),
    put(ref: string, v: Value | Formula) {
      const [tab, k] = key(ref);
      if (!sheets.has(tab)) sheets.set(tab, new Map());
      sheets.get(tab)!.set(k, v);
    },
    value(ref: string) {
      const [tab, k] = key(ref);
      return read(tab, ...(k.split(",").map(Number) as [number, number]));
    },
    spill(ref: string, rows: number, cols: number) {
      const [tab, k] = key(ref);
      spills.set(`${tab}!${k}`, [rows, cols]);
    },
    sheets,
    hidden,
    formats,
    writes,
  };
}
