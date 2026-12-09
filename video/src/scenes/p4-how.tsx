import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from "remotion";
import { Pointers, type Flight, type Who } from "../kit/Pointers";
import { Sfx, Typing } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, OUT } from "../kit/theme";
import { Card, Logo, Pop, Tag } from "../kit/ui";
import { Words } from "../kit/Words";

const ORDER = "Sell 2 SOL at 58.6";
const mono = { fontFamily: "ui-monospace, Menlo, monospace" } as const;
const fadeOut = (length: number, tail = 14) => interpolate(useCurrentFrame(), [length - tail, length], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
const Heading = ({ children }: { children: React.ReactNode }) => <AbsoluteFill style={{ alignItems: "center", paddingTop: 90 }}>{children}</AbsoluteFill>;
const Bar = ({ icon, title }: { icon?: string; title: string }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "20px 36px", background: C.soft, fontSize: 38, fontWeight: 500 }}>{icon && <Logo file={icon} size={44} />}{title}</div>
);

// beat 1: the same order written in five places
const SURFACES: { who: Who; tab: string; icon?: string }[] = [
  { who: "Sheets", tab: "A cell", icon: "google-sheets.svg" },
  { who: "Sheets", tab: "A dated row", icon: "google-sheets.svg" },
  { who: "Calendar", tab: "An event title", icon: "google-calendar.svg" },
  { who: "Notion", tab: "A Notion line", icon: "notion.svg" },
  { who: "Your AI", tab: "Your AI", icon: "claude.svg" },
];
const SLOT = 104;

function Typed({ text, at, mono: m }: { text: string; at: number; mono?: boolean }) {
  const frame = useCurrentFrame();
  const n = Math.max(0, Math.min(text.length, Math.floor((frame - at) / 2)));
  return <span style={m ? mono : undefined}>{text.slice(0, n)}{n < text.length && frame >= at && Math.floor(frame / 8) % 2 === 0 && <span style={{ borderRight: `3px solid ${C.ink}` }} />}</span>;
}

function Surface({ i }: { i: number }) {
  const fade = fadeOut(SLOT, 12);
  const row = { display: "flex", alignItems: "center", minHeight: 130, padding: "0 40px", borderBottom: `1px solid ${C.line}`, fontSize: 56 } as const;
  const body = [
    <div key={0} style={{ ...row, borderBottom: 0 }}><span style={{ width: 260, color: C.muted, fontSize: 44 }}>Hedge</span><span style={{ outline: `4px solid ${C.green}`, padding: "8px 22px", borderRadius: 8, fontSize: 64, ...mono }}><Typed text={'=HEDGE("SOL")'} at={28} mono /></span></div>,
    <div key={1} style={{ ...row, borderBottom: 0, gap: 36 }}>{["Dec 9", "SOL", "sell", "2", "58.6"].map((c, k) => <Pop key={c} at={26 + k * 6} sound={null}><span style={{ background: C.tag.green, borderRadius: 10, padding: "8px 22px" }}>{c}</span></Pop>)}</div>,
    <div key={2} style={{ ...row, borderBottom: 0 }}><span style={{ background: C.tag.blue, borderRadius: 14, padding: "14px 28px", fontWeight: 500 }}><Typed text={ORDER} at={28} /></span></div>,
    <div key={3} style={{ ...row, borderBottom: 0 }}><span style={{ color: C.muted, marginRight: 16 }}>•</span><Typed text={`${ORDER} tomorrow 10:00`} at={28} /></div>,
    <div key={4} style={{ display: "grid", gap: 20, padding: 40, fontSize: 48 }}>
      <div style={{ justifySelf: "end", background: C.soft, borderRadius: 24, padding: "16px 30px" }}><Typed text="sell 2 SOL if it hits 58.6" at={20} /></div>
      <Pop at={74} sound="pop" style={{ justifySelf: "start" }}><div style={{ background: "#fbe9e1", borderRadius: 24, padding: "16px 30px" }}>Drafted. You sign it.</div></Pop>
    </div>,
  ][i];
  const s = SURFACES[i];
  const flights: Flight[] = [{ who: s.who, label: true, clicks: [22], keys: [[0, i % 2 ? 2150 : -320, 760], [20, 620 + i * 60, 640], [70, 900, 700 + i * 10], [SLOT, 1560, 800]] }];
  return (
    <AbsoluteFill style={{ opacity: fade, alignItems: "center", paddingTop: 360 }}>
      <Pop at={2} sound={null}>
        <Card style={{ width: 1500, minHeight: 440, padding: 0, overflow: "hidden" }}>
          <Bar icon={s.icon} title={s.tab} />
          {body}
        </Card>
      </Pop>
      <Typing at={28} letters={i === 0 ? 13 : i === 2 ? ORDER.length : i === 3 ? 30 : i === 4 ? 26 : 0} />
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}

function Tabs({ active }: { active: number }) {
  return (
    <div style={{ position: "absolute", top: 235, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 20 }}>
      {SURFACES.map((s, i) => (
        <span key={s.tab} style={{ fontSize: 32, fontWeight: 500, padding: "10px 28px", borderRadius: 999, background: i === active ? C.ink : "#fff", color: i === active ? "#fff" : C.muted, border: `1px solid ${C.line}` }}>{s.tab}</span>
      ))}
    </div>
  );
}

function Beat1() {
  const frame = useCurrentFrame();
  const active = Math.min(4, Math.floor(frame / SLOT));
  return (
    <>
      <Tabs active={active} />
      {SURFACES.map((_, i) => <Sequence key={i} from={i * SLOT} durationInFrames={SLOT}><Surface i={i} /></Sequence>)}
    </>
  );
}

// beat 2: it is read back as one exact order
const FIELDS: [string, string, keyof typeof C.tag][] = [["Side", "Sell", "pink"], ["Size", "2 SOL", "yellow"], ["Price", "58.6", "green"], ["Window", "Tue 10:00–10:30 UTC", "blue"]];

function Beat2({ length }: { length: number }) {
  const fade = fadeOut(length);
  const flights: Flight[] = [{ who: "Calendar", label: true, clicks: [60, 96, 132, 168], keys: [[0, 2150, 500], [40, 700, 760], [60, 330, 735], [96, 600, 735], [132, 880, 735], [168, 1300, 735], [length, 1500, 900]] }];
  return (
    <AbsoluteFill style={{ opacity: fade, alignItems: "center", paddingTop: 300 }}>
      <Pop at={4}>
        <Card style={{ width: 1600, padding: 0, overflow: "hidden" }}>
          <Bar title="Read back as one order" />
          <div style={{ padding: "36px 44px", fontSize: 76, fontWeight: 600, borderBottom: `1px solid ${C.line}` }}>{ORDER}</div>
          <div style={{ display: "grid", gridTemplateColumns: "0.75fr 0.95fr 0.85fr 2.3fr", gap: 24, padding: 44 }}>
            {FIELDS.map(([k, v, tone], i) => (
              <Pop key={k} at={50 + i * 36} style={{ display: "grid", gap: 12 }}>
                <span style={{ fontSize: 34, color: C.muted }}>{k}</span>
                <Tag tone={tone} size={52}>{v}</Tag>
              </Pop>
            ))}
          </div>
        </Card>
      </Pop>
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}

// beat 3: one signature, then FILLED
function Beat3() {
  const frame = useCurrentFrame();
  const done = frame >= 170;
  const filled = interpolate(frame, [170, 184], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const row = { display: "flex", alignItems: "center", gap: 28, padding: "0 36px", minHeight: 120, fontSize: 48 } as const;
  const flights: Flight[] = [{ who: "Wallet", label: true, clicks: [110], keys: [[0, -320, 800], [40, 400, 760], [96, 520, 640], [110, 520, 640], [190, 1700, 960]] }];
  return (
    <AbsoluteFill>
      <Pop at={4} style={{ position: "absolute", left: 110, top: 280 }}>
        <Card style={{ width: 800, padding: 0, overflow: "hidden" }}>
          <Bar icon="phantom.png" title="Sign this order" />
          <div style={{ padding: 40, display: "grid", gap: 26, fontSize: 52 }}>
            <div style={{ fontWeight: 600 }}>{ORDER}</div>
            <div style={{ color: C.muted, fontSize: 36 }}>Tue 10:00–10:30 UTC</div>
            <div style={{ background: C.purple, color: "#fff", borderRadius: 20, padding: "24px 0", textAlign: "center", fontWeight: 600, fontSize: 56, transform: `scale(${frame >= 110 && frame < 118 ? 0.96 : 1})` }}>Approve</div>
          </div>
        </Card>
      </Pop>
      <Sfx name="chime" at={170} volume={0.55} />
      <Pop at={40} sound={null} style={{ position: "absolute", left: 960, top: 280 }}>
        <Card style={{ width: 850, padding: 0, overflow: "hidden" }}>
          <Bar icon="google-sheets.svg" title="Your sheet" />
          <div style={row}><span style={{ color: C.muted }}>Dec 9</span><span>SOL sell 2</span><span style={{ marginLeft: "auto", background: done ? C.tag.green : C.line, borderRadius: 10, padding: "6px 22px", fontWeight: 600, fontSize: 44, color: done ? C.green : C.muted }}>{done ? "FILLED" : "pending"}</span></div>
        </Card>
      </Pop>
      <Pop at={60} sound={null} style={{ position: "absolute", left: 960, top: 540 }}>
        <Card style={{ width: 850, padding: 0, overflow: "hidden" }}>
          <Bar icon="google-calendar.svg" title="Tuesday" />
          <div style={row}><span style={{ background: done ? C.tag.green : C.tag.blue, borderRadius: 14, padding: "12px 24px", fontWeight: 500, fontSize: 44 }}>{ORDER}{done ? " · FILLED" : ""}</span></div>
        </Card>
      </Pop>
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 800, opacity: filled }}>
        <span style={{ fontSize: 150, fontWeight: 700, color: C.green, letterSpacing: "-0.03em", transform: `scale(${1.15 - 0.15 * filled})` }}>FILLED</span>
      </AbsoluteFill>
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}

export default function Scene() {
  return (
    <AbsoluteFill>
      <Sphere />
      <Sequence from={0} durationInFrames={5 * SLOT + 30}><Heading><Words text="1 · Write it where you work" at={4} out={5 * SLOT + 10} size={96} /></Heading></Sequence>
      <Sequence from={0} durationInFrames={5 * SLOT}><Beat1 /></Sequence>
      <Sequence from={560} durationInFrames={400}><Heading><Words text="2 · Read back exactly" at={4} out={386} size={96} /></Heading></Sequence>
      <Sequence from={560} durationInFrames={400}><Beat2 length={400} /></Sequence>
      <Sequence from={966} durationInFrames={384}><Heading><Words text="3 · One signature. FILLED." at={4} size={96} /></Heading></Sequence>
      <Sequence from={966} durationInFrames={384}><Beat3 /></Sequence>
      <Sfx name="whoosh" at={560} volume={0.35} />
      <Sfx name="whoosh" at={966} volume={0.35} />
    </AbsoluteFill>
  );
}
