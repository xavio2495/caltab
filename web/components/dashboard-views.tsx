"use client";

import { useState } from "react";
import { Connections } from "@/components/connections";
import { Markets, Orders, Overview, Quick, Usage, Watches } from "@/components/dash/views";
import { card, Load } from "@/components/dashboard-parts";
import { SettingsView } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Limits } from "@/lib/api";
import type { Section } from "@/components/app-sidebar";

// an empty box is no limit; 0 allows nothing
const amount = (v: string) => (v.trim() === "" ? undefined : Math.max(0, Number(v)));

function LimitsForm({ policy, used }: { policy: Limits; used: Record<string, number> }) {
  const [day, setDay] = useState(policy.perDayUsd?.toString() ?? "");
  const [markets, setMarkets] = useState(Object.entries(policy.markets ?? {}).map(([market, l]) => ({ market, order: l.perOrderUsd?.toString() ?? "", day: l.perDayUsd?.toString() ?? "" })));
  const [said, setSaid] = useState("");
  const set = (i: number, change: Partial<(typeof markets)[number]>) => setMarkets(markets.map((m, j) => (j === i ? { ...m, ...change } : m)));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (markets.some((m) => !/^[A-Z0-9]{1,16}$/.test(m.market))) return setSaid("Give each line a market symbol, like SOL.");
    const policy = { perDayUsd: amount(day), markets: Object.fromEntries(markets.map((m) => [m.market, { perOrderUsd: amount(m.order), perDayUsd: amount(m.day) }])) };
    await api.saveLimits(policy).then(() => setSaid(api.sample ? "Saved in this preview only." : "Saved."), (e: Error) => setSaid(e.message));
  }
  const field = (label: string, value: string, change: (v: string) => void, props: React.ComponentProps<"input"> = { type: "number", min: 0, step: "any" }) => (
    <label className="flex flex-col gap-1 text-sm text-muted-foreground">
      {label}
      <Input value={value} onChange={(e) => change(e.target.value)} {...props} />
    </label>
  );
  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border p-3">
      <p className="text-muted-foreground">Order value in USD, for every source. Empty means no limit; 0 allows nothing.</p>
      {field("All markets, per day", day, setDay)}
      {markets.map((m, i) => (
        <fieldset key={i} className={`${card} grid gap-3 sm:grid-cols-4 sm:items-end`}>
          <legend className="sr-only">Limit for {m.market || "a market"}</legend>
          {field("Market", m.market, (v) => set(i, { market: v.toUpperCase() }), { type: "text" })}
          {field("Per order", m.order, (v) => set(i, { order: v }))}
          {field(`Per day (used $${used[m.market] ?? 0})`, m.day, (v) => set(i, { day: v }))}
          <Button type="button" variant="ghost" onClick={() => setMarkets(markets.filter((_, j) => j !== i))}>Remove</Button>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setMarkets([...markets, { market: "", order: "", day: "" }])}>Add a market</Button>
        <Button type="submit" data-tour="limits">Save limits</Button>
      </div>
      <p role="status" className="text-sm">{said}</p>
    </form>
  );
}

export function View({ section }: { section: Section }) {
  switch (section) {
    case "overview": return <Overview />;
    case "markets": return <Markets />;
    case "connections": return <Connections />;
    case "orders": return <Orders />;
    case "quick": return <Quick />;
    case "limits": return (
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <Load read={api.limits}>{({ policy, today }) => <LimitsForm policy={policy} used={today.markets} />}</Load>
        <Usage />
      </div>
    );
    case "watches": return <Watches />;
    case "settings": return <SettingsView />;
  }
}
