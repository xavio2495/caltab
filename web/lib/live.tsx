"use client";

// Everything the dashboard shows, read once for all its sections and again every few seconds. Prices
// are kept as they arrive, so the charts draw what has been seen since the page was opened.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, type Connection, type Event, type Limits, type Row, type State, type Today, type Watch } from "@/lib/api";
import { useAddress } from "@/lib/wallet";

const EVERY_MS = 10_000;
const KEPT = 360; // an hour of marks

export type Point = [time: number, price: number];
export type Live = {
  rows?: Row[];
  events?: Event[];
  connections?: Connection[];
  limits?: { policy: Limits; today: Today };
  watches?: Watch[];
  state?: State;
  history: Record<string, Point[]>;
  /** what could not be read last time */
  problems: string[];
  at: number;
  refresh(): void;
};

const Context = createContext<Live | null>(null);
export const useLive = () => useContext(Context)!;

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const wallet = useAddress();
  const [data, setData] = useState<Omit<Live, "refresh">>({ history: {}, problems: [], at: 0 });

  const refresh = useCallback(async () => {
    const network = await api.settings().then((s) => s.positions, () => "testnet" as const);
    const reads = {
      rows: api.rows(),
      events: api.events(),
      connections: api.connections(),
      limits: api.limits(),
      watches: api.watches(),
      state: api.state(wallet, network),
    };
    const names = Object.keys(reads) as (keyof typeof reads)[];
    const got = await Promise.allSettled(Object.values(reads));
    setData((old) => {
      // a read that failed keeps what was there
      const next = { ...old, problems: [] as string[], at: Date.now() };
      got.forEach((g, i) => {
        if (g.status === "fulfilled") Object.assign(next, { [names[i]]: g.value });
        else next.problems.push(`${names[i]}: ${(g.reason as Error).message}`);
      });
      const state = next.state;
      if (state && state !== old.state) {
        next.history = Object.fromEntries(
          Object.entries(state.markets).map(([symbol, m]) => [symbol, m.mark === null ? (old.history[symbol] ?? []) : [...(old.history[symbol] ?? []), [state.asOf, m.mark] as Point].slice(-KEPT)]),
        );
      }
      return next;
    });
  }, [wallet]);

  useEffect(() => {
    // signed out there is nothing to read
    if (!api.sample && !wallet) return;
    const first = setTimeout(refresh, 0);
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh, wallet]);

  return <Context.Provider value={{ ...data, refresh }}>{children}</Context.Provider>;
}
