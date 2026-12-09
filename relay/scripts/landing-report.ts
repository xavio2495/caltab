// The table from a landing run: per endpoint and fee, how many landed and how fast.
export const percentile = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : null);

export function summary(jsonl: string) {
  const records = jsonl.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const cells = new Map<string, any[]>();
  for (const r of records) for (const key of [`${r.endpoint} fee ${r.fee}`, "all"]) cells.set(key, [...(cells.get(key) ?? []), r]);
  const lines = ["| endpoint and fee | sent | landed | not landed in 90 s | request errors | slots p50 / p95 / p99 / max | ms p50 / p99 |", "|---|---|---|---|---|---|---|"];
  for (const [name, list] of cells) {
    const landed = list.filter((r) => r.landed);
    const of = (k: string) => landed.map((r) => r[k] as number).sort((a, b) => a - b);
    const slots = of("slots");
    const ms = of("ms");
    const errors = list.filter((r) => r.error).length;
    lines.push(`| ${name} | ${list.length - errors} | ${landed.length} | ${list.length - errors - landed.length} | ${errors} | ${[50, 95, 99, 100].map((p) => percentile(slots, p) ?? "-").join(" / ")} | ${percentile(ms, 50) ?? "-"} / ${percentile(ms, 99) ?? "-"} |`);
  }
  const times = records.map((r) => r.at).sort();
  return `${times[0] ?? "-"} to ${times.at(-1) ?? "-"} (devnet, which cannot be made busy)\n${lines.join("\n")}`;
}
