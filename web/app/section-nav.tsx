"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** Quick-scroll list fixed at the bottom right on wide screens; the section in view is marked. */
export function SectionNav({ sections }: { sections: [id: string, label: string][] }) {
  const [active, setActive] = useState(sections[0][0]);
  useEffect(() => {
    const onScroll = () => {
      // the last section whose top has passed a third of the way down; the last one at the very end
      const line = window.innerHeight / 3;
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const passed = sections.filter(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line);
      setActive(end ? sections.at(-1)![0] : (passed.at(-1) ?? sections[0])[0]);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [sections]);

  // not over the first screen, where it would cover the table
  if (active === sections[0][0]) return null;
  return (
    <nav aria-label="Sections" className="fixed right-4 bottom-4 z-20 hidden flex-col gap-0.5 rounded-2xl border bg-background/90 p-1.5 text-xs backdrop-blur xl:flex">
      {sections.map(([id, label]) => (
        <a
          key={id}
          href={`#${id}`}
          aria-current={active === id ? "true" : undefined}
          className={cn("flex items-center gap-2 rounded-xl px-3 py-1.5", active === id ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}
        >
          <span aria-hidden className={cn("size-1.5 rounded-full", active === id ? "bg-foreground" : "bg-foreground/25")} />
          {label}
        </a>
      ))}
    </nav>
  );
}
