// Helpers for scenes built as a run of stages that cross-fade: a stage with its own clock, an easing ramp and a centred heading.
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from "remotion";
import { Words } from "./Words";
import { OUT } from "./theme";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const ramp = (f: number, a: number, b: number, easing = OUT) => interpolate(f, [a, b], [0, 1], { easing, ...clamp });

function Fade({ len, children }: { len: number; children: React.ReactNode }) {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 8, len - 8, len], [0, 1, 1, 0], clamp);
  return <AbsoluteFill style={{ opacity: o, transform: `translateY(${(1 - o) * 10}px)` }}>{children}</AbsoluteFill>;
}
/** Frames [a, b) of the scene with a local clock, fading in and out over 8 frames. */
export const Seg = ({ a, b, children }: { a: number; b: number; children: React.ReactNode }) => (
  <Sequence from={a} durationInFrames={b - a} layout="none">
    <Fade len={b - a}>{children}</Fade>
  </Sequence>
);
export const Heading = ({ text, at = 0, size = 64, top = 96 }: { text: string; at?: number; size?: number; top?: number }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top, textAlign: "center" }}>
    <Words text={text} at={at} size={size} />
  </div>
);
