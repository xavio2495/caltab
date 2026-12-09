"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { Legal } from "@/components/site";
import { Tour } from "@/components/tour";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { Source } from "@/lib/live";
import { href, SECTIONS } from "@/lib/sections";
import { WARNING } from "@/lib/site";
import { useAddress, useChecked } from "@/lib/wallet";
import { cn } from "@/lib/utils";

const SIGN_IN = "caltab:signin";
export const askSignIn = () => void window.dispatchEvent(new Event(SIGN_IN));

function SignIn({ address }: { address: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ask = () => setOpen(true);
    window.addEventListener(SIGN_IN, ask);
    return () => window.removeEventListener(SIGN_IN, ask);
  }, []);
  return (
    <Dialog open={open && !address} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sign in with your wallet</DialogTitle>
        </DialogHeader>
        <WalletSignIn />
      </DialogContent>
    </Dialog>
  );
}

export function Dashboard({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const address = useAddress();
  const checked = useChecked();
  const section = SECTIONS.findLast((s) => path === href(s.id) || path.startsWith(`${href(s.id)}/`)) ?? SECTIONS[0];
  return (
    <TooltipProvider>
      <Source wallet={address}>
        <SidebarProvider style={{ "--sidebar-width": "15rem" } as React.CSSProperties}>
          <AppSidebar active={section.id} />
          <SidebarInset className="min-w-0">
            <header className="flex h-14 shrink-0 items-center gap-3 px-4">
              <SidebarTrigger />
              <h1 className="text-lg font-semibold">{section.name}</h1>
            </header>
            <div data-page className={cn("flex min-w-0 flex-1 flex-col gap-4 px-4 pb-4", checked && !address && "pb-40 max-sm:pb-24")}>
              {checked ? children : <Skeleton className="h-64" />}
            </div>
            <p className="px-4 pb-4 text-xs text-muted-foreground">{WARNING} <Legal /></p>
          </SidebarInset>
          {checked && !address && (
            <Card role="status" className="fixed right-4 bottom-4 z-30 w-72 shadow-xl max-sm:inset-x-3 max-sm:bottom-3 max-sm:w-auto max-sm:py-3">
              <CardContent className="flex flex-col gap-3 text-sm max-sm:flex-row max-sm:items-center max-sm:justify-between max-sm:px-4">
                <p>This is a demo. Sign in to see your own.</p>
                <Button onClick={askSignIn}>Sign in</Button>
              </CardContent>
            </Card>
          )}
          <SignIn address={address} />
          <Tour />
        </SidebarProvider>
      </Source>
    </TooltipProvider>
  );
}
