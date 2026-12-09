// The six steps and the way the parts fit, drawn as tiles with the home page's wires and dots.
import Image from "next/image";
import { Tile } from "@/components/bento";
import { Blob } from "@/components/landing/art";
import { MARKS } from "@/lib/marks";
import { cn } from "@/lib/utils";

export function Logo({ name, size = 28 }: { name: string; size?: number }) {
  return <Image src={`/logos/${name}`} width={size} height={size} alt="" unoptimized className="shrink-0 object-contain" style={{ width: size, height: size }} />;
}

const excel = (
  <svg aria-hidden viewBox="0 0 24 24" className="size-7 shrink-0 fill-[#1d7044]">
    <path d={MARKS.excel} />
  </svg>
);

const STEPS: [title: string, line: string, colour: string, logos: React.ReactNode][] = [
  ["Model", "sized by =HEDGE()", "#9951f5", <><Logo key="s" name="google-sheets.svg" />{excel}</>],
  ["Or say it", "in plain words", "#8271f4", <><Logo key="c" name="google-calendar.svg" /><Logo key="n" name="notion.svg" /><Logo key="a" name="claude.svg" /></>],
  ["Read back", "exact numbers", "#5ea8f3", <Image key="ct" src="/caltab-icon.svg" width={28} height={28} alt="" className="invert" />],
  ["Sign", "in your wallet", "#46bbd8", <><Logo key="p" name="phantom.png" /><Logo key="s" name="solflare.png" /></>],
  ["Land", "or the bond pays you", "#3cc4a8", <Logo key="p" name="phoenix.svg" />],
  ["Proof", "FILLED, on chain", "#2fbf6b", <><Logo key="s" name="google-sheets.svg" /><Logo key="c" name="google-calendar.svg" /></>],
];

export function Flow() {
  return (
    <ol className="m-auto grid w-full max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {STEPS.map(([title, line, colour, logos], i) => (
        <li key={title} className="flex">
          <Tile join={i % 3 === 2 ? undefined : "right"} className="min-h-40 flex-1 justify-between lg:min-h-48">
            <div className="flex items-center justify-between gap-3">
              <span className="grid size-10 place-items-center rounded-full font-semibold text-white" style={{ background: colour }}>{i + 1}</span>
              <span className="flex items-center gap-2">{logos}</span>
            </div>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
              <p className="text-muted-foreground">{line}</p>
            </div>
          </Tile>
        </li>
      ))}
    </ol>
  );
}

/** Curves across a gap, from heights on the left to heights on the right, in percent. */
function Wires({ links }: { links: [from: number, to: number, colour: string][] }) {
  return (
    <div aria-hidden className="relative hidden w-10 shrink-0 lg:block">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        {links.map(([from, to, colour], i) => <path key={i} d={`M0 ${from}C60 ${from} 40 ${to} 100 ${to}`} fill="none" stroke={colour} strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
      </svg>
      {links.flatMap(([from, to]) => [[0, from], [100, to]]).map(([x, y], i) => <span key={i} className="absolute size-[7px] -translate-1/2 rounded-full bg-neutral-800" style={{ left: `${x}%`, top: `${y}%` }} />)}
    </div>
  );
}

function Part({ name, does, logo, className }: { name: string; does: string; logo?: React.ReactNode; className?: string }) {
  return (
    <Tile className={cn("flex-row items-center gap-3 rounded-2xl p-3 md:p-3", className)}>
      {logo}
      <div className="min-w-0">
        <h2 className="font-semibold">{name}</h2>
        <p className="text-sm text-muted-foreground">{does}</p>
      </div>
    </Tile>
  );
}

const column = "grid min-w-0 flex-1 grid-rows-4 gap-3 max-lg:grid-rows-none";

export function Architecture() {
  return (
    <div className="m-auto flex w-full max-w-6xl flex-col gap-3 lg:h-full lg:max-h-[30rem] lg:flex-row lg:gap-0">
      <div className={column}>
        <Part name="Sheets, Excel" does="where you work" logo={<Logo name="google-sheets.svg" />} />
        <Part name="Calendar" does="orders as events" logo={<Logo name="google-calendar.svg" />} />
        <Part name="Notion" does="orders in words" logo={<Logo name="notion.svg" />} />
        <Part name="Your AI" does="drafts and watches" logo={<Logo name="claude.svg" />} />
      </div>
      <Wires links={[[12.5, 33, "#c86bf0"], [37.5, 37.5, "#f0685c"], [62.5, 42, "#5ea8f3"], [87.5, 87.5, "#d97757"]]} />
      <div className={column}>
        <Part name="Worker" does="keeps your tools in step" className="lg:row-span-3" />
        <Part name="MCP server" does="no way to sign" />
      </div>
      <Wires links={[[37.5, 33, "#5ea8f3"], [87.5, 55, "#d97757"]]} />
      <div className={column}>
        <Part name="Relay" does="builds and sends. Holds no keys." logo={<Blob tone="purple" className="size-12" />} className="lg:row-span-3" />
        <Part name="Market data" does="Phoenix, odds" />
      </div>
      <Wires links={[[30, 12.5, "#c86bf0"], [37.5, 37.5, "#5ea8f3"], [45, 75, "#2fbf6b"]]} />
      <div className={column}>
        <Part name="Your wallet" does="the only signature" logo={<Logo name="solflare.png" />} />
        <Part name="Keeper" does="lands it on time, or its bond pays" logo={<Blob tone="yellow" className="size-10" />} />
        <Tile className="gap-2 rounded-2xl p-3 md:p-3 lg:row-span-2">
          <h2 className="flex items-center gap-2 font-semibold"><Logo name="solana.svg" size={20} /> Solana</h2>
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li className="flex items-center gap-2"><Logo name="phoenix.svg" size={16} /> Phoenix order format</li>
            <li>Duty program</li>
            <li>Durable nonce</li>
          </ul>
        </Tile>
      </div>
    </div>
  );
}
