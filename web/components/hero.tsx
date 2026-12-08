import { Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const code = "text-sm leading-snug break-words tabular-nums";

function Card({ label, accent, className, children }: { label: string; accent: string; className?: string; children: React.ReactNode }) {
  return (
    <figure className={cn("w-full max-w-64 rounded-2xl border bg-card p-4 text-left shadow-2xl", className)}>
      <figcaption className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
        <span aria-hidden className={cn("size-2 rounded-full", accent)} />
        {label}
      </figcaption>
      {children}
    </figure>
  );
}

// three cards above and three below sit on the same thirds the lines start from
const X = [166.7, 500, 833.3];

/** Thin lines joining a row of cards to the headline; `up` draws them for the row below it. */
function Lines({ up }: { up?: boolean }) {
  return (
    <div aria-hidden className={cn("relative hidden h-14 w-full motion-safe:animate-draw md:block", up ? "order-4" : "order-2")}>
      <div className={cn("absolute inset-0", up && "-scale-y-100")}>
        <svg viewBox="0 0 1000 56" preserveAspectRatio="none" className="size-full" fill="none">
          {X.map((x, i) => (
            <path key={x} d={`M${x} 0 V28 H500 V56`} vectorEffect="non-scaling-stroke" style={{ stroke: ["var(--purple)", "var(--blue)", "var(--green)"][i] }} />
          ))}
        </svg>
        {X.map((x, i) => (
          <span key={x} className={cn("absolute top-0 size-2 -translate-1/2 rounded-full", ["bg-purple", "bg-blue", "bg-green"][i])} style={{ left: `${x / 10}%` }} />
        ))}
        <span className="absolute top-full left-1/2 size-2 -translate-1/2 rounded-full bg-foreground" />
      </div>
    </div>
  );
}

const row = "grid w-full grid-cols-2 justify-items-center gap-3 md:grid-cols-3";

export function Hero() {
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col items-center gap-3 px-5 pt-12 pb-16 md:gap-0 md:pt-14">
      <div className={cn(row, "order-2 md:order-1 md:items-end")}>
        <Card label="Google Sheets" accent="bg-purple">
          <p className={code}>=HEDGE(&quot;sol&quot;)</p>
          <p className="mt-1 font-semibold">sell 40 SOL</p>
        </Card>
        <Card label="Google Calendar" accent="bg-blue">
          <p className="text-sm font-semibold">Sell 2 SOL at 58.39 or better</p>
          <p className="text-xs text-muted-foreground">Caltab · filled</p>
        </Card>
        <Card label="Notion" accent="bg-green" className="col-span-2 md:col-span-1">
          <p className={code}>sell 2 SOL at 59.5 between 23:00 and 23:30 UTC</p>
        </Card>
      </div>
      <Lines />

      <div className="order-1 mb-6 flex flex-col items-center gap-6 text-center md:order-3 md:mb-0 md:py-8">
        <h1 className="max-w-4xl text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
          Your risk sheet places the order. Your wallet signs it.
        </h1>
        <p className="max-w-xl text-lg text-balance text-muted-foreground">Solana perps from the tools you already use: Sheets, Excel, Calendar, Notion or your AI.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <a href="#start" className={buttonVariants({ size: "lg" })}>Get started</a>
          <a href="#how" className={buttonVariants({ size: "lg", variant: "outline", className: "border-foreground/30!" })}>See how it works</a>
        </div>
      </div>

      <Lines up />
      <div className={cn(row, "order-5 md:items-start")}>
        <Card label="Your AI" accent="bg-purple">
          <p className={code}>draft_order → pending</p>
        </Card>
        <Card label="Your wallet" accent="bg-blue">
          <p className="rounded-4xl bg-foreground py-1.5 text-center text-sm font-semibold text-background">Approve</p>
        </Card>
        <Card label="On chain" accent="bg-green" className="col-span-2 md:col-span-1">
          <p className="flex items-center gap-2 text-lg font-semibold text-green">
            <Check aria-hidden className="size-5" /> FILLED
          </p>
        </Card>
      </div>
    </section>
  );
}
