import { Tile } from "@/components/site";

export function Sections({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <>
      {items.map(([title, body], i) => (
        <Tile key={title} className={items.length % 2 && i === 0 ? "md:col-span-6" : "md:col-span-3"}>
          <h2 className="text-lg font-semibold">{title}</h2>
          <div className="space-y-2 text-muted-foreground">{body}</div>
        </Tile>
      ))}
    </>
  );
}
