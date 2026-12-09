// The pieces of the mosaic: tiles of mixed sizes, a tall one in the middle with a globe that bites
// into its neighbours, numbers, chips, a small chart, and wires with dot joints between tiles.
import { Blob } from "@/components/landing/art";
import { cn } from "@/lib/utils";

const WIRES = { purple: "#c86bf0", red: "#f0685c", blue: "#5ea8f3", green: "#2fbf6b" };
type Tone = keyof typeof WIRES;
// one soft shape of colour per tile, cut a few ways
const CUTS = {
  corner: (c: string) => `linear-gradient(135deg, transparent 62%, ${c} 62%)`,
  mirror: (c: string) => `linear-gradient(225deg, transparent 62%, ${c} 62%)`,
  arc: (c: string) => `radial-gradient(circle at 100% 0, ${c} 36%, transparent calc(36% + 1px))`,
  stripe: (c: string) => `linear-gradient(135deg, transparent 56%, ${c} 56% 70%, transparent 70% 76%, ${c} 76% 82%, transparent 82%)`,
};
type Cut = keyof typeof CUTS;
type Side = "right" | "left" | "down";

/** One tile of a bento grid. The grid is six wide, so a tile takes 2, 3, 4 or all 6. */
export function Tile({ className, children, wedge, cut = "corner", join, ...props }: React.ComponentProps<"section"> & { wedge?: Tone; cut?: Cut; join?: Side | Side[] }) {
  return (
    <section data-tile className={cn("relative flex min-w-0 flex-col gap-3 rounded-3xl border bg-white/85 p-6 shadow-sm backdrop-blur-sm md:p-7", className)} {...props}>
      {wedge && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-3xl opacity-15" style={{ background: CUTS[cut](WIRES[wedge]) }} />}
      {[join ?? []].flat().map((to) => <Wire key={to} to={to} />)}
      {children}
    </section>
  );
}

/** A short curve across the gap to the next tile, with a dot at each joint. */
function Wire({ to }: { to: Side }) {
  const across = to !== "down";
  return (
    <svg
      aria-hidden
      width={across ? 28 : 40}
      height={across ? 40 : 28}
      viewBox={across ? "0 0 28 40" : "0 0 40 28"}
      className={cn("pointer-events-none absolute z-10 overflow-visible", across ? "top-1/2 -mt-5 hidden md:block" : "top-full left-12 -mt-1.5", to === "right" && "left-full -ml-1.5", to === "left" && "right-full -mr-1.5")}
    >
      <path d={across ? "M2 8C16 8 12 32 26 32" : "M8 2C8 16 32 12 32 26"} fill="none" stroke={across ? WIRES.blue : WIRES.purple} strokeWidth="2" />
      <circle cx={across ? 2 : 8} cy={across ? 8 : 2} r="3.5" fill="#222" />
      <circle cx={across ? 26 : 32} cy={across ? 32 : 26} r="3.5" fill="#222" />
    </svg>
  );
}

function Globe() {
  return (
    <span aria-hidden className="absolute -bottom-16 left-1/2 z-20 grid size-32 -translate-x-1/2 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#fff,#e4e9f7_70%,#c9d2ee)] shadow-[0_0_0_12px_#fff]">
      <svg viewBox="0 0 100 100" className="absolute inset-0 text-foreground/15">
        {[48, 32, 14].map((r) => <ellipse key={r} cx="50" cy="50" rx={r} ry="48" fill="none" stroke="currentColor" />)}
        {[32, 14].map((r) => <ellipse key={r} cx="50" cy="50" rx="48" ry={r} fill="none" stroke="currentColor" />)}
      </svg>
      <Blob tone="purple" className="relative" />
    </span>
  );
}

/** The tall tile in the middle, with the page's title. */
export function Hero({ title, line }: { title: string; line: string }) {
  return (
    <Tile className="z-10 items-center justify-start pt-10 pb-24 text-center max-md:mb-14 md:col-span-2 md:col-start-3 md:row-span-2 md:row-start-1">
      <h1 className="text-4xl font-semibold tracking-tight text-balance outline-none lg:text-5xl">{title}</h1>
      <p className="max-w-xs text-lg text-balance text-muted-foreground">{line}</p>
      <Globe />
    </Tile>
  );
}

export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <>
      <p className="mt-auto text-5xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="text-muted-foreground">{label}</p>
    </>
  );
}

const TILTS = ["-rotate-6 bg-[#d6f5dc]", "rotate-3 bg-[#dbeafe]", "-rotate-2 bg-[#fdf6a8]", "rotate-6 bg-[#fde0d4]", "-rotate-3 bg-[#e9ddff]"];

export function Chips({ items }: { items: string[] }) {
  return (
    <ul className="my-auto flex flex-wrap justify-center gap-2 py-2">
      {items.map((item, i) => <li key={item} className={cn("rounded-full px-3.5 py-1.5 text-sm font-medium shadow-sm", TILTS[i % TILTS.length])}>{item}</li>)}
    </ul>
  );
}

export function Bars({ label }: { label: string }) {
  return (
    <>
      <div aria-hidden className="mt-auto flex h-20 items-end gap-1.5">
        {[38, 52, 44, 66, 58, 80, 70, 96].map((h, i) => <span key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%`, background: Object.values(WIRES)[Math.floor(i / 2)] }} />)}
      </div>
      <p className="text-sm text-muted-foreground">{label}</p>
    </>
  );
}

export function Feature({ tone, title, line }: { tone: "green" | "yellow" | "purple" | "pink"; title: string; line: React.ReactNode }) {
  return (
    <>
      <Blob tone={tone} className="size-14" />
      <h2 className="mt-auto text-xl font-semibold tracking-tight">{title}</h2>
      <p className="text-muted-foreground">{line}</p>
    </>
  );
}
