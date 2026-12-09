// Feature -> code -> test with the suites counting up, open source, then the address with the five pointers round it.
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Pointers, type Who } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, EASE, OUT } from "../kit/theme";
import { Pop, Tag } from "../kit/ui";
import { Words } from "../kit/Words";

// suite results as run on main on 2026-12-09
const SUITES: [string, number][] = [["worker", 197], ["relay", 162], ["excel", 28], ["mcp", 17], ["web", 5], ["validator", 16], ["Phoenix VM", 13]];
const STEPS = ["Feature", "Code", "Test"];
const AWAY = 165; // the proof steps away and the address arrives
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export default function Scene() {
  const frame = useCurrentFrame();
  const wire = interpolate(frame, [20, 70], [1, 0], { easing: EASE, ...clamp });
  const away = interpolate(frame, [AWAY, AWAY + 25], [0, 1], { easing: EASE, ...clamp });
  const here = interpolate(frame, [AWAY + 15, AWAY + 40], [0, 1], { easing: OUT, ...clamp });
  // where the pointers gather: round the address, clear of its letters
  const ring: [Who, number, number][] = [["Sheets", 640, 430], ["Notion", 600, 600], ["Calendar", 1300, 420], ["Your AI", 1330, 590], ["Wallet", 960, 660]];
  return (
    <AbsoluteFill>
      <Sphere />
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 150, gap: 56, opacity: 1 - away, transform: `translateY(${-away * 80}px) scale(${1 - away * 0.1})` }}>
        <div style={{ position: "relative", display: "flex", gap: 180 }}>
          <svg width={880} height={40} style={{ position: "absolute", left: 130, top: 50 }}>
            <linearGradient id="wire9" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="880" y2="0">
              {C.wire.map((c, i) => <stop key={c} offset={i / 3} stopColor={c} />)}
            </linearGradient>
            <path d="M0 20 H880" stroke="url(#wire9)" strokeWidth={3} fill="none" pathLength={1} strokeDasharray={1} strokeDashoffset={wire} />
          </svg>
          {STEPS.map((step, i) => (
            <Pop key={step} at={10 + i * 18}>
              <div style={{ width: 260, padding: "28px 0", textAlign: "center", fontSize: 48, fontWeight: 600, background: "#fff", border: `1px solid ${C.line}`, borderRadius: 24, boxShadow: "0 18px 40px -12px rgb(20 30 70 / 0.22)" }}>{step}</div>
            </Pop>
          ))}
        </div>
        <div style={{ display: "flex", gap: 22 }}>
          {SUITES.map(([name, n], i) => {
            const shown = Math.round(interpolate(frame, [60 + i * 6, 110 + i * 6], [0, n], { easing: EASE, ...clamp }));
            return (
              <div key={name} style={{ width: 196, padding: "20px 0", textAlign: "center", borderRadius: 18, background: shown === n ? "#eaf7ee" : C.soft, border: `1px solid ${shown === n ? C.green : C.line}` }}>
                <div style={{ fontSize: 54, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: shown === n ? C.green : C.ink }}>{shown}</div>
                <div style={{ fontSize: 26, color: C.muted }}>{name}</div>
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 30, color: C.muted }}>tests passing · no key material in tracked files</div>
        <Pop at={120}>
          <Tag tone="purple" size={34}>Open source · AGPL-3.0</Tag>
        </Pop>
      </AbsoluteFill>

      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: here, transform: `scale(${0.9 + here * 0.1})` }}>
        {frame >= AWAY + 10 && <Words text="caltab.xavio.dev" at={AWAY + 15} size={120} />}
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 200, right: 200, bottom: 70, textAlign: "center", fontSize: 26, color: C.muted, opacity: interpolate(frame, [AWAY + 50, AWAY + 70], [0, 1], clamp) }}>
        Perpetual futures can lose your whole deposit, and rules differ by country: check yours. Not legal or financial advice.
      </div>

      {[100, 108, 116, 124, 130, 136, 142].map((at) => <Sfx key={at} name="type" at={at} volume={0.3} />)}
      <Sfx name="chime" at={150} volume={0.5} />
      <Sfx name="whoosh" at={AWAY} />
      <Pointers
        flights={ring.map(([who, x, y], i) => ({ who, keys: [[AWAY + 10 + i * 4, i % 2 ? 2150 : -300, 200 + i * 160], [AWAY + 45 + i * 4, x, y]], label: true }))}
      />
    </AbsoluteFill>
  );
}
