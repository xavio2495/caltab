// Three tall cards across the frame, for the pitch scenes: a drawing on top, a title, a line under it.
// All three slots are there from the first frame (a faint outline); each card tilts in to its own slot.
import { interpolate, useCurrentFrame } from "remotion";
import { Pop } from "./ui";
import { C, OUT, pane } from "./theme";

export const COL_W = 552;
export const colX = (i: number) => 96 + i * (COL_W + 36);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** `active`: the frames in which this card's line is being spoken; it lifts a little then. */
export function Col({ i, at, title, sub, tone, children, active }: { i: number; at: number; title: string; sub: string; tone: string; children: React.ReactNode; active?: [number, number] }) {
  const frame = useCurrentFrame();
  const k = interpolate(frame, [at + 14, at + 30], [0, 1], { ...clamp, easing: OUT });
  const tilt = interpolate(frame, [at, at + 28], [14, 0], { ...clamp, easing: OUT });
  const lift = active ? interpolate(frame, [active[0], active[0] + 12, active[1] - 8, active[1]], [0, 1, 1, 0], clamp) : 0;
  return (
    <>
      {/* the empty slot, until the card arrives */}
      <div style={{ position: "absolute", left: colX(i), top: 250, width: COL_W, height: 640, borderRadius: 24, border: `3px dashed ${C.line}`, opacity: interpolate(frame, [at, at + 10], [1, 0], clamp) }} />
      <Pop at={at} style={{ position: "absolute", left: colX(i), top: 250, width: COL_W, height: 640, perspective: 1600 }}>
        <div style={{ ...pane, height: "100%", borderColor: tone, borderWidth: 3, padding: "0 36px 36px", boxSizing: "border-box", display: "flex", flexDirection: "column", transform: `rotateY(${tilt * (i - 1 || 1)}deg) scale(${1 + lift * 0.03})`, boxShadow: lift ? `0 ${18 + lift * 30}px ${40 + lift * 30}px -12px rgb(20 30 70 / ${0.22 + lift * 0.14})` : pane.boxShadow }}>
          <div style={{ height: 360, display: "grid", placeItems: "center" }}>{children}</div>
          <div style={{ fontSize: 54, fontWeight: 600, letterSpacing: "-0.03em", color: C.ink, lineHeight: 1.1, opacity: k, transform: `translateY(${(1 - k) * 14}px)` }}>{title}</div>
          <div style={{ fontSize: 32, color: C.muted, marginTop: 14, lineHeight: 1.3, opacity: k }}>{sub}</div>
        </div>
      </Pop>
    </>
  );
}

export const Head = ({ at, children }: { at: number; children: React.ReactNode }) => {
  const frame = useCurrentFrame();
  const k = interpolate(frame, [at, at + 14], [0, 1], { ...clamp, easing: OUT });
  return <div style={{ position: "absolute", left: 96, right: 96, top: 96, fontSize: 84, fontWeight: 600, letterSpacing: "-0.04em", color: C.ink, opacity: k, transform: `translateY(${(1 - k) * 20}px)` }}>{children}</div>;
};
