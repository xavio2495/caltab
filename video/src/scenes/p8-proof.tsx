// Who it is for, then the measured proof: 300 timed sends on devnet, every one landed.
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Pointers } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, EASE, OUT } from "../kit/theme";
import { Blob, Pop, Tag, type Tone } from "../kit/ui";
import { Words } from "../kit/Words";

const WHO: [string, Tone][] = [["Treasurers", "green"], ["Finance teams", "yellow"], ["Small desks", "purple"], ["DAOs", "pink"]];
// the dots fill from FILL for DOTS_FOR frames, one send each
const FILL = 170;
const DOTS_FOR = 120;

export default function Scene() {
  const frame = useCurrentFrame();
  const landed = Math.round(interpolate(frame, [FILL, FILL + DOTS_FOR], [0, 300], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const rise = interpolate(frame, [150, 175], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const lift = interpolate(frame, [140, 170], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <Sphere />
      {/* who it is for: four tiles, then they rise to make room for the proof */}
      <AbsoluteFill style={{ alignItems: "center", top: 150 - lift * 70, gap: 40 }}>
        <Words text="Built for the people who hold the risk" at={8} size={60} />
        <div style={{ display: "flex", gap: 28, transform: `scale(${1 - lift * 0.2})` }}>
          {WHO.map(([name, tone], i) => (
            <Pop key={name} at={30 + i * 12}>
              <div style={{ display: "flex", alignItems: "center", gap: 16, background: "#fff", border: `1px solid ${C.line}`, borderRadius: 999, padding: "12px 28px 12px 12px", boxShadow: "0 18px 40px -12px rgb(20 30 70 / 0.22)", fontSize: 34, fontWeight: 500 }}>
                <Blob tone={tone} size={64} blink={[90 + i * 7]} />
                {name}
              </div>
            </Pop>
          ))}
        </div>
      </AbsoluteFill>

      {/* the proof: 300 dots, each a timed send that landed */}
      <AbsoluteFill style={{ top: 420, alignItems: "center", opacity: rise, transform: `translateY(${(1 - rise) * 40}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 64 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(25, 18px)", gap: 7 }}>
            {Array.from({ length: 300 }, (_, i) => (
              <span key={i} style={{ width: 18, height: 18, borderRadius: 5, background: i < landed ? C.green : C.soft, border: `1px solid ${i < landed ? C.green : C.line}`, transform: `scale(${i === landed - 1 ? 1.3 : 1})` }} />
            ))}
          </div>
          <div>
            <Tag tone="green" size={28}>Live on devnet</Tag>
            <div style={{ fontSize: 150, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1, marginTop: 20, fontVariantNumeric: "tabular-nums" }}>
              {landed}<span style={{ color: C.muted }}> / 300</span>
            </div>
            <div style={{ fontSize: 40, fontWeight: 500, marginTop: 8 }}>timed sends landed</div>
          </div>
        </div>
      </AbsoluteFill>

      <Sfx name="rise" at={FILL - 10} volume={0.4} />
      <Sfx name="chime" at={FILL + DOTS_FOR + 2} />
      <Pointers
        flights={[
          { who: "Calendar", keys: [[150, 2150, 700], [FILL, 860, 470], [FILL + DOTS_FOR, 880, 690], [340, 2150, 900]], label: true, clicks: [FILL + 4] },
          { who: "Wallet", keys: [[160, -300, 950], [FILL + 20, 360, 800], [FILL + DOTS_FOR + 10, 420, 760], [345, -300, 1000]], label: true },
        ]}
      />
    </AbsoluteFill>
  );
}
