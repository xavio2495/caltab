// Pieces the diagram scenes share: boxes that pop in, chips, wires that draw themselves, ticks.
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, EASE, OUT, pane } from "./theme";
import { Pop } from "./ui";

export const mono = "ui-monospace, SFMono-Regular, Menlo, monospace";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const Fade = ({ from, to, children }: { from?: number; to?: number; children: React.ReactNode }) => {
  const frame = useCurrentFrame();
  const a = from === undefined ? 1 : interpolate(frame, [from, from + 14], [0, 1], { ...clamp, easing: OUT });
  const b = to === undefined ? 1 : interpolate(frame, [to, to + 20], [1, 0], clamp);
  return <AbsoluteFill style={{ opacity: a * b }}>{children}</AbsoluteFill>;
};

function Late({ at, children }: { at: number; children: React.ReactNode }) {
  const frame = useCurrentFrame();
  return <span style={{ marginLeft: "auto", opacity: interpolate(frame, [at, at + 10], [0, 1], clamp), transform: `translateY(${interpolate(frame, [at, at + 10], [10, 0], clamp)}px)` }}>{children}</span>;
}

export function Box({ x, y, w, h = 190, at, title, sub, children, tone = C.ink, tag }: { x: number; y: number; w: number; h?: number; at: number; title: string; sub?: string; children?: React.ReactNode; tone?: string; tag?: { at: number; text: string; bg: string } }) {
  return (
    <Pop at={at} style={{ position: "absolute", left: x, top: y, width: w, height: h }}>
      <div style={{ ...pane, height: "100%", borderColor: tone, borderWidth: 3, display: "flex", alignItems: "center", gap: 26, padding: "0 36px", boxSizing: "border-box" }}>
        {children}
        <div>
          <div style={{ fontSize: 52, fontWeight: 600, letterSpacing: "-0.02em", color: C.ink, lineHeight: 1.1, whiteSpace: "nowrap" }}>{title}</div>
          {sub && <div style={{ fontSize: 32, color: C.muted, marginTop: 8, whiteSpace: "nowrap" }}>{sub}</div>}
        </div>
        {tag && <Late at={tag.at}><span style={{ background: tag.bg, borderRadius: 14, padding: "10px 22px", fontSize: 38, fontFamily: mono, color: C.ink, whiteSpace: "nowrap" }}>{tag.text}</span></Late>}
      </div>
    </Pop>
  );
}

export const Chip = ({ x, y, at, text, colour, mono: m }: { x: number; y: number; at: number; text: string; colour: string; mono?: boolean }) => (
  <Pop at={at} style={{ position: "absolute", left: x, top: y }} sound="pop">
    <span style={{ display: "inline-block", background: colour, color: "#fff", borderRadius: 999, padding: "10px 28px", fontSize: 34, fontWeight: 600, fontFamily: m ? mono : undefined, whiteSpace: "nowrap" }}>{text}</span>
  </Pop>
);

// a straight or elbowed line that draws itself between frames
export function Line({ pts, at, len = 24, colour }: { pts: [number, number][]; at: number; len?: number; colour: string }) {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [at, at + len], [0, 1], { ...clamp, easing: EASE });
  return (
    <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <polyline points={pts.map((q) => q.join(",")).join(" ")} fill="none" stroke={colour} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} />
    </svg>
  );
}

export const Tick = ({ colour = C.green, size = 54 }: { colour?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill={colour} /><path d="M9 16.5l5 5 9-10" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const Shield = ({ colour = C.red }: { colour?: string }) => (
  <svg width={64} height={64} viewBox="0 0 32 32" style={{ flexShrink: 0 }}><path d="M16 3l11 4v8c0 7-5 12-11 14C10 27 5 22 5 15V7z" fill="none" stroke={colour} strokeWidth="2.4" strokeLinejoin="round" /><path d="M11 16l4 4 7-8" fill="none" stroke={colour} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

