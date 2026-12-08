import { cn } from "@/lib/utils";

const TONES = { plain: "bg-muted", ink: "bg-foreground text-background", line: "border bg-card" };

/** One tile of a bento grid. */
export function Tile({ tone = "plain", className, ...rest }: React.ComponentProps<"div"> & { tone?: keyof typeof TONES }) {
  return <div className={cn("flex min-w-0 flex-col rounded-3xl p-6", TONES[tone], className)} {...rest} />;
}

/** A framed view of one part of Caltab. */
export function Window({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <figure className={cn("min-w-0 overflow-hidden rounded-3xl border bg-card", className)}>
      <figcaption className="flex items-center gap-3 border-b px-5 py-3 text-xs text-muted-foreground">
        <span aria-hidden className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="size-2.5 rounded-full bg-foreground/15" />
          ))}
        </span>
        {title}
      </figcaption>
      {children}
    </figure>
  );
}
