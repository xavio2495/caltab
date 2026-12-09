// The wire sphere behind every public page of the site (web/components/wall.tsx), turned by the frame.
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C } from "./theme";

const STEP = Math.PI / 12;
const SPAN = Array.from({ length: 49 }, (_, i) => (i / 48) * 2 * Math.PI);
const LINES = [
  ...Array.from({ length: 24 }, (_, i) => SPAN.map((a) => [Math.sin(i * STEP) * Math.cos(a), Math.sin(a), Math.cos(i * STEP) * Math.cos(a)])),
  ...Array.from({ length: 11 }, (_, i) => SPAN.map((a) => [Math.sin(a) * Math.cos((i - 5) * STEP), Math.sin((i - 5) * STEP), Math.cos(a) * Math.cos((i - 5) * STEP)])),
];

export function draw(yaw: number, pitch: number) {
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
      const k = 760 / (z + 0.55);
      d += `${pen}${(720 + x * k).toFixed(0)} ${(450 + y * k).toFixed(0)}`;
      pen = "L";
    }
  }
  return d;
}

/** The sphere, white in the middle where the words are. `yaw` defaults to a slow turn with time. */
export function Sphere({ yaw, pitch = 0, strength = 0.09, glow = true }: { yaw?: number; pitch?: number; strength?: number; glow?: boolean }) {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <svg viewBox="0 0 1440 900" preserveAspectRatio="none" style={{ width: "100%", height: "100%" }}>
        <path d={draw(yaw ?? frame * 0.0025, pitch)} fill="none" stroke={`rgb(37 37 37 / ${strength})`} strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
      </svg>
      {glow && <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, #fff 30%, rgb(255 255 255 / 0.6) 55%, transparent 82%)" }} />}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 62%, rgb(94 110 160 / 0.16) 100%)" }} />
    </AbsoluteFill>
  );
}
