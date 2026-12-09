"use client";

// The wall of a sphere seen from inside, behind every public page, and the way from one page to the
// next: the page fades, the sphere turns to another face, and pointers set the new tiles in place.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const STEP = Math.PI / 12;
const SPAN = Array.from({ length: 49 }, (_, i) => (i / 48) * 2 * Math.PI);
const LINES = [
  // longitudes, then latitudes, every fifteen degrees: turned by whole steps it looks the same again
  ...Array.from({ length: 24 }, (_, i) => SPAN.map((a) => [Math.sin(i * STEP) * Math.cos(a), Math.sin(a), Math.cos(i * STEP) * Math.cos(a)])),
  ...Array.from({ length: 11 }, (_, i) => SPAN.map((a) => [Math.sin(a) * Math.cos((i - 5) * STEP), Math.sin((i - 5) * STEP), Math.cos(a) * Math.cos((i - 5) * STEP)])),
];

function draw(yaw: number, pitch: number) {
  let d = "";
  for (const line of LINES) {
    let pen = "M";
    for (const [px, py, pz] of line) {
      const x = px * Math.cos(yaw) + pz * Math.sin(yaw);
      const turned = pz * Math.cos(yaw) - px * Math.sin(yaw);
      const y = py * Math.cos(pitch) - turned * Math.sin(pitch);
      const z = turned * Math.cos(pitch) + py * Math.sin(pitch);
      if (z < -0.2) {
        pen = "M";
        continue;
      }
      // seen from a little behind the centre, which bows every line
      const k = 760 / (z + 0.55);
      d += `${pen}${(720 + x * k).toFixed(0)} ${(450 + y * k).toFixed(0)}`;
      pen = "L";
    }
  }
  return d;
}

const REST = draw(0, 0);
const COLOURS = ["#1f9d4c", "#111111", "#2f7fe0", "#d97757", "#9951f5"];
const OUT = 140;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// pages left behind stay in the document, hidden
const shown = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.getClientRects().length);

export function Wall() {
  const path = usePathname();
  const router = useRouter();
  const lines = useRef<SVGPathElement>(null);
  const pointers = useRef<HTMLDivElement>(null);
  const leaving = useRef<Animation[]>([]);
  const last = useRef(path);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target || a.hasAttribute("download") || a.origin !== location.origin || a.pathname === location.pathname) return;
      // files are for the browser to open
      if (/\.\w+$/.test(a.pathname) || calm()) return;
      e.preventDefault();
      leaving.current = shown("[data-page]").map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT, fill: "forwards" }));
      clearTimeout(timer);
      timer = setTimeout(() => router.push(a.pathname + a.search + a.hash), OUT);
    };
    // ahead of the links' own handling, which then sees the click as taken
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [router]);

  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    for (const a of leaving.current) a.cancel();
    leaving.current = [];
    const pages = shown("[data-page]");
    if (calm()) {
      for (const el of pages) el.animate([{ opacity: 0 }, { opacity: 1 }], 200);
      return;
    }
    for (const el of pages) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 180, fill: "backwards" });

    const start = performance.now();
    const grid = lines.current;
    let frame = requestAnimationFrame(function turn(now) {
      const t = Math.min(1, (now - start) / 620);
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      grid?.setAttribute("d", t < 1 ? draw(eased * STEP * 3, Math.sin(Math.PI * eased) * 0.35) : REST);
      if (t < 1) frame = requestAnimationFrame(turn);
    });

    const hands = [...(pointers.current?.children ?? [])] as HTMLElement[];
    const placed = shown("[data-tile]").filter((el) => el.getBoundingClientRect().top < innerHeight);
    const running = placed.flatMap((tile, i) => {
      const box = tile.getBoundingClientRect();
      const from = box.left + box.width / 2 < innerWidth / 2 ? -1 : 1;
      const [dx, dy] = [from * Math.min(220, innerWidth / 4), i % 2 ? 90 : -60];
      const timing = { duration: 480, delay: 260 + Math.min(i, 6) * 55, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" as const };
      const moves = [tile.animate([{ opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.94)` }, { opacity: 1, transform: "none" }], timing)];
      const hand = hands[i];
      if (hand) {
        const [x, y] = [box.left + box.width / 2, box.top + Math.min(box.height / 2, 120)];
        moves.push(
          hand.animate([{ opacity: 1, transform: `translate(${x + dx}px, ${y + dy}px)` }, { opacity: 1, transform: `translate(${x}px, ${y}px)`, offset: 0.8 }, { opacity: 0, transform: `translate(${x + from * 40}px, ${y + 30}px)` }], {
            ...timing,
            duration: 600,
            fill: "none",
          }),
        );
      }
      return moves;
    });
    return () => {
      cancelAnimationFrame(frame);
      grid?.setAttribute("d", REST);
      for (const a of running) a.cancel();
    };
  }, [path]);

  // the dashboard and the slides have their own ground
  const bare = path.startsWith("/app") || path.startsWith("/deck");
  return (
    <>
      <div aria-hidden className={cn("pointer-events-none fixed inset-0 -z-10 overflow-hidden", bare && "hidden")}>
        <div className={cn("absolute inset-0 transition-opacity duration-500", path !== "/" && "opacity-50")}>
          <svg viewBox="0 0 1440 900" preserveAspectRatio="none" className="size-full text-foreground/[0.09] [mask-image:radial-gradient(ellipse_at_center,transparent_18%,#000_85%)]">
            <path ref={lines} d={REST} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />
          </svg>
          {/* the wall turns away towards the rim */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#fff_30%,transparent_62%,rgb(94_110_160/0.16)_100%)]" />
        </div>
      </div>
      <div ref={pointers} aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
        {COLOURS.map((colour) => (
          <svg key={colour} width="24" height="26" viewBox="0 0 20 22" className="absolute top-0 left-0 opacity-0 drop-shadow">
            <path d="M2 2 L2 18 L6.5 14 L9.5 20.5 L13 19 L10 12.5 L16.5 12.5 Z" fill={colour} stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        ))}
      </div>
    </>
  );
}
