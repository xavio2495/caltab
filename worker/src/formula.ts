// A small expression language for model cells: arithmetic, comparisons and a few functions.
// No eval and no objects: names are only ever looked up in a Map, so nothing in JavaScript
// can be reached from a formula.

export type Node = (value: (name: string) => number) => number;
export type Formula = { run: Node; names: Set<string> };

const MAX_LENGTH = 500;
const MAX_DEPTH = 40;

const round = (x: number, places = 0) => Math.round(x * 10 ** places) / 10 ** places;
const FUNCTIONS = new Map<string, { args: [min: number, max: number]; apply: (v: number[]) => number }>([
  ["min", { args: [1, 50], apply: (v) => Math.min(...v) }],
  ["max", { args: [1, 50], apply: (v) => Math.max(...v) }],
  ["sum", { args: [1, 50], apply: (v) => v.reduce((a, b) => a + b, 0) }],
  ["abs", { args: [1, 1], apply: ([x]) => Math.abs(x) }],
  ["round", { args: [1, 2], apply: ([x, p]) => round(x, p) }],
]);
const COMPARE = new Map<string, (a: number, b: number) => boolean>([
  ["<", (a, b) => a < b], [">", (a, b) => a > b], ["<=", (a, b) => a <= b], [">=", (a, b) => a >= b], ["=", (a, b) => a === b], ["<>", (a, b) => a !== b],
]);

const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?%?)|([A-Za-z_][A-Za-z0-9_]*)|\[([^\][]{1,60})\]|(<=|>=|<>|[-+*/^()<>=,]))/y;
type Token = { number?: number; word?: string; name?: string; symbol?: string };

function tokens(text: string) {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  const source = text.trim().replace(/^=/, "");
  while (TOKEN.lastIndex < source.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(source);
    if (!m) throw new Error(`cannot read "${source.slice(at, at + 12).trim()}"`);
    if (m[1]) out.push({ number: m[1].endsWith("%") ? Number(m[1].slice(0, -1)) / 100 : Number(m[1]) });
    else if (m[2]) out.push({ word: m[2] });
    else if (m[3]) out.push({ name: m[3] });
    else out.push({ symbol: m[4] });
  }
  return out;
}

export const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export function compile(text: string): Formula {
  if (text.length > MAX_LENGTH) throw new Error(`a formula is at most ${MAX_LENGTH} characters`);
  const list = tokens(text);
  const names = new Set<string>();
  let at = 0;
  let depth = 0;
  const peek = (symbol: string) => list[at]?.symbol === symbol;
  const eat = (symbol: string) => (peek(symbol) ? (at++, true) : false);
  const need = (symbol: string) => {
    if (!eat(symbol)) throw new Error(`expected "${symbol}"`);
  };

  const compare = (): Node => {
    if (++depth > MAX_DEPTH) throw new Error("the formula is nested too deeply");
    let left = sum();
    const op = COMPARE.get(list[at]?.symbol ?? "");
    if (op) {
      at++;
      const a = left;
      const b = sum();
      left = (v) => (op(a(v), b(v)) ? 1 : 0);
    }
    depth--;
    return left;
  };
  const chain = (next: () => Node, ops: [string, (a: number, b: number) => number][]) => (): Node => {
    let left = next();
    for (let found; (found = ops.find(([s]) => eat(s))); ) {
      const a = left;
      const b = next();
      const apply = found[1];
      left = (v) => apply(a(v), b(v));
    }
    return left;
  };
  // as in spreadsheets: -2^2 is 4, and ^ binds from the left
  const unary = (): Node => {
    let negate = false;
    for (;;) {
      if (eat("-")) negate = !negate;
      else if (!eat("+")) break;
    }
    const x = atom();
    return negate ? (v) => -x(v) : x;
  };
  const power = chain(unary, [["^", (a, b) => a ** b]]);
  const product = chain(power, [["*", (a, b) => a * b], ["/", (a, b) => a / b]]);
  const sum = chain(product, [["+", (a, b) => a + b], ["-", (a, b) => a - b]]);

  const atom = (): Node => {
    const t = list[at++];
    if (!t) throw new Error("the formula ends too early");
    if (t.number !== undefined) return () => t.number!;
    if (t.symbol === "(") {
      const inner = compare();
      need(")");
      return inner;
    }
    if (t.word !== undefined && eat("(")) {
      const fn = t.word.toLowerCase();
      const args: Node[] = [];
      do args.push(compare());
      while (eat(","));
      need(")");
      if (fn === "if") {
        if (args.length !== 3) throw new Error("IF takes a test and two values");
        const [test, yes, no] = args;
        return (v) => (test(v) ? yes(v) : no(v));
      }
      const f = FUNCTIONS.get(fn);
      if (!f) throw new Error(`there is no function ${t.word}`);
      if (args.length < f.args[0] || args.length > f.args[1]) throw new Error(`${t.word.toUpperCase()} takes ${f.args[0]} to ${f.args[1]} values`);
      return (v) => f.apply(args.map((a) => a(v)));
    }
    const name = t.name ?? t.word;
    if (name === undefined) throw new Error(`unexpected "${t.symbol}"`);
    const id = key(name);
    names.add(id);
    return (v) => v(id);
  };

  const run = compare();
  if (at < list.length) throw new Error("something is left over at the end");
  return { run, names };
}
