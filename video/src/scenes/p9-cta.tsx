import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, OUT } from "../kit/theme";
import { Pop } from "../kit/ui";
import { Words } from "../kit/Words";

const SMALL = "Perpetual futures can lose your whole deposit, and rules differ by country: check yours. Not legal or financial advice.";
const CLICK = 205;

export default function Scene() {
  const frame = useCurrentFrame();
  const show = (at: number) => interpolate(frame, [at, at + 16], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const press = interpolate(frame - CLICK, [0, 3, 9], [0, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const land = (x: number, y: number, from: number, to: number, start: [number, number]): [number, number, number][] => [[0, ...start], [from, ...start], [to, x, y]];
  const flights: Flight[] = [
    { who: "Sheets", label: true, clicks: [CLICK], keys: land(820, 680, 104, 184, [-200, 300]) },
    { who: "Notion", label: true, keys: land(890, 736, 110, 188, [960, -160]) },
    { who: "Calendar", label: true, keys: land(960, 680, 106, 190, [2100, 300]) },
    { who: "Your AI", label: true, keys: land(1030, 736, 112, 192, [2100, 1200]) },
    { who: "Wallet", label: true, clicks: [CLICK], keys: land(1100, 680, 108, 196, [-200, 1200]) },
  ];
  return (
    <AbsoluteFill>
      <Sphere />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <Words text="caltab.xavio.dev" at={8} out={92} size={124} />
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 96, top: 64, fontSize: 56, fontWeight: 600, letterSpacing: "-0.04em", color: C.ink, opacity: show(112) }}>caltab</div>
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 230, opacity: show(104), transform: `translateY(${(1 - show(104)) * 24}px)` }}>
        <div style={{ fontSize: 92, lineHeight: 1.02, fontWeight: 500, letterSpacing: "-0.035em", textAlign: "center", maxWidth: 1200, color: C.ink }}>Solana perps from the tools you already use.</div>
      </AbsoluteFill>
      <Pop at={124} sound="pop" style={{ position: "absolute", left: 790, top: 560, width: 340, height: 92 }}>
        <div style={{ height: "100%", borderRadius: 18, background: C.ink, color: "#fff", display: "grid", placeItems: "center", fontSize: 38, fontWeight: 500, transform: `scale(${1 - press * 0.06})`, boxShadow: press ? "none" : "0 14px 30px -10px rgb(0 0 0 / 0.4)" }}>Get started</div>
      </Pop>
      <Sfx name="whoosh" at={100} volume={0.4} />
      <Sfx name="chime" at={CLICK + 2} volume={0.5} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 40, display: "flex", justifyContent: "center", opacity: show(120) }}>
        <p style={{ margin: 0, maxWidth: 1500, textAlign: "center", fontSize: 26, lineHeight: 1.35, color: C.muted }}>{SMALL}</p>
      </div>
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}
