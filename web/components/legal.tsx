import Link from "next/link";
import { Chips, Feature, Stat, Tile } from "@/components/bento";
import { buttonVariants } from "@/components/ui/button";

/** The four tiles around the title of the terms and privacy pages. */
export function Around({ other, label }: { other: string; label: string }) {
  return (
    <>
      <Tile join="right" className="md:col-start-1"><Stat value="0" label="private keys or seed phrases held" /></Tile>
      <Tile join="left" className="md:col-start-5"><Chips items={["Devnet only", "AGPL-3.0", "Open source"]} /></Tile>
      <Tile wedge="green" cut="arc" join="right" className="md:col-start-1"><Feature tone="pink" title="Leave any time" line="Disconnect and delete your data from the dashboard." /></Tile>
      <Tile wedge="blue" className="items-center justify-center md:col-start-5"><Link href={other} className={buttonVariants({ variant: "outline", size: "lg" })}>{label}</Link></Tile>
    </>
  );
}

export function Sections({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <>
      {items.map(([title, body], i) => (
        <Tile key={title} className={items.length % 2 && i === 0 ? "md:col-span-6 md:pt-20" : `md:col-span-3 ${i < 2 ? "md:pt-20" : ""}`}>
          <h2 className="text-lg font-semibold">{title}</h2>
          <div className="space-y-2 text-muted-foreground">{body}</div>
        </Tile>
      ))}
    </>
  );
}
