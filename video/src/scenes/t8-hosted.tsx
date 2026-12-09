// t8-hosted: hosted and hardened (17 s): wallet sign-in with one-time proof codes, sealed tokens and strict headers, private calendar mode.
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Pointers } from "../kit/Pointers";
import { Sfx, Typing } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { Heading, ramp, Seg } from "../kit/stage";
import { Logo, Pop, Tag } from "../kit/ui";
import { C, pane } from "../kit/theme";

const CODE = "k3m9x2qa";

function Proof() {
  const f = useCurrentFrame();
  const n = Math.floor(Math.max(0, f - 70) / 3);
  const ok = f >= 120;
  return (
    <>
      <Heading text="One-time proof codes" at={2} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 200, bottom: 150, display: "flex", alignItems: "center", justifyContent: "center", gap: 70 }}>
      <Pop at={6} style={{}}>
        <div style={{ ...pane, width: 540, padding: 34, zoom: 1.55 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 34, fontWeight: 600 }}><Logo file="phantom.png" size={48} />Sign in with your wallet</div>
          <div style={{ marginTop: 22, display: "inline-block", borderRadius: 14, padding: "14px 34px", fontSize: 34, fontWeight: 700, color: "#fff", background: f >= 40 ? C.green : C.purple }}>{f >= 40 ? "Signed in ✓" : "Sign in"}</div>
          <div style={{ marginTop: 22, fontSize: 28, color: C.muted }}>The wallet is your account. No password.</div>
        </div>
      </Pop>
      <Pop at={48} style={{}}>
        <div style={{ ...pane, width: 540, padding: 0, overflow: "hidden", zoom: 1.55 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "18px 28px", borderBottom: `1px solid ${C.line}`, fontSize: 30, fontWeight: 600 }}><Logo file="google-sheets.svg" size={40} />Tab “Caltab code”</div>
          <div style={{ display: "flex", fontSize: 40, fontFamily: "ui-monospace, monospace" }}>
            <div style={{ width: 90, padding: "24px 0", textAlign: "center", background: C.soft, color: C.muted }}>A1</div>
            <div style={{ padding: "24px 34px" }}>{CODE.slice(0, n)}<span style={{ opacity: f % 16 < 8 && n < 8 ? 1 : 0 }}>|</span></div>
          </div>
          <div style={{ padding: "18px 28px", borderTop: `1px solid ${C.line}`, fontSize: 32, display: "flex", gap: 14, alignItems: "center", color: ok ? C.green : C.muted, fontWeight: 600 }}>{ok ? "✓ connection is yours" : "waiting for the code…"}</div>
        </div>
      </Pop>
      </div>
      <Typing at={70} letters={8} every={3} />
      <Sfx name="chime" at={40} volume={0.5} />
      <Sfx name="chime" at={120} volume={0.55} />
      <Pointers flights={[{ who: "Wallet", label: true, keys: [[0, 300, 900], [30, 340, 570], [60, 340, 570], [90, 700, 920]], clicks: [38] }]} />
    </>
  );
}

const HEADERS = ["Content-Security-Policy", "X-Content-Type-Options: nosniff", "Cache-Control: no-store", "429 rate limits"];
function Sealed() {
  const f = useCurrentFrame();
  const sealed = f >= 44;
  return (
    <>
      <Heading text="Sealed tokens, strict headers" at={2} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 200, bottom: 150, display: "flex", alignItems: "center", justifyContent: "center", gap: 70 }}>
      <Pop at={6} style={{}}>
        <div style={{ ...pane, width: 540, padding: 34, zoom: 1.55 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 34, fontWeight: 600 }}><Logo file="notion.svg" size={48} />Notion token</div>
          <div style={{ marginTop: 24, fontFamily: "ui-monospace, monospace", fontSize: 32, background: "#0b1020", color: sealed ? "#7d86a8" : "#e9e4ff", borderRadius: 14, padding: "20px 26px" }}>
            {sealed ? "sealed (RSA-OAEP)" : "secret_••••••••••"}
          </div>
          <div style={{ marginTop: 22, fontSize: 30, color: C.muted }}>{sealed ? "Only the worker can open it." : "Leaves your browser sealed."}</div>
        </div>
      </Pop>
      <div style={{ display: "grid", gap: 30 }}>
        {HEADERS.map((h, i) => {
          const at = 50 + i * 16;
          return (
            <div key={h} style={{ opacity: ramp(f, at, at + 10), transform: `translateX(${(1 - ramp(f, at, at + 14)) * 40}px)`, display: "flex", gap: 16, alignItems: "center" }}>
              <Sfx name="pop" at={at} volume={0.35} />
              <Tag tone={(["green", "blue", "yellow", "pink"] as const)[i]} size={46}>{h}</Tag>
            </div>
          );
        })}
      </div>
      </div>
      <Sfx name="thud" at={44} volume={0.5} />
    </>
  );
}

function Private() {
  const f = useCurrentFrame();
  const on = f >= 50;
  const k = ramp(f, 50, 70);
  return (
    <>
      <Heading text="Private calendar mode" at={2} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 200, bottom: 150, display: "flex", alignItems: "center", justifyContent: "center", gap: 70 }}>
      <Pop at={6} style={{}}>
        <div style={{ ...pane, zoom: 1.55, width: 540, padding: 30, display: "flex", alignItems: "center", gap: 18 }}>
          <span style={{ fontSize: 34, fontWeight: 600 }}>Private calendar</span>
          <span style={{ marginLeft: "auto", width: 120, height: 60, borderRadius: 99, background: on ? C.green : "#ccc", position: "relative", transition: "none" }}>
            <span style={{ position: "absolute", top: 6, left: on ? 66 : 6, width: 48, height: 48, borderRadius: 99, background: "#fff", boxShadow: "0 2px 6px rgb(0 0 0 / 0.3)" }} />
          </span>
        </div>
      </Pop>
      <Pop at={14} style={{}}>
        <div style={{ ...pane, zoom: 1.55, width: 540, padding: "26px 34px", display: "grid", gap: 16, fontSize: 28, fontWeight: 600 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}><Logo file="google-calendar.svg" size={44} />
            <span style={{ position: "relative" }}>
              <span style={{ opacity: 1 - k }}>Buy 0.1 SOL at 59.60 or better</span>
              <span style={{ position: "absolute", left: 0, top: 0, opacity: k, whiteSpace: "nowrap" }}>Caltab order 40fb</span>
            </span>
          </div>
          <div style={{ fontSize: 30, color: C.muted, fontWeight: 400 }}>{on ? "status and signing link only" : "size and price are visible"}</div>
        </div>
      </Pop>
      </div>
      <Sfx name="click" at={48} />
      <Sfx name="whoosh" at={52} volume={0.35} />
      <Pointers flights={[{ who: "Calendar", label: true, keys: [[0, 400, 960], [36, 790, 580], [60, 790, 580]], clicks: [48] }]} />
    </>
  );
}

export default function Scene() {
  return (
    <AbsoluteFill style={{ fontFamily: "Inter, sans-serif" }}>
      <Sphere strength={0.06} />
      <Seg a={0} b={185}><Proof /></Seg>
      <Seg a={175} b={345}><Sealed /></Seg>
      <Seg a={335} b={510}><Private /></Seg>
    </AbsoluteFill>
  );
}
