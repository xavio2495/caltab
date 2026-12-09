// Note: Shot's `part` y values are fractions of the image width (the kit assumes a square image), so y0 below is 0.1 of the height times 1760/3720.
// t7-mcp: Claude, ChatGPT and Grok read, quote, watch and draft through MCP, inside caps, and never hold a key (13 s).
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Pointers } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { Words } from "../kit/Words";
import { Heading, ramp, Seg } from "../kit/stage";
import { Logo, Pop, Shot, Tag } from "../kit/ui";
import { C, pane } from "../kit/theme";

const VERBS = ["Read", "Quote", "Watch", "Draft"];
const TONES = ["green", "blue", "yellow", "purple"] as const;

function Intro() {
  return (
    <>
      <Heading text="Read · quote · watch · draft" at={4} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 360, display: "flex", justifyContent: "center", gap: 36 }}>
        {VERBS.map((v, i) => (
          <Pop key={v} at={30 + i * 12}><Tag tone={TONES[i]} size={52}>{v}</Tag></Pop>
        ))}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 560, display: "flex", justifyContent: "center", gap: 60, fontSize: 44, fontWeight: 600 }}>
        {[["claude.svg", "Claude"], ["", "ChatGPT"], ["", "Grok"]].map(([logo, name], i) => (
          <Pop key={name} at={70 + i * 10}>
            <div style={{ ...pane, padding: "20px 36px", display: "flex", alignItems: "center", gap: 18 }}>
              {logo && <Logo file={logo} size={52} />}{name}
            </div>
          </Pop>
        ))}
      </div>
      <Pop at={96} style={{ position: "absolute", left: 0, right: 0, top: 740, textAlign: "center", fontSize: 40, color: C.muted }}>
        through MCP, with a wallet sign-in, inside your caps
      </Pop>
      <Pointers flights={[{ who: "Your AI", label: true, keys: [[10, 200, 900], [60, 900, 700], [100, 1100, 640]] }]} />
    </>
  );
}

function Panel({ part, verb, line, tone }: { part: number[]; verb: string; line: string; tone: (typeof TONES)[number] }) {
  const f = useCurrentFrame();
  return (
    <>
      <Pop at={2} style={{ position: "absolute", left: 150, top: 120 }}>
        <Shot file="ai-agent.png" width={960} part={part} push={0.04} dur={90} style={{ height: 880 }} />
      </Pop>
      <div style={{ position: "absolute", left: 1180, top: 380, width: 600, opacity: ramp(f, 10, 28), transform: `translateX(${(1 - ramp(f, 10, 28)) * 40}px)` }}>
        <Tag tone={tone} size={40}>{verb}</Tag>
        <div style={{ fontSize: 52, fontWeight: 600, lineHeight: 1.15, marginTop: 26, letterSpacing: "-0.02em" }}>{line}</div>
      </div>
      <Sfx name="whoosh" at={2} volume={0.35} />
    </>
  );
}

function NoKey() {
  const f = useCurrentFrame();
  const strike = ramp(f, 30, 48);
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: 120, textAlign: "center" }}>
        <Words text="Never holds a key" at={2} size={104} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 330, bottom: 200, display: "flex", alignItems: "center", justifyContent: "center", gap: 90 }}>
        <div style={{ display: "grid", gap: 22 }}>
          {[["claude.svg", "Claude"], ["", "ChatGPT"], ["", "Grok"]].map(([logo, name], i) => (
            <Pop key={name} at={10 + i * 8}>
              <div style={{ ...pane, padding: "16px 36px", display: "flex", alignItems: "center", gap: 18, fontSize: 44, fontWeight: 600, minWidth: 330 }}>
                {logo ? <Logo file={logo} size={52} /> : <span style={{ width: 52, height: 52, borderRadius: 99, background: C.soft, display: "grid", placeItems: "center", fontSize: 30, color: C.muted }}>{name[0]}</span>}{name}
              </div>
            </Pop>
          ))}
        </div>
        <span style={{ fontSize: 100, color: C.muted, opacity: ramp(f, 22, 34) }}>→</span>
        <Pop at={26}>
          <div style={{ position: "relative", ...pane, padding: "34px 60px", fontSize: 72, fontWeight: 700, display: "flex", alignItems: "center", gap: 28, letterSpacing: "-0.02em" }}>
            <svg width="110" height="110" viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth="2" strokeLinecap="round"><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3M14 9l2 2" /></svg>
            private key
            <span style={{ position: "absolute", left: 24, right: 24, top: "50%", height: 12, borderRadius: 6, background: C.red, transform: `scaleX(${strike})`, transformOrigin: "0 50%" }} />
          </div>
        </Pop>
      </div>
      <Pop at={54} style={{ position: "absolute", left: 0, right: 0, top: 820, display: "flex", justifyContent: "center" }}><Tag tone="purple" size={52}>drafts only · you sign</Tag></Pop>
      <Sfx name="deny" at={34} volume={0.5} />
      <Sfx name="chime" at={56} volume={0.5} />
    </>
  );
}

export default function Scene() {
  return (
    <AbsoluteFill style={{ fontFamily: "Inter, sans-serif" }}>
      <Sphere strength={0.06} />
      <Seg a={0} b={115}><Intro /></Seg>
      <Seg a={105} b={200}><Panel part={[0.027, 0.0473, 0.329, 0.6]} tone="purple" verb="Draft" line="A pending order. You sign it." /></Seg>
      <Seg a={190} b={285}><Panel part={[0.35, 0.0473, 0.652, 0.6]} tone="blue" verb="Quote" line="What it costs on the book. Nothing is sent." /></Seg>
      <Seg a={275} b={345}><Panel part={[0.672, 0.0473, 0.974, 0.6]} tone="yellow" verb="Watch" line="Notifies you. Never trades." /></Seg>
      <Seg a={335} b={390}><NoKey /></Seg>
    </AbsoluteFill>
  );
}
