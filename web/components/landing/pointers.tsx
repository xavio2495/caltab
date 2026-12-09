"use client";

// Coloured pointers wander the page. A try at scrolling calls them all to the button that leads on.
import { useEffect, useState } from "react";

const POINTERS = [
  { name: "Sheets", colour: "#1f9d4c" },
  { name: "Notion", colour: "#111111" },
  { name: "Calendar", colour: "#2f7fe0" },
  { name: "Your AI", colour: "#d97757" },
  { name: "Wallet", colour: "#9951f5" },
];
// around the button: above, left, right and below it, clear of its words
const RING = [[-130, -34], [-150, 30], [96, -30], [118, 26], [-20, 46]];
const KEYS = ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "End", " "];

// anywhere but over the words: across the middle of the page they keep to its two sides
const anywhere = () =>
  POINTERS.map(() => {
    const y = 12 + Math.random() * 80;
    const x = y > 20 && y < 80 ? (Math.random() < 0.5 ? 3 : 81) + Math.random() * 12 : 4 + Math.random() * 88;
    return [x, y];
  });

export function Pointers({ target }: { target: string }) {
  const [spots, setSpots] = useState<number[][]>([]);
  const [called, setCalled] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const first = setTimeout(() => setSpots(anywhere()), 100);
    const wander = setInterval(() => setSpots(anywhere()), 2600);
    let back: ReturnType<typeof setTimeout>;
    const call = () => {
      const button = document.getElementById(target)?.getBoundingClientRect();
      if (!button) return;
      setCalled({ x: button.left + button.width / 2, y: button.top + button.height / 2 });
      clearTimeout(back);
      back = setTimeout(() => setCalled(null), 3000);
    };
    const key = (e: KeyboardEvent) => KEYS.includes(e.key) && !(e.target instanceof HTMLElement && e.target.closest("a, button")) && call();
    window.addEventListener("wheel", call, { passive: true });
    window.addEventListener("touchmove", call, { passive: true });
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(first);
      clearTimeout(back);
      clearInterval(wander);
      window.removeEventListener("wheel", call);
      window.removeEventListener("touchmove", call);
      window.removeEventListener("keydown", key);
    };
  }, [target]);

  return (
    <>
      {called && (
        <div className="pointer-events-none fixed z-40" style={{ left: called.x, top: called.y }}>
          <span aria-hidden className="absolute h-14 w-40 -translate-1/2 rounded-full border-2 border-blue motion-safe:animate-ping" />
          <p role="status" className="absolute top-[4.75rem] -translate-x-1/2 rounded-full bg-foreground px-4 py-1.5 text-sm font-medium whitespace-nowrap text-background shadow-lg">Click Get started</p>
        </div>
      )}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-30 overflow-hidden motion-reduce:hidden">
        {spots.map(([x, y], i) => (
          <div
            key={POINTERS[i].name}
            className="absolute transition-all ease-in-out"
            style={{
              left: called ? called.x + RING[i][0] : `${x}%`,
              top: called ? called.y + RING[i][1] : `${y}%`,
              transitionDuration: called ? "550ms" : "2600ms",
            }}
          >
            <svg width="20" height="22" viewBox="0 0 20 22" className="drop-shadow">
              <path d="M2 2 L2 18 L6.5 14 L9.5 20.5 L13 19 L10 12.5 L16.5 12.5 Z" fill={POINTERS[i].colour} stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            <span className="ml-3 hidden rounded-full px-2 py-0.5 text-xs font-medium text-white sm:inline-block" style={{ background: POINTERS[i].colour }}>{POINTERS[i].name}</span>
          </div>
        ))}
      </div>
    </>
  );
}
