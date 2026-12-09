import Link from "next/link";
import { Chain } from "@/components/landing/chain";
import { Stage } from "@/components/landing/stage";
import { Header, Legal, link } from "@/components/site";
import { buttonVariants } from "@/components/ui/button";
import { WARNING } from "@/lib/site";
import { cn } from "@/lib/utils";

/** The home page's scene. The pitch ends on it, so its words sit exactly where they do here. */
export function Landing() {
  return (
    // one screen; it scrolls only where text is zoomed or the window is tiny
    <div data-home className="relative flex h-dvh flex-col overflow-x-clip overflow-y-auto">
      <Header />
      <div data-page className="relative flex flex-1 flex-col">
        <main className="relative flex flex-1 flex-col items-center justify-center px-5 text-center">
          <Stage />
          <h1 className="relative max-w-[11em] text-[clamp(2.25rem,min(6.4vw,11vh),6.5rem)] leading-[1.02] font-medium tracking-[-0.035em] text-balance">Solana perps from the tools you already use.</h1>
          <p className="relative mt-5 max-w-md text-base text-balance text-muted-foreground sm:text-xl">Sheets, Excel, Calendar, Notion or your AI. Your wallet signs.</p>
          <div className="relative mt-7 flex flex-col items-center gap-3">
            <Link id="start" href="/get-started" className={cn(buttonVariants({ size: "lg" }), "h-14 bg-foreground px-10 text-lg text-background hover:bg-foreground/85")}>Get started</Link>
            <Link href="/how-it-works" className={cn(link, "text-sm text-muted-foreground")}>See how it works</Link>
          </div>
        </main>
        <footer className="relative space-y-2 py-3 text-center">
          <Chain />
          <p className="px-5 text-xs text-muted-foreground">Runs on Solana devnet. {WARNING} <Legal /></p>
        </footer>
      </div>
    </div>
  );
}
