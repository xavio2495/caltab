// Why Solana: sign today for next week, one atomic transaction, Solana Pay to your phone.
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Col, Head } from "../kit/cols";
import { clamp } from "../kit/diagram";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, EASE, OUT, pane } from "../kit/theme";
import { Logo, Pop } from "../kit/ui";

// today and next week, joined by one signature
function Ahead() {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [70, 110], [0, 1], { ...clamp, easing: EASE });
  const Day = ({ label, n, d, hot }: { label: string; n: string; d: string; hot?: boolean }) => (
    <div style={{ ...pane, width: 200, padding: "18px 0", textAlign: "center", borderColor: hot ? C.green : C.line, borderWidth: 3 }}>
      <div style={{ fontSize: 32, color: C.muted }}>{label}</div>
      <div style={{ fontSize: 56, fontWeight: 600, color: C.ink, lineHeight: 1.1, marginTop: 6 }}>{n}</div>
      <div style={{ fontSize: 44, fontWeight: 500, color: C.ink }}>{d}</div>
    </div>
  );
  return (
    <div style={{ position: "relative", width: 470, height: 260, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <Day label="today" n="Mon" d="14 Dec" />
      <svg viewBox="0 0 100 20" style={{ position: "absolute", left: 205, width: 60, top: 118, overflow: "visible" }}>
        <line x1="2" y1="10" x2={2 + 96 * p} y2="10" stroke={C.purple} strokeWidth={4} strokeLinecap="round" strokeDasharray="1 9" />
      </svg>
      <Day label="next week" n="Mon" d="21 Dec" hot />
      <Sfx name="whoosh" at={72} volume={0.3} />
      <Pop at={115} sound="click" style={{ position: "absolute", left: 120, top: -62 }}>
        <span style={{ background: C.purple, color: "#fff", borderRadius: 999, padding: "8px 26px", fontSize: 38, fontWeight: 600 }}>one signature</span>
      </Pop>
    </div>
  );
}

// the time check, the order and the memo, as one
function Atomic() {
  const rows = ["time check", "order", "memo"];
  return (
    <div style={{ ...pane, borderColor: C.green, borderWidth: 4, borderRadius: 30, padding: 20, display: "grid", gap: 12, width: 460 }}>
      {rows.map((r, i) => (
        <Pop key={r} at={200 + i * 14} sound="pop" style={{}}>
          <div style={{ background: C.soft, borderRadius: 16, padding: "14px 30px", fontSize: 50, fontWeight: 500, color: C.ink }}>{r}</div>
        </Pop>
      ))}
    </div>
  );
}

// a phone with a code, carried from the calendar
function Pay() {
  const frame = useCurrentFrame();
  const cells = Array.from({ length: 49 }, (_, i) => ((i * 7 + (i % 5) * 3) % 11) < 5);
  const k = interpolate(frame, [330, 360], [0, 1], { ...clamp, easing: OUT });
  return (
    <div style={{ position: "relative", width: 230, height: 320, borderRadius: 38, border: `6px solid ${C.ink}`, background: "#fff", display: "grid", placeItems: "center", transform: `translateY(${(1 - k) * 40}px)`, opacity: k }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 22px)", gap: 4 }}>
        {cells.map((on, i) => <span key={i} style={{ width: 22, height: 22, borderRadius: 4, background: on ? C.ink : "transparent" }} />)}
      </div>
      <span style={{ position: "absolute", bottom: -18, right: -34, background: "#fff", borderRadius: 999, padding: 8, boxShadow: "0 10px 20px -6px rgb(20 30 70 / 0.35)" }}><Logo file="solana.svg" size={80} /></span>
      <Sfx name="pop" at={332} volume={0.4} />
    </div>
  );
}

export default function Scene() {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Sphere strength={0.06} />
      <Head at={4}>Why Solana?</Head>
      <Col i={0} at={50} active={[50, 180]} title="Sign today, for next week" sub="a durable nonce keeps it valid" tone={C.purple}><Ahead /></Col>
      <Col i={1} at={180} active={[180, 318]} title="One atomic transaction" sub="the time check, the order and the memo run as one" tone={C.green}><Atomic /></Col>
      <Col i={2} at={318} active={[318, 450]} title="Solana Pay to your phone" sub="from the calendar reminder to your wallet" tone={C.blue}><Pay /></Col>
      {frame >= 0 && <Sfx name="whoosh" at={4} volume={0.2} />}
    </AbsoluteFill>
  );
}
