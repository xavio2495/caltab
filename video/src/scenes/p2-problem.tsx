import { AbsoluteFill, interpolate, random, Sequence, useCurrentFrame } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, OUT } from "../kit/theme";
import { Blob, Card, Logo, Pop, Tag } from "../kit/ui";
import { Words } from "../kit/Words";

const TERMS = ["wallets", "order books", "margin", "funding", "leverage", "liquidation", "basis", "tick size", "reduce-only", "slippage", "nonce", "oracle"];
const TONES = ["green", "yellow", "purple", "pink", "blue"] as const;

/** Fades a stage out over its last frames. */
const useFade = (length: number, tail = 14) => interpolate(useCurrentFrame(), [length - tail, length], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

function Jargon({ length }: { length: number }) {
  const fade = useFade(length);
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      {TERMS.map((t, i) => {
        const at = 30 + i * 12;
        const x = 150 + (i % 4) * 440 + (random(`x${i}`) - 0.5) * 40;
        const y = 330 + Math.floor(i / 4) * 190 + (random(`y${i}`) - 0.5) * 40;
        return (
          <Pop key={t} at={at} sound={i % 3 === 0 ? "pop" : null} style={{ position: "absolute", left: x, top: y, transform: undefined }}>
            <div style={{ transform: `rotate(${(random(`r${i}`) - 0.5) * 8}deg)` }}>
              <Tag tone={TONES[i % 5]} size={48}>{t}</Tag>
            </div>
          </Pop>
        );
      })}
      <Sfx name="rise" at={20} volume={0.3} />
    </AbsoluteFill>
  );
}

const PANES = [
  ["Order book", 120, 330, -3],
  ["Price chart", 700, 300, 2],
  ["Positions", 1280, 340, -2],
  ["Funding", 220, 640, 3],
  ["Wallet", 800, 620, -2],
  ["My sheet", 1360, 650, 2],
] as const;

function Screens({ length }: { length: number }) {
  const fade = useFade(length);
  const flights: Flight[] = [{ who: "Sheets", label: true, clicks: [110, 128], keys: [[0, -320, 600], [40, 820, 700], [100, 880, 700], [128, 1500, 720], [200, 1500, 800]], carry: { from: 108, to: 128, node: <Tag tone="yellow" size={36}>58.62</Tag> } }];
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      {PANES.map(([name, x, y, r], i) => (
        <Pop key={name} at={14 + i * 14} style={{ position: "absolute", left: x, top: y }}>
          <Card style={{ width: 440, padding: 0, overflow: "hidden", transform: `rotate(${r}deg)` }}>
            <div style={{ padding: "12px 22px", background: C.soft, fontSize: 28, fontWeight: 500 }}>{name}</div>
            <div style={{ display: "grid", gap: 10, padding: 22 }}>
              {[0, 1, 2].map((k) => <div key={k} style={{ height: 16, borderRadius: 8, background: C.line, width: `${90 - ((i * 13 + k * 23) % 50)}%` }} />)}
            </div>
          </Card>
        </Pop>
      ))}
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}

function Calendar({ length }: { length: number }) {
  const fade = useFade(length);
  const frame = useCurrentFrame();
  const stamp = interpolate(frame, [40, 52], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ opacity: fade, alignItems: "center", paddingTop: 300 }}>
      <Pop at={4}>
        <Card style={{ width: 960, padding: 0, overflow: "hidden" }}>
          <div style={{ display: "flex", gap: 14, alignItems: "center", padding: "18px 28px", background: C.soft, fontSize: 30, fontWeight: 500 }}><Logo file="google-calendar.svg" size={36} />Tuesday</div>
          <div style={{ padding: 28 }}><div style={{ background: C.tag.blue, borderRadius: 10, padding: "16px 22px", fontSize: 36, fontWeight: 500 }}>Sell 2 SOL at 58.6</div></div>
        </Card>
      </Pop>
      <Sfx name="deny" at={40} volume={0.5} />
      <div style={{ position: "absolute", top: 600, opacity: stamp, transform: `rotate(-4deg) scale(${1.4 - 0.4 * stamp})` }}>
        <span style={{ fontSize: 64, fontWeight: 700, color: C.red, border: `6px solid ${C.red}`, borderRadius: 16, padding: "6px 28px" }}>cannot trade</span>
      </div>
    </AbsoluteFill>
  );
}

function Handover() {
  const frame = useCurrentFrame();
  const cross = interpolate(frame, [96, 112], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const flights: Flight[] = [{ who: "Wallet", label: true, clicks: [84], keys: [[0, 2100, 300], [30, 700, 500], [60, 600, 480], [84, 620, 490], [120, 1250, 500], [190, 1250, 640]], carry: { from: 84, to: 120, node: <Key /> } }];
  return (
    <AbsoluteFill>
      <Pop at={6} style={{ position: "absolute", left: 220, top: 380 }}><Card style={{ width: 460, textAlign: "center", fontSize: 34 }}><div style={{ color: C.muted, marginBottom: 10 }}>Sheet id</div><div style={{ fontFamily: "ui-monospace, Menlo, monospace" }}>1Bx7…Qk</div></Card></Pop>
      <Pop at={20} style={{ position: "absolute", left: 1220, top: 380 }}><Card style={{ width: 480, display: "grid", placeItems: "center", gap: 16, fontSize: 34 }}><Blob tone="purple" size={120} blink={[70, 150]} />a bot</Card></Pop>
      <div style={{ position: "absolute", left: 720, top: 470, width: 460, height: 0, borderTop: `4px dashed ${C.line}` }} />
      <Pop at={50} style={{ position: "absolute", left: 700, top: 700, width: 520 }}>
        <div style={{ position: "relative", fontSize: 38, fontFamily: "ui-monospace, Menlo, monospace", textAlign: "center" }}>
          key = f(sheet id)
          <span style={{ position: "absolute", left: 0, top: "50%", height: 6, width: `${cross * 100}%`, background: C.red, borderRadius: 3 }} />
        </div>
      </Pop>
      <Sfx name="deny" at={100} volume={0.5} />
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}

const Key = () => (
  <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke={C.purple} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="7.5" cy="15.5" r="4.5" /><path d="M10.7 12.3 21 2m-4 4 3 3m-6 0 2 2" /></svg>
);

const Heading = ({ children }: { children: React.ReactNode }) => <AbsoluteFill style={{ alignItems: "center", paddingTop: 96 }}>{children}</AbsoluteFill>;

export default function Scene() {
  return (
    <AbsoluteFill>
      <Sphere />
      <Sequence from={0} durationInFrames={230}><Heading><Words text="A wall of jargon" at={6} out={214} size={92} /></Heading></Sequence>
      <Sequence from={236} durationInFrames={214}><Heading><Words text="Too many screens" at={4} out={200} size={92} /></Heading></Sequence>
      <Sequence from={456} durationInFrames={234}><Heading><Words text="Your key, handed over" at={90} size={92} /></Heading></Sequence>
      <Sequence from={0} durationInFrames={236}><Jargon length={236} /></Sequence>
      <Sequence from={236} durationInFrames={160}><Screens length={160} /></Sequence>
      <Sequence from={396} durationInFrames={90}><Calendar length={90} /></Sequence>
      <Sequence from={486} durationInFrames={204}><Handover /></Sequence>
      <Sfx name="whoosh" at={236} volume={0.35} />
    </AbsoluteFill>
  );
}
