"use client";

import { useSyncExternalStore } from "react";
import { AppSidebar, SECTIONS, type Section } from "@/components/app-sidebar";
import { View } from "@/components/dashboard-views";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { Legal } from "@/components/site";
import { Tour } from "@/components/tour";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { useAddress } from "@/lib/wallet";
import { short, WARNING } from "@/lib/site";

const subscribe = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};
const current = (): Section => SECTIONS.find((s) => `#${s.id}` === location.hash)?.id ?? "overview";

export function Dashboard() {
  const section = useSyncExternalStore(subscribe, current, () => "overview" as const);
  const address = useAddress();
  return (
    <TooltipProvider>
      <SidebarProvider style={{ "--sidebar-width": "17rem" } as React.CSSProperties}>
        <AppSidebar active={section} />
        <SidebarInset className="min-w-0">
          <header className="flex h-16 shrink-0 items-center gap-3 px-4">
            <SidebarTrigger />
            <h1 className="text-lg font-semibold">{SECTIONS.find((s) => s.id === section)!.name}</h1>
            <p className="ml-auto text-sm text-muted-foreground tabular-nums">{address ? short(address) : <a href="#settings">Sign in</a>}</p>
          </header>
          <div className="flex-1 space-y-6 p-4 pt-0">
            {api.sample && <p role="note" className="rounded-2xl border border-dashed p-3 text-sm">Preview with sample data. Nothing here is connected, sent or saved.</p>}
            {api.sample || address ? (
              <View key={section} section={section} />
            ) : (
              <div className="space-y-3">
                <p>Sign in with your wallet to see your dashboard.</p>
                <WalletSignIn />
              </div>
            )}
          </div>
          <p className="p-4 text-xs text-muted-foreground">{WARNING} <Legal /></p>
        </SidebarInset>
        <Tour />
      </SidebarProvider>
    </TooltipProvider>
  );
}
