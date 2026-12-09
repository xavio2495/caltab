"use client";

// The bar's right end: the way in for a visitor, or who is signed in and the way back.
import { LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { short } from "@/lib/site";
import { readMe, useAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";

export function Account({ className }: { className?: string }) {
  const address = useAddress();
  const [held, setHeld] = useState<{ wallet: string; lamports: number } | null>(null);
  useEffect(() => {
    if (!address || api.sample) return;
    readMe().then((me) => me.balanceLamports != null && setHeld({ wallet: me.wallet, lamports: me.balanceLamports }), () => {});
  }, [address]);

  if (!address) return <Link href="/app" className={cn(buttonVariants({ variant: "outline" }), "bg-white/70", className)}>Open dashboard</Link>;
  return (
    <div className={cn("flex items-center gap-2 rounded-full border bg-white/80 py-1 pr-1 pl-3 text-sm tabular-nums", className)}>
      <span title={address}>{short(address)}</span>
      {held?.wallet === address && <span className="text-muted-foreground">{(held.lamports / 1e9).toLocaleString("en-US", { maximumFractionDigits: 3 })} SOL</span>}
      <Link href="/app" aria-label="Open dashboard" title="Open dashboard" className={cn(buttonVariants({ size: "icon-sm" }))}>
        <LayoutDashboard />
      </Link>
    </div>
  );
}
