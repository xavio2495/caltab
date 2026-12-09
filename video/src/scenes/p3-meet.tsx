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
const X0 = 270;
const GAP = 345;
const Y = 790;

const Tile = ({ file }: { file: string }) => (
  <div style={{ width: 132, height: 132, borderRadius: 999, background: "#fff", display: "grid", placeItems: "center", boxShadow: "0 10px 25px -8px rgb(20 30 70 / 0.3)", border: `1px solid ${C.line}` }}>
    {file ? <Logo file={file} size={76} /> : <div style={{ width: 76, height: 76, borderRadius: 14, background: "#1f7244", color: "#fff", display: "grid", placeItems: "center", fontSize: 52, fontWeight: 700 }}>X</div>}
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
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 190 }}>
        <Words text="caltab" at={14} size={230} weight={700} />
      </AbsoluteFill>
      <Sfx name="chime" at={22} volume={0.5} />
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 480 }}>
        <Words text="Perps from tools you use" at={70} size={84} weight={500} />
      </AbsoluteFill>
      <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }}>
        {TOOLS.slice(0, -1).map((_, i) => (
          <line key={i} x1={X0 + GAP * i + 66} y1={Y + 66} x2={X0 + GAP * i + 66 + (GAP - 132) * draw(i + 1) + 132 * draw(i + 1)} y2={Y + 66} stroke={C.wire[i % 4]} strokeWidth={5} strokeLinecap="round" strokeDasharray="2 14" />
        ))}
      </svg>
      {TOOLS.map(([name, file], i) => (
        <Pop key={name} at={120 + i * 28} style={{ position: "absolute", left: X0 + GAP * i, top: Y, width: 132, display: "grid", justifyItems: "center", gap: 12 }}>
          <div style={{ position: "relative" }}>
            {name === "Wallet" && <span style={{ position: "absolute", inset: -14, borderRadius: 999, border: `5px solid ${C.purple}`, opacity: ring, transform: `scale(${0.8 + ring * 0.2})` }} />}
            <Tile file={file} />
          </div>
          <span style={{ fontSize: 30, fontWeight: 500, color: C.ink }}>{name}</span>
        </Pop>
      ))}
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 650 }}>
        <Words text="Your wallet signs." at={270} size={72} weight={600} colour={C.purple} />
      </AbsoluteFill>
      <Sfx name="chime" at={302} volume={0.5} />
      <Sfx name="whoosh" at={118} volume={0.3} />
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}
