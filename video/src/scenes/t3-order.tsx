// t3-order: one order from a dated row to FILLED, re-read from the chain (40 s).
// Row -> checks -> unsigned transaction as exploded instructions -> calendar event + sign link -> Solana Pay on the phone
// -> lands inside the window -> row and event FILLED -> Audit re-reads the chain. A signed-ahead order would add a durable
// nonce; this one signs at its time, so the transaction is time check + order + memo only.
import { AbsoluteFill, interpolate, random, Sequence, useCurrentFrame } from "remotion";
import { Pointers } from "../kit/Pointers";
import { Sfx, Typing } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { Words } from "../kit/Words";
import { Logo, Pop, Tag } from "../kit/ui";
import { C, EASE, OUT, pane } from "../kit/theme";

const ID = "40fb1d4c";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ramp = (f: number, a: number, b: number, easing = OUT) => interpolate(f, [a, b], [0, 1], { easing, ...clamp });

/** A stage of the scene: its own local clock, fading in and out over 8 frames so the cuts overlap. */
const Seg = ({ a, b, children }: { a: number; b: number; children: React.ReactNode }) => (
  <Sequence from={a} durationInFrames={b - a} layout="none">
    <Fade len={b - a}>{children}</Fade>
  </Sequence>
);
function Fade({ len, children }: { len: number; children: React.ReactNode }) {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 8, len - 8, len], [0, 1, 1, 0], clamp);
  return <AbsoluteFill style={{ opacity: o, transform: `translateY(${(1 - o) * 10}px)` }}>{children}</AbsoluteFill>;
}

const Heading = ({ text, at = 0 }: { text: string; at?: number }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top: 96, textAlign: "center" }}>
    <Words text={text} at={at} size={64} />
  </div>
);

// ---- 1. the dated row -------------------------------------------------------------------------------------------
const COLS: [string, number, string][] = [
  ["id", 200, ID],
  ["market", 150, "SOL"],
  ["side", 120, "buy"],
  ["units", 120, "0.1"],
  ["limit", 140, "59.60"],
  ["not before (UTC)", 270, "12-10 16:39"],
  ["not after (UTC)", 270, "12-10 16:59"],
  ["mode", 150, "sign"],
];
function Row() {
  const f = useCurrentFrame();
  const total = COLS.reduce((n, c) => n + c[2].length, 0);
  let left = Math.floor(Math.max(0, f - 16) / 1.4);
  const shown = COLS.map((c) => {
    const n = Math.min(c[2].length, left);
    left -= n;
    return c[2].slice(0, n);
  });
  const width = COLS.reduce((n, c) => n + c[1], 0);
  return (
    <>
      <Heading text="Row → one exact order" at={4} />
      <Typing at={16} letters={total} every={1.4} />
      <div style={{ position: "absolute", left: (1920 - width) / 2, top: 400, width, borderRadius: 18, overflow: "hidden", boxShadow: "0 30px 60px -20px rgb(20 30 70 / 0.45)", border: "1px solid #2a2f45" }}>
        <div style={{ display: "flex", background: "#6a5acd", color: "#fff", fontSize: 28, fontWeight: 600 }}>
          {COLS.map((c) => <div key={c[0]} style={{ width: c[1], padding: "16px 18px" }}>{c[0]}</div>)}
        </div>
        <div style={{ display: "flex", background: "#0b1020", color: "#eef", fontSize: 34, height: 84, alignItems: "center", borderBottom: "1px solid #1d2440" }}>
          {COLS.map((c, i) => (
            <div key={c[0]} style={{ width: c[1], padding: "0 18px", color: i === 2 ? "#5ae08a" : "#eef", fontWeight: i === 2 ? 600 : 400, background: i === 2 && shown[2] ? "#10301c" : "none", height: "100%", display: "flex", alignItems: "center" }}>{shown[i]}</div>
          ))}
        </div>
        {[0, 1].map((i) => <div key={i} style={{ height: 70, background: "#0b1020", borderBottom: "1px solid #1d2440" }} />)}
      </div>
      <Pointers flights={[{ who: "Sheets", label: true, keys: [[0, 300, 880], [30, 700, 800], [100, 1380, 740], [112, 1400, 745]], clicks: [108] }]} />
    </>
  );
}

// ---- 2. the relay checks it -------------------------------------------------------------------------------------
const CHECKS = ["Market is listed", "Size is within your limits", "Price is inside the band", "Daily limits not used up"];
function Checks() {
  const f = useCurrentFrame();
  return (
    <>
      <Heading text="The relay checks it" at={2} />
      <Pop at={6} style={{ position: "absolute", left: 150, top: 340 }}>
        <div style={{ ...pane, width: 640, padding: 40, zoom: 1.2 }}>
          <Tag tone="green" size={26}>Sheets row</Tag>
          <div style={{ fontSize: 60, fontWeight: 600, marginTop: 22, letterSpacing: "-0.03em", lineHeight: 1.1 }}>Buy 0.1 SOL<br />at 59.60 or better</div>
          <div style={{ fontSize: 30, color: C.muted, marginTop: 18 }}>12-10 16:39 → 16:59 UTC · devnet</div>
        </div>
      </Pop>
      <div style={{ position: "absolute", left: 1000, top: 350, display: "grid", gap: 30 }}>
        {CHECKS.map((t, i) => {
          const at = 30 + i * 22;
          const k = ramp(f, at, at + 14);
          return (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 22, opacity: ramp(f, at - 8, at), transform: `translateX(${(1 - k) * 40}px)` }}>
              <Sfx name="pop" at={at} volume={0.4} />
              <span style={{ width: 54, height: 54, borderRadius: 99, background: k > 0.5 ? C.green : C.soft, display: "grid", placeItems: "center", color: "#fff", fontSize: 34, fontWeight: 700, transform: `scale(${0.6 + 0.4 * k})` }}>{k > 0.5 ? "✓" : ""}</span>
              <span style={{ fontSize: 42, fontWeight: 500 }}>{t}</span>
            </div>
          );
        })}
        <Sfx name="chime" at={30 + 3 * 22 + 6} volume={0.5} />
      </div>
    </>
  );
}

// ---- 3. the unsigned transaction, exploded ----------------------------------------------------------------------
const IX = [
  { name: "Time check", note: "fails outside 16:39 → 16:59 UTC", tint: "#ffc1dc" },
  { name: "Place order", note: "buy 0.1 SOL, limit 59.60", tint: "#c9b8ff" },
  { name: "Memo", note: `caltab:${ID}`, tint: "#bfe0ff" },
];
function Exploded() {
  const f = useCurrentFrame();
  const gap = 200 * ramp(f, 30, 100, EASE);
  const turn = interpolate(f, [0, 300], [-26, -14], clamp);
  return (
    <>
      <Heading text="Time check · order · memo" at={2} />
      <Sfx name="whoosh" at={30} volume={0.5} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 200, height: 760, perspective: 2200, opacity: ramp(f, 0, 30) }}>
        <div style={{ position: "absolute", left: 380, top: 390, width: 900, height: 210, transformStyle: "preserve-3d", transform: `rotateX(58deg) rotateZ(${turn}deg)` }}>
          {IX.map((x, i) => {
            const z = (IX.length - 1 - i) * gap;
            const beat = 60 + i * 70;
            const lit = ramp(f, beat, beat + 10);
            return (
              <div key={x.name} style={{ position: "absolute", inset: 0, transform: `translateZ(${z}px)`, borderRadius: 26, background: x.tint, border: `3px solid ${lit > 0.5 ? C.ink : "#fff"}`, boxShadow: "0 30px 50px -20px rgb(20 30 70 / 0.4)", padding: "34px 44px", display: "flex", flexDirection: "column", justifyContent: "center", opacity: 0.94 }}>
                <div style={{ fontSize: 30, color: C.muted, fontWeight: 600 }}>INSTRUCTION {i + 1}</div>
                <div style={{ fontSize: 74, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.05 }}>{x.name}</div>
                <div style={{ fontSize: 36, marginTop: 8, fontFamily: "ui-monospace, monospace" }}>{x.note}</div>
                <Sfx name="click" at={beat} volume={0.5} />
              </div>
            );
          })}
        </div>
      </div>
      <Pop at={20} style={{ position: "absolute", left: 1380, top: 400 }}><Tag tone="yellow" size={30}>Unsigned transaction</Tag></Pop>
      <Pop at={120} style={{ position: "absolute", left: 1380, top: 480, width: 440 }}>
        <div style={{ fontSize: 34, lineHeight: 1.3, color: C.ink }}>One atomic transaction. Outside the window, none of it runs.</div>
      </Pop>
    </>
  );
}

// ---- 4. the calendar event --------------------------------------------------------------------------------------
function CalendarEvent() {
  return (
    <>
      <Heading text="The event carries the readback" at={2} />
      <Pop at={8} style={{ position: "absolute", left: 330, top: 330 }}>
        <div style={{ ...pane, width: 960, padding: 0, overflow: "hidden", zoom: 1.25 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "26px 36px", borderBottom: `1px solid ${C.line}` }}>
            <Logo file="google-calendar.svg" size={52} />
            <span style={{ fontSize: 34, fontWeight: 600 }}>Buy 0.1 SOL at 59.60 or better</span>
            <span style={{ marginLeft: "auto", fontSize: 28, color: C.muted }}>Caltab</span>
          </div>
          <div style={{ padding: "26px 36px", fontSize: 32, lineHeight: 1.55 }}>
            <div style={{ color: C.muted }}>12-10 · 16:39 – 16:59 UTC</div>
            <div>SOL · buy · 0.1 · limit 59.60 · devnet</div>
            <div style={{ marginTop: 22, display: "inline-block", background: C.purple, color: "#fff", borderRadius: 14, padding: "14px 30px", fontWeight: 600 }}>Sign in your wallet →</div>
          </div>
        </div>
      </Pop>
      <Pointers flights={[{ who: "Calendar", label: true, keys: [[0, 300, 960], [40, 560, 800], [70, 640, 760], [90, 640, 760]], clicks: [88] }]} />
    </>
  );
}

// ---- 5. Solana Pay to the phone, signed ------------------------------------------------------------------------
const N = 25;
// a finder square's cell, relative to its corner, is dark on the ring and the 3x3 centre, light in the gap
const finder = (x: number, y: number) => {
  const ox = x < 8 ? x : x >= N - 8 ? x - (N - 8) : -1;
  const oy = y < 8 ? y : y >= N - 8 ? y - (N - 8) : -1;
  if (ox < 0 || oy < 0 || (x >= 8 && y >= 8) || (x >= N - 8 && y >= N - 8)) return null;
  if (ox === 7 || oy === 7) return false;
  return ox === 0 || ox === 6 || oy === 0 || oy === 6 || (ox >= 2 && ox <= 4 && oy >= 2 && oy <= 4);
};
function Qr({ size = 360 }: { size?: number }) {
  return (
    <div style={{ width: size, height: size, display: "grid", gridTemplateColumns: `repeat(${N}, 1fr)`, background: "#fff" }}>
      {Array.from({ length: N * N }, (_, i) => {
        const x = i % N, y = Math.floor(i / N);
        const on = finder(x, y) ?? random(`qr${i}`) > 0.5;
        return <span key={i} style={{ background: on ? C.ink : "#fff" }} />;
      })}
    </div>
  );
}
function PhoneSign() {
  const f = useCurrentFrame();
  const signed = f >= 100;
  return (
    <>
      <Heading text="Solana Pay opens your phone wallet" at={2} />
      <Pop at={6} style={{ position: "absolute", left: 300, top: 330 }}>
        <div style={{ ...pane, padding: 30, display: "grid", gap: 18, justifyItems: "center" }}>
          <Qr />
          <Tag tone="blue" size={28}>Solana Pay</Tag>
        </div>
      </Pop>
      <Sfx name="whoosh" at={30} volume={0.4} />
      <div style={{ position: "absolute", left: 1000, top: 190, width: 420, height: 760, borderRadius: 64, background: "#111", padding: 16, boxShadow: "0 40px 80px -20px rgb(20 30 70 / 0.5)", transform: `translateY(${(1 - ramp(f, 24, 54)) * 80}px)`, opacity: ramp(f, 24, 44) }}>
        <div style={{ height: "100%", borderRadius: 50, background: "#fff", padding: "56px 32px", display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
          <Logo file="solflare.png" size={72} />
          <div style={{ fontSize: 34, fontWeight: 700 }}>Approve order</div>
          <div style={{ width: "100%", background: C.soft, borderRadius: 20, padding: 24, fontSize: 30, lineHeight: 1.5 }}>
            Buy 0.1 SOL<br />limit 59.60<br /><span style={{ color: C.muted }}>16:39 → 16:59 UTC<br />devnet</span>
          </div>
          <div style={{ marginTop: "auto", width: "100%", textAlign: "center", borderRadius: 22, padding: "24px 0", fontSize: 36, fontWeight: 700, color: "#fff", background: signed ? C.green : C.purple }}>{signed ? "Signed ✓" : "Approve"}</div>
        </div>
      </div>
      <Sfx name="chime" at={100} volume={0.55} />
      <Pointers flights={[{ who: "Wallet", label: true, keys: [[40, 1560, 880], [90, 1330, 850], [110, 1330, 850]], clicks: [98] }]} />
    </>
  );
}

// ---- 6. it lands inside the window -----------------------------------------------------------------------------
function Lands() {
  const f = useCurrentFrame();
  const drop = ramp(f, 24, 44, EASE);
  const barW = 1200;
  const x = 360 + 0.2 * barW;
  return (
    <>
      <Heading text="Lands inside the window" at={2} />
      <div style={{ position: "absolute", left: 360, top: 520, width: barW, height: 90, borderRadius: 24, background: C.tag.green, border: `3px solid ${C.green}`, transform: `scaleX(${ramp(f, 4, 22)})`, transformOrigin: "0 50%" }} />
      <div style={{ position: "absolute", left: 360, top: 640, width: barW, display: "flex", justifyContent: "space-between", fontSize: 34, fontWeight: 600 }}><span>16:39</span><span>16:59 UTC</span></div>
      <div style={{ position: "absolute", left: x - 30, top: 330 + drop * 160, opacity: ramp(f, 20, 30) }}>
        <div style={{ width: 60, height: 60, borderRadius: 99, background: C.purple, border: "5px solid #fff", boxShadow: "0 12px 20px rgb(0 0 0 / 0.25)" }} />
      </div>
      <Sfx name="thud" at={44} volume={0.55} />
      <Pop at={46} style={{ position: "absolute", left: x - 140, top: 230 }}><Tag tone="purple" size={34}>landed on devnet</Tag></Pop>
    </>
  );
}

// ---- 7. FILLED, and the audit re-reads the chain ---------------------------------------------------------------
function Filled() {
  const f = useCurrentFrame();
  const flip = f >= 40;
  const AUDIT = [`Memo caltab:${ID} found`, "Order matches the row", "Landed inside the window"];
  return (
    <>
      <Heading text="FILLED, re-read from chain" at={4} />
      <div style={{ position: "absolute", left: 120, top: 380, width: 800, display: "grid", gap: 26, transform: "scale(1.12)", transformOrigin: "0 0" }}>
        <Pop at={6}>
          <div style={{ ...pane, padding: 0, overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 20, padding: "20px 30px", fontSize: 32 }}>
              <Logo file="google-sheets.svg" size={40} /><span style={{ fontWeight: 600 }}>Sheets row</span>
              <span style={{ marginLeft: "auto", borderRadius: 10, padding: "6px 22px", fontWeight: 700, background: flip ? "#17803a" : "#555", color: "#fff" }}>{flip ? "filled" : "pending"}</span>
            </div>
            <div style={{ padding: "0 30px 24px", fontSize: 28, color: C.muted }}>{ID} · SOL · buy 0.1{flip ? " · fill 59.41" : ""}</div>
          </div>
        </Pop>
        <Pop at={14}>
          <div style={{ ...pane, padding: "22px 30px", display: "flex", alignItems: "center", gap: 20, fontSize: 32 }}>
            <Logo file="google-calendar.svg" size={40} />
            <span style={{ fontWeight: 600 }}>{flip ? "[FILLED] " : ""}Buy 0.1 SOL at 59.60 or better</span>
          </div>
        </Pop>
      </div>
      <Sfx name="chime" at={40} volume={0.6} />
      <Pop at={30} style={{ position: "absolute", left: 1070, top: 380, width: 740 }}>
        <div style={{ ...pane, padding: "30px 36px", zoom: 1.12 }}>
          <div style={{ fontSize: 34, fontWeight: 700, marginBottom: 18 }}>Audit</div>
          {AUDIT.map((t, i) => {
            const at = 56 + i * 24;
            return (
              <div key={t} style={{ display: "flex", gap: 18, alignItems: "center", fontSize: 32, padding: "10px 0", opacity: ramp(f, at - 6, at) }}>
                <Sfx name="pop" at={at} volume={0.35} />
                <span style={{ color: C.green, fontWeight: 700 }}>✓</span><span>{t}</span>
              </div>
            );
          })}
        </div>
      </Pop>
    </>
  );
}

// ---- the scene ---------------------------------------------------------------------------------------------------
const STEPS = ["Row", "Check", "Build", "Sign", "Land", "Audit"];
const STARTS = [0, 160, 330, 660, 930, 1000];
export default function Scene() {
  const f = useCurrentFrame();
  const step = STARTS.findLastIndex((s) => f >= s);
  return (
    <AbsoluteFill style={{ fontFamily: "Inter, sans-serif" }}>
      <Sphere strength={0.06} />
      <Seg a={0} b={170}><Row /></Seg>
      <Seg a={160} b={340}><Checks /></Seg>
      <Seg a={330} b={670}><Exploded /></Seg>
      <Seg a={660} b={790}><CalendarEvent /></Seg>
      <Seg a={780} b={940}><PhoneSign /></Seg>
      <Seg a={930} b={1010}><Lands /></Seg>
      <Seg a={1000} b={1200}><Filled /></Seg>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 56, display: "flex", justifyContent: "center", gap: 14, opacity: ramp(f, 8, 24) * (1 - ramp(f, 1180, 1196)) }}>
        {STEPS.map((t, i) => (
          <span key={t} style={{ borderRadius: 99, padding: "8px 24px", fontSize: 26, fontWeight: 600, background: i === step ? C.ink : "#fff", color: i === step ? "#fff" : C.muted, border: `1px solid ${C.line}` }}>{t}</span>
        ))}
      </div>
    </AbsoluteFill>
  );
}
