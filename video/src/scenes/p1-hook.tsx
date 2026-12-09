import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx, Typing } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, EASE } from "../kit/theme";
import { Card, Logo, Pop } from "../kit/ui";
import { Words } from "../kit/Words";

const FORMULA = '=HEDGE("SOL")';
const EVENT = "Sell 2 SOL at 58.6";
const TYPE_AT = 100;

const row = { display: "flex", alignItems: "center", height: 64, borderBottom: `1px solid ${C.line}`, fontSize: 32 } as const;

function Sheet() {
  const frame = useCurrentFrame();
  const typed = Math.max(0, Math.min(FORMULA.length, Math.floor((frame - TYPE_AT) / 2)));
  const caret = typed < FORMULA.length && frame >= TYPE_AT - 6 && Math.floor(frame / 8) % 2 === 0;
  return (
    <Card style={{ width: 780, padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "18px 28px", background: C.soft, fontSize: 30, fontWeight: 500 }}>
        <Logo file="google-sheets.svg" size={36} />
        Risk sheet
      </div>
      <div style={row}><span style={{ width: 230, paddingLeft: 28, color: C.muted }}>Model</span><span>SOL spot</span></div>
      <div style={row}><span style={{ width: 230, paddingLeft: 28, color: C.muted }}>Exposure</span><span>14 SOL</span></div>
      <div style={{ ...row, borderBottom: 0 }}>
        <span style={{ width: 230, paddingLeft: 28, color: C.muted }}>Hedge</span>
        <span style={{ outline: typed || caret ? `3px solid ${C.green}` : "none", padding: "6px 14px", marginLeft: -14, borderRadius: 6, minWidth: 330, fontFamily: "ui-monospace, Menlo, monospace" }}>
          {FORMULA.slice(0, typed)}
          {caret && <span style={{ borderRight: `3px solid ${C.ink}` }} />}
        </span>
      </div>
    </Card>
  );
}

function Calendar() {
  return (
    <Card style={{ width: 780, padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "18px 28px", background: C.soft, fontSize: 30, fontWeight: 500 }}>
        <Logo file="google-calendar.svg" size={36} />
        Tuesday
      </div>
      {["09:00", "10:00", "11:00"].map((t, i) => (
        <div key={t} style={{ ...row, borderBottom: i === 2 ? 0 : row.borderBottom, position: "relative" }}>
          <span style={{ width: 150, paddingLeft: 28, color: C.muted }}>{t}</span>
          {i === 1 && (
            <Pop at={150} sound={null} style={{ position: "absolute", left: 150, right: 28, top: 8, bottom: 8 }}>
              <div style={{ height: "100%", background: C.tag.blue, borderRadius: 10, display: "flex", alignItems: "center", paddingLeft: 18, fontWeight: 500 }}>{EVENT}</div>
            </Pop>
          )}
        </div>
      ))}
    </Card>
  );
}

export default function Scene() {
  const frame = useCurrentFrame();
  const bob = (n: number) => Math.sin((frame + n * 17) / 14) * 6;
  const flights: Flight[] = [
    { who: "Sheets", label: true, clicks: [TYPE_AT - 8], keys: [[0, -320, 520], [36, 240, 640], [TYPE_AT - 22, 700, 690], [TYPE_AT - 8, 700, 690], [250, 1000, 880]] },
    { who: "Calendar", label: true, clicks: [146], keys: [[6, 2100, 500], [60, 1700, 880], [118, 1500, 640], [146, 1200, 560], [250, 1300, 880]] },
    { who: "Notion", label: true, keys: [[10, 960, -160], [70, 1000, 960], [250, 1060, 940 + bob(1)]] },
    { who: "Your AI", label: true, keys: [[14, 2100, 1200], [80, 1840, 960], [250, 1760, 950 + bob(2)]] },
    { who: "Wallet", label: true, keys: [[18, -320, 1200], [84, 100, 960], [250, 150, 950 + bob(3)]] },
  ];
  const lift = interpolate(frame, [0, 24], [0, 1], { easing: EASE, extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <Sphere />
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 96 }}>
        <Words text="What if your tools could trade?" at={14} size={92} />
      </AbsoluteFill>
      <Sfx name="whoosh" at={10} volume={0.4} />
      <Typing at={TYPE_AT} letters={FORMULA.length} />
      <Sfx name="chime" at={158} volume={0.5} />
      <div style={{ position: "absolute", left: 150, top: 330, opacity: lift }}>
        <Pop at={40}><Sheet /></Pop>
      </div>
      <div style={{ position: "absolute", left: 990, top: 330 }}>
        <Pop at={118}><Calendar /></Pop>
      </div>
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}
