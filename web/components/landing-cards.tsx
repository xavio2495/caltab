import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const CARDS = [
  { label: "Google Sheets", dot: "bg-purple", body: <><p>=HEDGE(&quot;sol&quot;)</p><p className="font-semibold">sell 40 SOL</p></>, at: "left-[11%] top-0" },
  { label: "Google Calendar", dot: "bg-blue", body: <><p className="font-semibold">Sell 2 SOL at 58.39 or better</p><p className="text-muted-foreground">Caltab · filled</p></>, at: "left-1/2 top-0" },
  { label: "Notion", dot: "bg-green", body: <p>sell 2 SOL at 59.5 between 23:00 and 23:30 UTC</p>, at: "left-[89%] top-0" },
  { label: "Your AI", dot: "bg-purple", body: <p>draft_order → pending</p>, at: "left-[11%] top-full" },
  { label: "Your wallet", dot: "bg-blue", body: <p className="rounded-4xl bg-foreground py-1 text-center font-semibold text-background">Approve</p>, at: "left-1/2 top-full" },
  { label: "On chain", dot: "bg-green", body: <p className="flex items-center gap-1.5 font-semibold text-green"><Check aria-hidden className="size-4" /> FILLED</p>, at: "left-[89%] top-full" },
];

function Card({ label, dot, children, className }: { label: string; dot: string; children: React.ReactNode; className?: string }) {
  return (
    <figure className={cn("rounded-2xl border bg-card p-3 text-left text-sm leading-snug shadow-lg shadow-black/5 tabular-nums", className)}>
      <figcaption className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
        <span aria-hidden className={cn("size-2 rounded-full", dot)} />
        {label}
      </figcaption>
      {children}
    </figure>
  );
}

/** Wide screens: six cards on one line that loops around the headline. */
export function Loop() {
  return (
    <div className="pointer-events-none absolute inset-x-0 inset-y-14 hidden lg:block [@media(max-height:639px)]:hidden">
      <div aria-hidden className="absolute inset-y-0 right-[11%] left-[11%] rounded-3xl border border-foreground/20 motion-safe:animate-draw" />
      {["left-[11%] top-1/2 bg-purple", "left-[30%] top-0 bg-blue", "left-[70%] top-0 bg-green", "left-[89%] top-1/2 bg-blue", "left-[70%] top-full bg-purple", "left-[30%] top-full bg-green"].map((at) => (
        <span key={at} aria-hidden className={cn("absolute size-2.5 -translate-1/2 rounded-full", at)} />
      ))}
      {CARDS.map(({ body, at, ...card }) => (
        <Card key={card.label} {...card} className={cn("pointer-events-auto absolute w-56 -translate-1/2", at)}>{body}</Card>
      ))}
    </div>
  );
}

/** Small screens with room to spare: the order on its way, as a short column. */
export function Trail() {
  return (
    <div className="mt-6 hidden w-full max-w-xs flex-col items-stretch [@media(min-height:760px)]:flex lg:hidden [@media(min-height:760px)]:lg:hidden">
      {[CARDS[2], CARDS[4], CARDS[5]].map(({ body, label, dot }, i) => (
        <div key={label} className="flex flex-col items-center">
          {i > 0 && <span aria-hidden className="h-4 w-px bg-foreground/20" />}
          <Card label={label} dot={dot} className="w-full">{body}</Card>
        </div>
      ))}
    </div>
  );
}
