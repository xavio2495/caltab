"use client";

import { useState } from "react";
import { Panel, Problem } from "@/components/dash/parts";
import { Usage } from "@/components/dash/views";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { Limits } from "@/lib/api";
import { useLimits, useSource } from "@/lib/live";

// an empty box is no limit; 0 allows nothing
const amount = (v: string) => (v.trim() === "" ? undefined : Math.max(0, Number(v)));

function Form({ policy, said, say }: { policy: Limits; said: string; say: (text: string) => void }) {
  const { source, reload } = useSource();
  const [day, setDay] = useState(policy.perDayUsd?.toString() ?? "");
  const [markets, setMarkets] = useState(Object.entries(policy.markets ?? {}).map(([market, l]) => ({ market, order: l.perOrderUsd?.toString() ?? "", day: l.perDayUsd?.toString() ?? "" })));
  const set = (i: number, change: Partial<(typeof markets)[number]>) => setMarkets(markets.map((m, j) => (j === i ? { ...m, ...change } : m)));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (markets.some((m) => !/^[A-Z0-9]{1,16}$/.test(m.market))) return say("Give each line a market, like SOL.");
    const next = { perDayUsd: amount(day), markets: Object.fromEntries(markets.map((m) => [m.market, { perOrderUsd: amount(m.order), perDayUsd: amount(m.day) }])) };
    await source.saveLimits(next).then(() => (say(source.sample ? "Saved in this demo only." : "Saved."), reload("limits")), (error: Error) => say(error.message));
  }
  const field = (label: string, value: string, change: (v: string) => void, props: React.ComponentProps<"input"> = { type: "number", min: 0, step: "any" }) => (
    <label className="flex flex-col gap-1 text-sm text-muted-foreground">
      {label}
      <Input value={value} onChange={(e) => change(e.target.value)} {...props} />
    </label>
  );
  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {field("All markets, per day (USD)", day, setDay)}
      {markets.map((m, i) => (
        <fieldset key={i} className="grid gap-4 sm:grid-cols-4 sm:items-end">
          <legend className="sr-only">Limit for {m.market || "a market"}</legend>
          {field("Market", m.market, (v) => set(i, { market: v.toUpperCase() }), { type: "text" })}
          {field("Per order", m.order, (v) => set(i, { order: v }))}
          {field("Per day", m.day, (v) => set(i, { day: v }))}
          <Button type="button" variant="ghost" onClick={() => setMarkets(markets.filter((_, j) => j !== i))}>Remove</Button>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" data-tour="limits">Save</Button>
        <Button type="button" variant="outline" onClick={() => setMarkets([...markets, { market: "", order: "", day: "" }])}>Add a market</Button>
        <p role="status" className="text-sm">{said}</p>
      </div>
      <p className="text-xs text-muted-foreground">Empty means no limit; 0 allows nothing.</p>
    </form>
  );
}

export function LimitsView() {
  const { data, error } = useLimits();
  const [said, setSaid] = useState("");
  return (
    <>
      <Problem of={[error]} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel title="Limits">
          {data ? <Form key={JSON.stringify(data.policy)} policy={data.policy} said={said} say={setSaid} /> : <Skeleton className="h-40" />}
        </Panel>
        <Usage limits={data} />
      </div>
    </>
  );
}
