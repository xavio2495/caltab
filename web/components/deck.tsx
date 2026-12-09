"use client";

// The pitch and the demo in one: full screen slides told through pictures of the real thing.
import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Stat, Tile } from "@/components/bento";
import { Blob } from "@/components/landing/art";
import { Landing } from "@/components/landing/home";
import { Architecture, Flow, Logo } from "@/components/pitch/diagrams";
import { link } from "@/components/site";
import { Button } from "@/components/ui/button";
import { changeScene, quietly, stageHome } from "@/components/wall";
import { PROOF } from "@/lib/proof";
import { MORE } from "@/lib/more";
import { short, tx } from "@/lib/site";
import { cn } from "@/lib/utils";

type Picture = { name: string; w: number; h: number; alt: string; part?: number[] };
const ratioOf = ({ w, h, part: [x0, y0, x1, y1] = [0, 0, 1, 1] }: Picture) => (w * (x1 - x0)) / (h * (y1 - y0));

/** Pictures one under another at one width, together as large as their place allows. */
function Shots({ of }: { of: Picture[] }) {
  // how tall the stack is for each unit of width, and the room the gaps between them take
  const tall = of.reduce((sum, picture) => sum + 1 / ratioOf(picture), 0);
  return (
    <div className="@container-size grid min-h-0 flex-1 place-items-center">
      <div className="flex flex-col gap-4" style={{ width: `min(100cqw, calc((100cqh - ${of.length - 1}rem) / ${tall.toFixed(4)}))` }}>
        {of.map((picture) => {
          const { name, w, h, alt, part: [x0, y0, x1, y1] = [0, 0, 1, 1] } = picture;
          return (
            <a key={name} href={`/media/${name}.png`} target="_blank" className="relative block overflow-hidden rounded-xl border shadow-xl md:rounded-2xl" style={{ aspectRatio: ratioOf(picture) }}>
              <Image src={`/media/${name}.png`} width={w} height={h} alt={alt} sizes="100vw" priority className="absolute max-w-none" style={{ width: `${100 / (x1 - x0)}%`, left: `${(-100 * x0) / (x1 - x0)}%`, top: `${(-100 * y0) / (y1 - y0)}%` }} />
            </a>
          );
        })}
      </div>
    </div>
  );
}

const Shot = (picture: Picture) => <Shots of={[picture]} />;

const ORDER = [["Side", "Sell"], ["Size", "2 SOL"], ["Price", "at least 59.5"], ["Window", "23:00–23:30 UTC"]];
const TONES = ["purple", "green", "yellow", "pink"] as const;
const BANDS = ["purple", "red", "blue", "green"] as const;
const SHAPES = ["corner", "arc", "mirror", "stripe"] as const;

/** Short points as tiles: a heading and a line each. */
function Points({ items, columns, numbered }: { items: [string, string][]; columns: string; numbered?: boolean }) {
  return (
    <ul className={cn("m-auto grid w-full max-w-6xl gap-5", columns)}>
      {items.map(([title, text], i) => (
        <li key={title} className="flex">
          <Tile wedge={BANDS[i % 4]} cut={SHAPES[i % 4]} className="flex-1 lg:min-h-[min(22rem,45vh)]">
            {numbered ? <span className="text-4xl font-semibold tabular-nums">{i + 1}</span> : <Blob tone={TONES[i % 4]} className="size-12" />}
            <h2 className="mt-auto text-xl font-semibold tracking-tight">{title}</h2>
            <p className="text-muted-foreground">{text}</p>
          </Tile>
        </li>
      ))}
    </ul>
  );
}

const framed = (children: React.ReactNode) => (
  <div data-tile className="flex min-h-0 flex-1 flex-col">
    {children}
  </div>
);

// the story is told in the order and words of the README
const SLIDES: { title: string; line: string; body: React.ReactNode }[] = [
  {
    title: "Why it matters",
    line: "Trading on chain is hard to start, and the tools are built for traders, not for the people who hold the risk.",
    body: (
      <Points
        columns="sm:grid-cols-2 lg:grid-cols-4"
        items={[
          ["Hard to start", "Wallets, order books, margin, funding and a new interface, all at once."],
          ["Built for traders", "Treasurers and small desks live in spreadsheets and calendars, and every app asks them to leave."],
          ["Complexity costs", "Watching terminals and copying numbers by hand leads to missed hedges."],
          ["Familiar tools", "Start from a cell, an event or a sentence, end with one signature."],
        ]}
      />
    ),
  },
  {
    title: "The problem",
    line: "Trading on DEXs and perps exchanges is held back by its interface, for new and existing users alike.",
    body: (
      <Points
        columns="sm:grid-cols-2 lg:grid-cols-5"
        items={[
          ["A steep learning curve", "An interface unlike anything used daily."],
          ["Too many screens", "Charts, a ticket, a risk model and a calendar."],
          ["No link to your work", "A sheet measures exposure but cannot trade it."],
          ["Timing is memory", "Funding, rolls and rebalances wait on someone."],
          ["Automation takes the key", "Sheet and calendar bots keep keys, or derive one from an id."],
        ]}
      />
    ),
  },
  {
    title: "How Caltab solves it",
    line: "The tools you already use become the interface, and the signature stays in your wallet.",
    body: (
      <Points
        numbered
        columns="sm:grid-cols-2 lg:grid-cols-5"
        items={[
          ["No new interface", "Sheets, Excel, Calendar and Notion are the trading layer."],
          ["Plain words, read back", "One exact order, shown with its numbers first."],
          ["Work leads to the trade", "=HEDGE() sizes the perp from your own model."],
          ["Time is in the order", "A window, a reminder and a link to sign."],
          ["One signature", "In your own wallet. Only signed bytes are sent."],
        ]}
      />
    ),
  },
  { title: "Where it works: six steps", line: "Model or say it, read back, sign, and the fill comes back as proof.", body: <Flow /> },
  {
    title: "Google Sheets: your model sizes the hedge",
    line: "Positions, shocks, fills and =HEDGE() in one workbook. Excel gets an add-in, tested on a simulated workbook so far.",
    body: framed(
      <Shots
        of={[
          { name: "model-hedge", w: 3284, h: 354, alt: "A model sheet that sizes a sale of 40 SOL to hold a treasury steady" },
          { name: "sheets", w: 3284, h: 2648, part: [0, 0, 1, 0.66], alt: "The Caltab workbook: positions, filled orders and price charts" },
        ]}
      />,
    ),
  },
  { title: "Calendar: orders are events", line: "The event is the time window. Its title says what happened to the order.", body: framed(<Shot name="calendar" w={1400} h={400} alt="A Google Calendar schedule of orders marked filled" />) },
  { title: "Notion: orders in plain words", line: "Write a line, get the exact numbers back and a link to sign.", body: framed(<Shot name="notion" w={1030} h={544} alt="A Notion order page with its read-back, sign link and status" />) },
  {
    title: "Your AI drafts and watches; you sign",
    line: "Claude or another assistant that takes MCP connectors. It has no way to sign.",
    body: (
      <div className="m-auto grid w-full max-w-4xl gap-5 md:grid-cols-6">
        <Tile className="bg-foreground text-background md:col-span-4 md:col-start-3"><p className="text-lg">Sell 2 SOL at 58.6 or better within the next hour. Draft it in Caltab.</p></Tile>
        <Tile className="md:col-span-4">
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Logo name="claude.svg" size={18} /> draft_order</p>
          <p className="text-lg">Drafted: sell 2 SOL-PERP at no less than 58.6. It stays pending until you sign in your own wallet.</p>
        </Tile>
        <Tile wedge="green" cut="arc" className="justify-center md:col-span-2"><p className="text-2xl font-semibold">pending</p><p className="text-muted-foreground">waiting for you</p></Tile>
      </div>
    ),
  },
  {
    title: "Sign in your own wallet",
    line: "Scan with Solana Pay when it is due, or sign ahead and let the relay send it inside its window.",
    body: (
      <div className="m-auto grid w-full max-w-5xl gap-5 md:grid-cols-3">
        <Tile className="md:row-span-3">
          <dl className="grid grid-cols-2 gap-y-2 text-lg tabular-nums">
            {ORDER.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
          <p aria-hidden className="mt-auto rounded-full bg-foreground py-2 text-center text-lg font-semibold text-background">Approve</p>
        </Tile>
        {[
          ["phantom.png", "Phantom", "Wallet Standard"],
          ["solflare.png", "Solflare", "tested with Caltab"],
        ].map(([logo, name, note]) => (
          <Tile key={name} className="flex-row items-center gap-4 md:col-span-2">
            <Logo name={logo} size={48} />
            <div><h2 className="text-2xl font-semibold tracking-tight">{name}</h2><p className="text-muted-foreground">{note}</p></div>
          </Tile>
        ))}
        <Tile wedge="purple" className="flex-row items-center gap-4 md:col-span-2">
          <Blob tone="purple" className="size-12" />
          <h2 className="text-2xl font-semibold tracking-tight">Any Wallet Standard wallet</h2>
        </Tile>
      </div>
    ),
  },
  { title: "On time, or the bond pays you", line: "Your tools write orders. Your wallet signs them. A bonded keeper lands them in their window.", body: <Architecture /> },
  {
    title: "More than the first order",
    line: "Follow a leader, keep the calendar private, guard the price and keep receipts.",
    body: <Points columns="sm:grid-cols-2 lg:grid-cols-4" items={MORE} />,
  },
  {
    title: "Run on devnet, checkable by anyone",
    line: "Devnet orders use a test venue in Phoenix's order format.",
    body: (
      <div className="m-auto grid w-full max-w-6xl gap-5 md:grid-cols-8">
        <Tile wedge="purple" join="right" className="md:col-span-2 md:col-start-1 md:row-start-1"><Stat value="3 s" label="after the window opened, the bonded order landed" /></Tile>
        <Tile wedge="green" cut="stripe" join="right" className="md:col-span-2 md:col-start-1 md:row-start-2"><Stat value="6" label="fills from a real sheet, signed by a test script" /></Tile>
        <Tile className="md:col-span-4 md:col-start-3 md:row-span-2 md:row-start-1">
          <ul className="divide-y">
            {PROOF.map(({ what, ids }) => (
              <li key={what} className="py-2 md:py-3">
                <p>{what}</p>
                <p className="flex flex-wrap gap-x-4 text-sm tabular-nums text-muted-foreground">
                  {ids.map((id) => <a key={id} href={tx(id)} className={link}>{short(id)}</a>)}
                </p>
              </li>
            ))}
          </ul>
        </Tile>
        <Tile wedge="blue" className="md:col-span-2 md:col-start-7 md:row-start-1"><Stat value="0.02" label="SOL paid by the bond for a missed order" /></Tile>
        <Tile wedge="purple" cut="arc" className="md:col-span-2 md:col-start-7 md:row-start-2"><Stat value="0.7 s" label="or so to record a fill after confirmation" /></Tile>
      </div>
    ),
  },
  { title: "One dashboard for all of it", line: "Prices, positions, orders by source, fills, limits and connections. Shown here with demo data.", body: framed(<Shot name="dashboard-now" w={1600} h={900} alt="The Caltab dashboard overview with price charts, positions and orders" />) },
];

// after the last slide comes the home page itself
const COUNT = SLIDES.length + 1;

/** The end of the pitch is the home page's own scene; one more press is the home page. */
function Ending({ back, on }: { back: () => void; on: () => void }) {
  useEffect(() => {
    stageHome(true);
    return () => stageHome(false);
  }, []);
  return (
    <div data-page className="fixed inset-0 z-20">
      <Landing />
      <div className="fixed right-3 bottom-3 flex gap-2 max-md:bottom-24">
        <Button variant="outline" size="icon" aria-label="Previous slide" onClick={back}><ChevronLeft /></Button>
        <Button variant="outline" size="icon" aria-label="Go to the home page" onClick={on}><ChevronRight /></Button>
      </div>
    </div>
  );
}

export function Deck() {
  const [at, setAt] = useState(0);
  const touch = useRef<number | null>(null);
  const go = useCallback((to: (now: number) => number) => setAt((now) => Math.max(0, Math.min(COUNT - 1, to(now)))), []);

  // the slide is in the address, so a reload or a shared link opens the same one
  useEffect(() => {
    const read = () => go(() => (Number(location.hash.slice(1)) || 1) - 1);
    const first = setTimeout(read, 0);
    window.addEventListener("hashchange", read);
    return () => {
      clearTimeout(first);
      window.removeEventListener("hashchange", read);
    };
  }, [go]);
  const now = useRef(0);
  useEffect(() => {
    now.current = at;
  }, [at]);
  const router = useRouter();
  const home = useCallback(() => {
    quietly();
    router.push("/");
  }, [router]);
  const turn = useCallback(
    (to: (from: number) => number) => {
      const next = Math.max(0, Math.min(COUNT, to(now.current)));
      // past the last slide: the home page, which is already what is on screen
      if (next === COUNT) return home();
      if (next === now.current) return;
      changeScene(() => {
        now.current = next;
        history.replaceState(history.state, "", `#${next + 1}`);
        setAt(next);
      });
    },
    [home],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // space on a button or link presses it
      if (e.key === " " && (e.target as Element).closest("a, button")) return;
      const to = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Home: -99, End: 99 }[e.key];
      if (!to) return;
      e.preventDefault();
      turn((from) => (e.key === "End" ? COUNT - 1 : from + to));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [turn]);

  const slide = SLIDES[at];
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => (touch.current = e.touches[0].clientX),
    onTouchEnd: (e: React.TouchEvent) => {
      const moved = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
      if (Math.abs(moved) > 50) turn((from) => from - Math.sign(moved));
    },
  };
  if (!slide)
    return (
      <div {...swipe}>
        <Ending back={() => turn((from) => from - 1)} on={home} />
      </div>
    );
  return (
    <main {...swipe} className="flex h-dvh flex-col overflow-hidden bg-[radial-gradient(ellipse_at_center,transparent_45%,#eef0f6_100%)]">
      <div role="progressbar" aria-label="Slides seen" aria-valuemin={1} aria-valuemax={COUNT} aria-valuenow={at + 1} className="h-1 bg-border">
        <div className="h-full bg-foreground transition-[width]" style={{ width: `${((at + 1) / COUNT) * 100}%` }} />
      </div>
      <section key={at} data-page aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-4 overflow-x-clip overflow-y-auto px-4 py-4 md:px-[4vw] md:py-[3vh]">
        <header className="space-y-2 text-center">
          <h1 className="text-[clamp(1.5rem,min(3.6vw,6vh),3.75rem)] leading-tight font-semibold tracking-tight text-balance outline-none">{slide.title}</h1>
          <p className="mx-auto max-w-4xl text-[clamp(0.95rem,min(1.5vw,2.6vh),1.5rem)] text-balance text-muted-foreground">{slide.line}</p>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3">{slide.body}</div>
      </section>
      <nav aria-label="Slides" className="flex items-center justify-between gap-3 px-4 pb-3">
        <Link href="/" className={cn(link, "text-lg font-semibold tracking-tight no-underline")}>caltab</Link>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" aria-label="Previous slide" disabled={at === 0} onClick={() => turn((n) => n - 1)}><ChevronLeft /></Button>
          <p className="min-w-14 text-center text-sm tabular-nums">{at + 1} / {COUNT}</p>
          <Button variant="outline" size="icon" aria-label="Next slide" onClick={() => turn((n) => n + 1)}><ChevronRight /></Button>
        </div>
      </nav>
    </main>
  );
}
