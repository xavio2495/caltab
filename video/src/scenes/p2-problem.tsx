import { AbsoluteFill, interpolate, random, Sequence, useCurrentFrame } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, OUT } from "../kit/theme";
import { Blob, Card, Logo, Pop, Tag } from "../kit/ui";
import { Words } from "../kit/Words";

const TERMS = ["wallets", "order books", "margin", "funding", "leverage", "liquidation", "basis", "tick size", "reduce-only", "slippage", "nonce", "oracle"];
const TONES = ["green", "yellow", "purple", "pink", "blue"] as const;
const mono = { fontFamily: "ui-monospace, Menlo, monospace" } as const;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Fades a stage out over its last frames. */
const useFade = (length: number, tail = 14) => interpolate(useCurrentFrame(), [length - tail, length], [1, 0], clamp);
const Heading = ({ children }: { children: React.ReactNode }) => <AbsoluteFill style={{ alignItems: "center", paddingTop: 100 }}>{children}</AbsoluteFill>;

function Jargon({ length }: { length: number }) {
  const fade = useFade(length);
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      {TERMS.map((t, i) => {
        const x = 110 + (i % 3) * 600 + (random(`x${i}`) - 0.5) * 60;
        const y = 290 + Math.floor(i / 3) * 170 + (random(`y${i}`) - 0.5) * 30;
        return (
          <Pop key={t} at={40 + i * 12} sound={i % 3 === 0 ? "pop" : null} style={{ position: "absolute", left: x, top: y }}>
            <div style={{ transform: `rotate(${(random(`r${i}`) - 0.5) * 8}deg)` }}>
              <Tag tone={TONES[i % 5]} size={72}>{t}</Tag>
            </div>
          </Pop>
        );
      })}
      <Sfx name="rise" at={30} volume={0.3} />
    </AbsoluteFill>
  );
}

const PANES = [
  ["Order book", -140, 240, -2, "58.60"],
  ["Price chart", 600, 230, 2, "58.62"],
  ["Positions", 1260, 260, -2, "+2.4"],
  ["Funding", 20, 580, 2, "0.01%"],
  ["Wallet", 700, 600, -2, "14.0"],
  ["My sheet", 1240, 570, 2, ""],
] as const;

function Screens({ length }: { length: number }) {
  const frame = useCurrentFrame();
  const fade = useFade(length);
  const copied = frame >= 128;
  const flights: Flight[] = [{ who: "Sheets", label: true, clicks: [62, 128], keys: [[0, -320, 700], [48, 860, 420], [62, 860, 420], [128, 1560, 720], [length, 1560, 820]], carry: { from: 62, to: 128, node: <Tag tone="yellow" size={48}>58.62</Tag> } }];
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      {PANES.map(([name, x, y, r, value], i) => (
        <Pop key={name} at={30 + i * 10} style={{ position: "absolute", left: x, top: y }}>
          <Card style={{ width: 700, padding: 0, overflow: "hidden", transform: `rotate(${r}deg)` }}>
            <div style={{ padding: "16px 28px", background: C.soft, fontSize: 34, fontWeight: 500 }}>{name}</div>
            <div style={{ display: "grid", gap: 14, padding: 28 }}>
              {name === "My sheet" ? (
                <div style={{ outline: `4px solid ${C.green}`, borderRadius: 8, padding: "8px 18px", fontSize: 56, minHeight: 80, ...mono }}>{copied ? "58.62" : ""}</div>
              ) : (
                <div style={{ fontSize: 64, fontWeight: 600, ...mono }}>{value}</div>
              )}
              {[0, 1].map((k) => <div key={k} style={{ height: 18, borderRadius: 9, background: C.line, width: `${90 - ((i * 13 + k * 23) % 50)}%` }} />)}
            </div>
          </Card>
        </Pop>
      ))}
      <Sfx name="pop" at={128} volume={0.5} />
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}

function Calendar({ length }: { length: number }) {
  const fade = useFade(length);
  const frame = useCurrentFrame();
  const stamp = interpolate(frame, [36, 48], [0, 1], { easing: OUT, ...clamp });
  return (
    <AbsoluteFill style={{ opacity: fade, alignItems: "center", paddingTop: 290 }}>
      <Pop at={4}>
        <Card style={{ width: 1300, padding: 0, overflow: "hidden" }}>
          <div style={{ display: "flex", gap: 16, alignItems: "center", padding: "22px 36px", background: C.soft, fontSize: 40, fontWeight: 500 }}><Logo file="google-calendar.svg" size={48} />Tuesday</div>
          <div style={{ padding: 44 }}><div style={{ background: C.tag.blue, borderRadius: 16, padding: "28px 36px", fontSize: 72, fontWeight: 500 }}>Sell 2 SOL at 58.6</div></div>
        </Card>
      </Pop>
      <Sfx name="deny" at={36} volume={0.5} />
      <div style={{ position: "absolute", top: 640, opacity: stamp, transform: `rotate(-4deg) scale(${1.4 - 0.4 * stamp})` }}>
        <span style={{ fontSize: 120, fontWeight: 700, color: C.red, border: `10px solid ${C.red}`, borderRadius: 24, padding: "8px 44px", background: "rgb(255 255 255 / 0.85)" }}>cannot trade</span>
      </div>
    </AbsoluteFill>
  );
}

const Key = ({ size = 72 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={C.purple} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="7.5" cy="15.5" r="4.5" /><path d="M10.7 12.3 21 2m-4 4 3 3m-6 0 2 2" /></svg>
);

function Handover() {
  const frame = useCurrentFrame();
  const cross = interpolate(frame, [130, 150], [0, 1], { easing: OUT, ...clamp });
  const flights: Flight[] = [{ who: "Wallet", label: true, clicks: [110], keys: [[0, 2150, 300], [60, 900, 560], [100, 900, 560], [110, 900, 560], [150, 1280, 560], [length(), 1280, 700]], carry: { from: 110, to: 150, node: <Key size={100} /> } }];
  return (
    <AbsoluteFill>
      <Pop at={36} style={{ position: "absolute", left: 120, top: 360 }}><Card style={{ width: 620, textAlign: "center", fontSize: 48 }}><div style={{ color: C.muted, marginBottom: 14, fontSize: 38 }}>Sheet id</div><div style={mono}>1Bx7…Qk</div></Card></Pop>
      <Pop at={50} style={{ position: "absolute", left: 1180, top: 330 }}><Card style={{ width: 620, display: "grid", placeItems: "center", gap: 20, fontSize: 52, padding: 40 }}><Blob tone="purple" size={170} blink={[100, 180]} />a bot</Card></Pop>
      <Pop at={56} sound={null} style={{ position: "absolute", left: 820, top: 520 }}>{frame < 110 && <Key size={130} />}</Pop>
      <div style={{ position: "absolute", left: 760, top: 560, width: 400, borderTop: `5px dashed ${C.line}` }} />
      <Pop at={76} style={{ position: "absolute", left: 360, top: 790, width: 1200 }}>
        <div style={{ position: "relative", fontSize: 76, textAlign: "center", ...mono }}>
          key = f(sheet id)
          <span style={{ position: "absolute", left: 0, top: "52%", height: 8, width: `${cross * 100}%`, background: C.red, borderRadius: 4 }} />
        </div>
      </Pop>
      <Sfx name="deny" at={130} volume={0.5} />
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}
const length = () => 204;

export default function Scene() {
  return (
    <AbsoluteFill>
      <Sphere />
      <Sequence from={0} durationInFrames={236}><Heading><Words text="A wall of jargon" at={4} out={218} size={104} /></Heading></Sequence>
      <Sequence from={236} durationInFrames={214}><Heading><Words text="Too many screens" at={4} out={200} size={104} /></Heading></Sequence>
      <Sequence from={486} durationInFrames={204}><Heading><Words text="Your key, handed over" at={4} size={104} /></Heading></Sequence>
      <Sequence from={0} durationInFrames={236}><Jargon length={236} /></Sequence>
      <Sequence from={236} durationInFrames={160}><Screens length={160} /></Sequence>
      <Sequence from={396} durationInFrames={90}><Calendar length={90} /></Sequence>
      <Sequence from={486} durationInFrames={204}><Handover /></Sequence>
      <Sfx name="whoosh" at={236} volume={0.35} />
    </AbsoluteFill>
  );
}
