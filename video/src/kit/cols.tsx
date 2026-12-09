// Three tall cards across the frame, for the pitch scenes: a drawing on top, a title, a line under it.
import { interpolate, useCurrentFrame } from "remotion";
import { Pop } from "./ui";
import { C, OUT, pane } from "./theme";

export const COL_W = 552;
export const colX = (i: number) => 96 + i * (COL_W + 36);

export function Col({ i, at, title, sub, tone, children }: { i: number; at: number; title: string; sub: string; tone: string; children: React.ReactNode }) {
  const frame = useCurrentFrame();
  const k = interpolate(frame, [at + 14, at + 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: OUT });
  return (
    <Pop at={at} style={{ position: "absolute", left: colX(i), top: 250, width: COL_W, height: 640 }}>
      <div style={{ ...pane, height: "100%", borderColor: tone, borderWidth: 3, padding: "0 36px 36px", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
        <div style={{ height: 340, display: "grid", placeItems: "center" }}>{children}</div>
        <div style={{ fontSize: 54, fontWeight: 600, letterSpacing: "-0.03em", color: C.ink, lineHeight: 1.1, opacity: k, transform: `translateY(${(1 - k) * 14}px)` }}>{title}</div>
        <div style={{ fontSize: 32, color: C.muted, marginTop: 14, lineHeight: 1.3, opacity: k }}>{sub}</div>
      </div>
    </Pop>
  );
}

export const Head = ({ at, children }: { at: number; children: React.ReactNode }) => {
  const frame = useCurrentFrame();
  const k = interpolate(frame, [at, at + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: OUT });
  return <div style={{ position: "absolute", left: 96, right: 96, top: 96, fontSize: 84, fontWeight: 600, letterSpacing: "-0.04em", color: C.ink, opacity: k, transform: `translateY(${(1 - k) * 20}px)` }}>{children}</div>;
};
