import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, OUT } from "../kit/theme";
import { Logo, Pop } from "../kit/ui";
import { Words } from "../kit/Words";

const TOOLS = [
  ["Sheets", "google-sheets.svg"],
  ["Excel", ""],
  ["Calendar", "google-calendar.svg"],
  ["Notion", "notion.svg"],
  ["Wallet", "phantom.png"],
] as const;
const X0 = 260;
const GAP = 350;
const Y = 640;
const R = 130;

const Tile = ({ file }: { file: string }) => (
  <div style={{ width: R, height: R, borderRadius: 999, background: "#fff", display: "grid", placeItems: "center", boxShadow: "0 10px 25px -8px rgb(20 30 70 / 0.3)", border: `1px solid ${C.line}` }}>
    {file ? <Logo file={file} size={80} /> : <div style={{ width: 80, height: 80, borderRadius: 14, background: "#1f7244", color: "#fff", display: "grid", placeItems: "center", fontSize: 56, fontWeight: 700 }}>X</div>}
  </div>
);

export default function Scene() {
  const frame = useCurrentFrame();
  const draw = (i: number) => interpolate(frame, [120 + i * 28, 150 + i * 28], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ring = interpolate(frame, [292, 330], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const flights: Flight[] = [{ who: "Wallet", label: true, clicks: [300], keys: [[0, 2150, 1200], [200, 2150, 1200], [292, X0 + GAP * 4 + 40, Y + 40], [360, X0 + GAP * 4 + 60, Y + 90]] }];
  return (
    <AbsoluteFill>
      <Sphere />
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 200 }}>
        <Words text="caltab" at={14} size={180} weight={700} />
      </AbsoluteFill>
      <Sfx name="chime" at={22} volume={0.5} />
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 430 }}>
        <Words text="Perps from tools you use" at={70} size={88} weight={500} />
      </AbsoluteFill>
      <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }}>
        {TOOLS.slice(0, -1).map((_, i) => (
          <line key={i} x1={X0 + GAP * i + R / 2} y1={Y + R / 2} x2={X0 + GAP * i + R / 2 + GAP * draw(i + 1)} y2={Y + R / 2} stroke={C.wire[i % 4]} strokeWidth={5} strokeLinecap="round" strokeDasharray="2 14" />
        ))}
      </svg>
      {TOOLS.map(([name, file], i) => (
        <Pop key={name} at={120 + i * 28} style={{ position: "absolute", left: X0 + GAP * i, top: Y, width: R, display: "grid", justifyItems: "center", gap: 14 }}>
          <div style={{ position: "relative" }}>
            {name === "Wallet" && <span style={{ position: "absolute", inset: -14, borderRadius: 999, border: `5px solid ${C.purple}`, opacity: ring, transform: `scale(${0.8 + ring * 0.2})` }} />}
            <Tile file={file} />
          </div>
          <span style={{ fontSize: 34, fontWeight: 500, color: C.ink }}>{name}</span>
        </Pop>
      ))}
      <div style={{ position: "absolute", right: 90, top: Y + 220 }}>
        <Words text="Your wallet signs." at={270} size={80} weight={600} colour={C.purple} />
      </div>
      <Sfx name="chime" at={302} volume={0.5} />
      <Sfx name="whoosh" at={118} volume={0.3} />
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}
