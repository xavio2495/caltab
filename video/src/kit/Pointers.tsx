// The site's five coloured pointers (web/components/wall.tsx), flown by keyframes in frames.
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Sfx } from "./Sfx";
import { EASE } from "./theme";

export const POINTERS = {
  Sheets: "#1f9d4c",
  Notion: "#111111",
  Calendar: "#2f7fe0",
  "Your AI": "#d97757",
  Wallet: "#9951f5",
} as const;
export type Who = keyof typeof POINTERS;

/** [frame, x, y] in 1920x1080 pixels; the pointer flies between them on the site's curve. */
export type Key = [number, number, number];

export type Flight = {
  who: Who;
  keys: Key[];
  /** show the name pill beside the arrow, as on the home page */
  label?: boolean;
  /** frames at which it clicks: a short press and a ring */
  clicks?: number[];
  /** something it holds, drawn just below and right of the tip, between frames [from, to] */
  carry?: { node: React.ReactNode; from: number; to: number };
};

export function place(keys: Key[], frame: number) {
  // eased per leg, so each flight starts and lands softly
  const opts = { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  const i = Math.max(0, keys.findLastIndex((k) => k[0] <= frame));
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  if (a === b || a[0] === b[0]) return { x: a[1], y: a[2] };
  return { x: interpolate(frame, [a[0], b[0]], [a[1], b[1]], opts), y: interpolate(frame, [a[0], b[0]], [a[2], b[2]], opts) };
}

export function Arrow({ colour, size = 34 }: { colour: string; size?: number }) {
  return (
    <svg width={size} height={size * 1.1} viewBox="0 0 20 22" style={{ filter: "drop-shadow(0 2px 3px rgb(0 0 0 / 0.25))", overflow: "visible" }}>
      <path d="M2 2 L2 18 L6.5 14 L9.5 20.5 L13 19 L10 12.5 L16.5 12.5 Z" fill={colour} stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

/** Any number of pointers on one layer. Put it last in a scene so it sits on top. */
export function Pointers({ flights }: { flights: Flight[] }) {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {flights.map(({ who, keys, label, clicks = [], carry }, n) => {
        const { x, y } = place(keys, frame);
        const colour = POINTERS[who];
        const press = clicks.reduce((m, c) => Math.max(m, interpolate(frame - c, [0, 3, 8], [0, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })), 0);
        const rings = clicks.filter((c) => frame >= c && frame < c + 18);
        return (
          <div key={n} style={{ position: "absolute", left: x, top: y, transform: `scale(${1 - press * 0.15})`, transformOrigin: "0 0" }}>
            {clicks.map((c) => <Sfx key={`s${c}`} name="click" at={c} />)}
            {rings.map((c) => (
              <span key={c} style={{ position: "absolute", left: -22, top: -22, width: 44, height: 44, borderRadius: 99, border: `3px solid ${colour}`, opacity: 1 - (frame - c) / 18, transform: `scale(${0.4 + (frame - c) / 12})` }} />
            ))}
            {carry && frame >= carry.from && frame <= carry.to && <div style={{ position: "absolute", left: 18, top: 26 }}>{carry.node}</div>}
            <Arrow colour={colour} />
            {label && <span style={{ position: "absolute", left: 30, top: 26, padding: "4px 12px", borderRadius: 99, background: colour, color: "#fff", fontSize: 20, fontWeight: 500, whiteSpace: "nowrap" }}>{who}</span>}
          </div>
        );
      })}
    </AbsoluteFill>
  );
}
