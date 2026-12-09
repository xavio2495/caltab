"use client";

import { useState } from "react";
import { Confirm, Grid, Panel, Problem } from "@/components/dash/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Mandate } from "@/lib/api";
import { useMandates, useSource } from "@/lib/live";
import { short } from "@/lib/site";

const DAY = 86_400_000;
// amounts are in quote lots, a millionth of a dollar
const dollars = (lots: string) => `$${(Number(lots) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const upTo = (used: string, total: string) => `${dollars(used)} / ${dollars(total)}`;
const state = (m: Mandate, now: number) => (m.revoked ? "revoked" : m.expires * 1000 < now ? "expired" : "active");

function Add() {
  const { source, reload } = useSource();
  const [key, setKey] = useState("");
  const [said, say] = useState("");
  async function add(e: React.FormEvent) {
    e.preventDefault();
    await source.watchMandate(key.trim()).then(() => (setKey(""), say(""), reload("mandates")), (error: Error) => say(error.message));
  }
  return (
    <form onSubmit={add} className="flex flex-col gap-2 px-4 pb-4 sm:flex-row">
      <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="Mandate address" aria-label="Mandate address" spellCheck={false} autoComplete="off" required />
      <Button type="submit" disabled={!key.trim()}>Watch</Button>
      {said && <p role="alert" className="text-sm text-destructive sm:self-center">{said}</p>}
    </form>
  );
}

export function MandatesView() {
  const { data, error } = useMandates();
  const { source, reload } = useSource();
  const [said, say] = useState("");
  const forget = (address: string) => source.unwatchMandate(address).then(() => (say(""), reload("mandates")), (e: Error) => say(e.message));
  const [now] = useState(Date.now);
  const today = Math.floor(now / DAY);
  return (
    <>
      <Problem of={[error, said]} />
      <Panel title="Agent mandates" flush side="devnet only, unaudited">
        <Grid
          head={["Mandate", "Agent", "Sides", "Per order", "Today", "Total", "Expires (UTC)", "State", ""]}
          empty="No mandate watched yet."
          rows={data?.mandates.map(({ address, mandate: m }) =>
            m
              ? [
                  short(address),
                  short(m.agent),
                  m.sides.join(", ") + (m.reduceOnly ? " (reduce only)" : ""),
                  dollars(m.maxOrder),
                  upTo(Number(m.day) === today ? m.spentToday : "0", m.maxDay),
                  upTo(m.spentTotal, m.maxTotal),
                  new Date(m.expires * 1000).toISOString().slice(0, 16).replace("T", " "),
                  <Badge key="s" variant={state(m, now) === "active" ? "secondary" : "outline"}>{state(m, now)}</Badge>,
                  <Confirm key="x" ask={`Stop watching ${short(address)}? The mandate itself stays on chain.`} yes="Remove" size="sm" variant="ghost" onYes={() => forget(address)}>Remove</Confirm>,
                ]
              : [short(address), "–", "–", "–", "–", "–", "–", <Badge key="s" variant="outline">unread</Badge>, <Confirm key="x" ask={`Stop watching ${short(address)}?`} yes="Remove" size="sm" variant="ghost" onYes={() => forget(address)}>Remove</Confirm>],
          )}
        />
        <p className="px-4 pb-2 text-sm text-muted-foreground">Watch each sub-mandate you want to see.</p>
      <Add />
      </Panel>
      {!!data?.unread && <p className="px-1 text-sm text-destructive">{data.unread} {data.unread === 1 ? "order" : "orders"} seen but not read.</p>}
      <p className="px-1 text-sm text-muted-foreground">Fills under a mandate appear in Orders and Receipts as Agent. You revoke or close a mandate with your own wallet; the agent key never comes here.</p>
    </>
  );
}
