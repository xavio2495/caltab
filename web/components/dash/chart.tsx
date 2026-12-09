"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { clock, tone, usd } from "@/components/dash/parts";
import type { Market } from "@/lib/api";
import { useHistory } from "@/lib/live";
import { cn } from "@/lib/utils";

type Point = [time: number, price: number];

/** One market's mark as a small line; pointing at it reads a moment off the line. */
export function PriceCard({ symbol, market, asOf }: { symbol: string; market: Market; asOf: number }) {
  const [at, setAt] = useState<number | null>(null);
  // the relay's two hours, then the mark as it is now
  const past: Point[] = useHistory(symbol).data ?? [];
  const since = past.at(-1)?.[0] ?? 0;
  const points = market.mark !== null && asOf > since ? [...past, [asOf, market.mark] as Point] : past;
  const prices = points.map((p) => p[1]);
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * 200 : 200);
  const y = (v: number) => (high === low ? 24 : 45 - ((v - low) / (high - low)) * 42);
  const shown = at === null ? undefined : points[at];
  const change = prices.length > 1 ? ((prices.at(-1)! - prices[0]) / prices[0]) * 100 : 0;
  const digits = (market.mark ?? 0) >= 1000 ? 0 : 2;
  return (
    <Card size="sm" className="min-w-0 tabular-nums">
    <CardContent>
    <figure>
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{symbol}</span>
        <span className={cn("text-xs", tone(change))}>{change >= 0 ? "+" : ""}{change.toFixed(2)}%</span>
      </figcaption>
      <p className="text-xl font-semibold tracking-tight">{usd(shown ? shown[1] : market.mark, digits)}</p>
      {points.length > 1 ? (
        <svg
          viewBox="0 0 200 48" preserveAspectRatio="none" className="h-14 w-full" role="img" aria-label={`${symbol} price, between ${usd(low, digits)} and ${usd(high, digits)}`}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setAt(Math.min(points.length - 1, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (points.length - 1)))));
          }}
          onPointerLeave={() => setAt(null)}
        >
          <polyline points={points.map((p, i) => `${x(i)},${y(p[1])}`).join(" ")} fill="none" className={change < 0 ? "stroke-destructive" : "stroke-green"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          {at !== null && <line x1={x(at)} x2={x(at)} y1="0" y2="48" className="stroke-foreground/30" vectorEffect="non-scaling-stroke" />}
        </svg>
      ) : (
        <Skeleton className="h-14" />
      )}
      <p className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground">
        <span>{shown ? `${clock(shown[0])} UTC` : points.length > 1 ? `since ${clock(points[0][0]).slice(6)} UTC` : "collecting prices"}</span>
        <span>funding {market.fundingRatePct === null ? "–" : `${market.fundingRatePct.toFixed(4)}%`}</span>
      </p>
    </figure>
    </CardContent>
    </Card>
  );
}
