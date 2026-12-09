import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx, Typing } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, EASE } from "../kit/theme";
import { Card, Logo, Pop } from "../kit/ui";
import { Words } from "../kit/Words";

const FORMULA = '=HEDGE("SOL")';
const EVENT = "Sell 2 SOL at 58.6";
const LINE = "Sell 2 SOL at 59.5 tonight";
const TYPE = 96; // the cell's typing starts
const RESOLVE = 140; // =HEDGE turns into its order
const DRAG = [150, 196]; // the event moves from 09:00 to 10:00
const NOTE = 212; // the Notion sentence starts to type
const SETTLE = [290, 330];
const mono = { fontFamily: "ui-monospace, Menlo, monospace" } as const;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const Head = ({ icon, title }: { icon: string; title: string }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "20px 32px", background: C.soft, fontSize: 36, fontWeight: 500 }}><Logo file={icon} size={44} />{title}</div>
);

function Sheet() {
  const frame = useCurrentFrame();
  const typed = Math.max(0, Math.min(FORMULA.length, Math.floor((frame - TYPE) / 2)));
  const done = frame >= RESOLVE;
  const caret = !done && typed < FORMULA.length && frame >= TYPE - 8 && Math.floor(frame / 8) % 2 === 0;
  const pop = interpolate(frame - RESOLVE, [0, 8, 16], [1, 1.12, 1], clamp);
  return (
    <Card style={{ width: 540, minHeight: 600, padding: 0, overflow: "hidden" }}>
      <Head icon="google-sheets.svg" title="Risk sheet" />
      <div style={{ padding: "32px 32px", display: "grid", gap: 36, fontSize: 44 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: C.muted }}>Exposure</span><span>14 SOL</span></div>
        <div style={{ display: "grid", gap: 12 }}>
          <span style={{ color: C.muted, fontSize: 32 }}>Hedge</span>
          <span style={{ outline: typed || caret ? `4px solid ${C.green}` : "none", padding: "10px 18px", borderRadius: 8, fontSize: done ? 56 : 44, fontWeight: done ? 600 : 400, transform: `scale(${pop})`, transformOrigin: "0 50%", ...mono }}>
            {done ? "sell 40 SOL" : FORMULA.slice(0, typed)}
            {caret && <span style={{ borderRight: `4px solid ${C.ink}` }} />}
          </span>
        </div>
      </div>
    </Card>
  );
}

function Calendar() {
  const frame = useCurrentFrame();
  const slot = interpolate(frame, DRAG, [0, 1], { easing: EASE, ...clamp });
  return (
    <Card style={{ width: 540, minHeight: 600, padding: 0, overflow: "hidden" }}>
      <Head icon="google-calendar.svg" title="Tuesday" />
      <div style={{ position: "relative" }}>
        {["09:00", "10:00", "11:00"].map((t, i) => (
          <div key={t} style={{ height: 140, borderBottom: i < 2 ? `1px solid ${C.line}` : 0, display: "flex", alignItems: "center", paddingLeft: 32, fontSize: 34, color: C.muted }}>{t}</div>
        ))}
        <Pop at={50} sound={null} style={{ position: "absolute", left: 150, right: 20, top: 28 + slot * 140, height: 84 }}>
          <div style={{ height: "100%", background: C.tag.blue, borderRadius: 14, display: "flex", alignItems: "center", paddingLeft: 18, fontSize: 36, fontWeight: 500, whiteSpace: "nowrap" }}>{EVENT}</div>
        </Pop>
      </div>
    </Card>
  );
}

function Notion() {
  const frame = useCurrentFrame();
  const n = Math.max(0, Math.min(LINE.length, Math.floor((frame - NOTE) / 2)));
  const caret = n < LINE.length && frame >= NOTE - 8 && Math.floor(frame / 8) % 2 === 0;
  return (
    <Card style={{ width: 540, minHeight: 600, padding: 0, overflow: "hidden" }}>
      <Head icon="notion.svg" title="Orders" />
      <div style={{ padding: "36px", fontSize: 58, lineHeight: 1.25, fontWeight: 500 }}>
        {LINE.slice(0, n)}
        {caret && <span style={{ borderRight: `4px solid ${C.ink}` }} />}
      </div>
    </Card>
  );
}

export default function Scene() {
  const frame = useCurrentFrame();
  const bend = interpolate(frame, SETTLE, [0, 1], { easing: EASE, ...clamp });
  const away = (x: number, y: number): [number, number, number] => [SETTLE[0] + 10, x, y];
  const eventY = (f: number) => 434 + interpolate(f, DRAG, [0, 1], { easing: EASE, ...clamp }) * 140;
  const flights: Flight[] = [
    { who: "Sheets", label: true, clicks: [TYPE - 10, RESOLVE], keys: [[10, -320, 560], [TYPE - 30, 300, 565], [TYPE - 10, 300, 565], [RESOLVE + 20, 360, 700], away(-320, 600), [SETTLE[1] + 40, -320, 600]] },
    { who: "Calendar", label: true, clicks: [DRAG[0] - 6, DRAG[1] + 4], keys: [[40, 2150, 480], [DRAG[0] - 10, 940, eventY(DRAG[0])], [DRAG[0] - 6, 940, eventY(DRAG[0])], [DRAG[1], 940, eventY(DRAG[1])], [DRAG[1] + 30, 1100, 800], away(1100, 800), [SETTLE[1] + 40, 1100, 1300]] },
    { who: "Notion", label: true, clicks: [NOTE - 10], keys: [[150, 2150, 900], [NOTE - 24, 1600, 520], [NOTE - 10, 1600, 520], [NOTE + 56, 1760, 800], away(2150, 700), [SETTLE[1] + 40, 2150, 700]] },
  ];
  const card = (left: number, angle: number, children: React.ReactNode, at: number) => (
    <div style={{ position: "absolute", left, top: 280, transform: `rotateY(${angle * bend}deg) translateZ(${-30 * bend * Math.abs(angle) / 14}px)` }}>
      <Pop at={at}>{children}</Pop>
    </div>
  );
  return (
    <AbsoluteFill>
      <Sphere />
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 100 }}>
        <Words text="What if your tools could trade?" at={14} size={100} />
      </AbsoluteFill>
      <Sfx name="whoosh" at={10} volume={0.4} />
      <Typing at={TYPE} letters={FORMULA.length} />
      <Typing at={NOTE} letters={LINE.length} />
      <Sfx name="pop" at={RESOLVE} volume={0.6} />
      <Sfx name="chime" at={DRAG[1] + 2} volume={0.5} />
      <AbsoluteFill style={{ perspective: 2400 }}>
        {card(110, 14, <Sheet />, 40)}
        {card(690, 0, <Calendar />, 48)}
        {card(1270, -14, <Notion />, 56)}
      </AbsoluteFill>
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}
