// Agent mandates: a program address is the delegate of the owner's Phoenix account; what it limits; the key stays local. Devnet, unaudited.
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { Box, Chip, clamp, Fade, Line, mono, Tick } from "../kit/diagram";
import { C, EASE, OUT, pane } from "../kit/theme";
import { Kicker, Logo, Pop, Tag } from "../kit/ui";
import { Words } from "../kit/Words";

const Heading = ({ at, children }: { at: number; children: React.ReactNode }) => {
  const frame = useCurrentFrame();
  const k = interpolate(frame, [at, at + 14], [0, 1], { ...clamp, easing: OUT });
  return <div style={{ position: "absolute", left: 96, right: 96, top: 120, fontSize: 72, fontWeight: 600, letterSpacing: "-0.03em", color: C.ink, opacity: k, transform: `translateY(${(1 - k) * 20}px)` }}>{children}</div>;
};

// phase 2: who delegates to whom
function Delegate() {
  const frame = useCurrentFrame();
  const order = interpolate(frame, [215, 255], [0, 1], { ...clamp, easing: EASE });
  const flights: Flight[] = [{ who: "Your AI", label: true, clicks: [196], keys: [[96, -400, 700], [150, 340, 690], [185, 920, 690], [235, 940, 700], [262, 1700, 1250]] }];
  return (
    <>
      <Heading at={98}>A program address becomes your delegate</Heading>
      <Box x={96} y={400} w={520} h={240} at={120} title="Your AI" sub="its key stays here" tone={C.orange}><Logo file="claude.svg" size={92} /></Box>
      <Line pts={[[616, 520], [700, 520]]} at={150} len={16} colour={C.orange} />
      <Box x={700} y={400} w={520} h={240} at={160} title="Mandate" sub="a program address" tone={C.purple}>
        <svg width={92} height={92} viewBox="0 0 32 32" style={{ flexShrink: 0 }}><rect x="5" y="4" width="22" height="24" rx="4" fill="none" stroke={C.purple} strokeWidth="2.4" /><path d="M10 11h12M10 16h12M10 21h7" stroke={C.purple} strokeWidth="2.4" strokeLinecap="round" /></svg>
      </Box>
      <Line pts={[[1220, 520], [1300, 520]]} at={190} len={16} colour={C.purple} />
      <Box x={1300} y={400} w={520} h={240} at={205} title="Your account" sub="on Phoenix, devnet" tone={C.green}><Logo file="phoenix.svg" size={92} /></Box>
      <Pop at={225} style={{ position: "absolute", left: 1215, top: 340 }}><span style={{ display: "inline-block", background: C.purple, color: "#fff", borderRadius: 999, padding: "8px 26px", fontSize: 36, fontWeight: 600 }}>delegate</span></Pop>
      {/* an order passes through the mandate */}
      {frame >= 215 && frame <= 262 && (
        <div style={{ position: "absolute", left: 340 + order * 1260, top: 700, width: 38, height: 38, borderRadius: 99, background: "#fff", border: `6px solid ${C.orange}` }} />
      )}
      <Sfx name="whoosh" at={216} volume={0.35} />
      <Sfx name="chime" at={258} />
      <Pop at={262} style={{ position: "absolute", left: 96, right: 96, top: 800, textAlign: "center" }} sound={null}>
        <span style={{ fontSize: 52, fontWeight: 600, color: C.ink }}>PDA delegate, capped</span>
      </Pop>
      <Pointers flights={flights} />
    </>
  );
}

// phase 3: what the mandate limits, and what happens past the limit
const TILES: { title: string; sub: string; tone: string }[] = [
  { title: "Per order", sub: "a cap on filled value", tone: C.green },
  { title: "Per day", sub: "a cap on filled value", tone: C.green },
  { title: "In total", sub: "a cap on filled value", tone: C.green },
  { title: "Markets", sub: "only the ones named", tone: C.blue },
  { title: "Sides", sub: "buy, sell, or one", tone: C.blue },
  { title: "Price band", sub: "average fill inside it", tone: C.blue },
  { title: "Expires", sub: "a date you set", tone: C.purple },
  { title: "Revoke", sub: "stops it at once", tone: C.red },
];
const tx = (i: number) => 96 + (i % 4) * 440;
const ty = (i: number) => 250 + Math.floor(i / 4) * 250;

function Limits() {
  const frame = useCurrentFrame();
  const flights: Flight[] = [
    { who: "Your AI", label: true, clicks: [470], keys: [[330, 2600, 1300], [440, tx(0) + 330, ty(0) + 210], [500, tx(0) + 330, ty(0) + 210], [545, 2600, 1300]] },
    { who: "Wallet", label: true, clicks: [545], keys: [[330, 2600, 1300], [505, tx(7) + 120, ty(7) + 205], [580, tx(7) + 120, ty(7) + 205], [622, 2600, 1300]] },
  ];
  return (
    <>
      <Heading at={338}>What a mandate limits</Heading>
      {TILES.map((t, i) => (
        <Pop key={t.title} at={352 + i * 8} style={{ position: "absolute", left: tx(i), top: ty(i), width: 408, height: 220 }}>
          <div style={{ ...pane, height: "100%", borderColor: t.tone, borderWidth: 3, padding: "30px 32px", boxSizing: "border-box" }}>
            <div style={{ fontSize: 48, fontWeight: 600, letterSpacing: "-0.02em", color: C.ink }}>{t.title}</div>
            <div style={{ fontSize: 32, color: C.muted, marginTop: 10, lineHeight: 1.2 }}>{t.sub}</div>
            {i === 3 && <div style={{ display: "flex", gap: 10, marginTop: 14 }}><Tag tone="purple" size={30}>SOL</Tag><Tag tone="green" size={30}>BTC</Tag></div>}
          </div>
        </Pop>
      ))}
      {/* past a limit, the whole transaction fails */}
      <Pop at={478} style={{ position: "absolute", left: 96, top: 790 }} sound={null}>
        <span style={{ display: "inline-flex", gap: 20, alignItems: "center", background: "#ffd9d4", borderRadius: 18, padding: "16px 30px", fontSize: 42, fontWeight: 600, color: C.ink }}>
          <span style={{ fontFamily: mono, fontSize: 38 }}>over the cap</span> → refused
        </span>
      </Pop>
      <Pop at={560} style={{ position: "absolute", left: 96, top: 910 }} sound={null}>
        <span style={{ display: "inline-flex", gap: 20, alignItems: "center", background: "#ffd9d4", borderRadius: 18, padding: "16px 30px", fontSize: 42, fontWeight: 600, color: C.ink }}>
          <span style={{ fontFamily: mono, fontSize: 38 }}>after revoke</span> → refused
        </span>
      </Pop>
      <Sfx name="deny" at={476} />
      <Sfx name="thud" at={548} volume={0.5} />
      <Sfx name="deny" at={562} />
      <Pointers flights={flights} />
    </>
  );
}

// phase 4: where the key lives
function Key() {
  const frame = useCurrentFrame();
  const x = interpolate(frame, [620, 640], [0, 1], { ...clamp, easing: OUT });
  return (
    <>
      <Heading at={598}>Key stays on your machine</Heading>
      <Box x={96} y={400} w={760} h={250} at={612} title="Your machine" sub="the agent's key file signs here" tone={C.green}>
        <svg width={92} height={92} viewBox="0 0 32 32" style={{ flexShrink: 0 }}><circle cx="9" cy="16" r="5" fill="none" stroke={C.green} strokeWidth="2.4" /><path d="M14 16h14M23 16v5M27 16v4" stroke={C.green} strokeWidth="2.4" strokeLinecap="round" /></svg>
      </Box>
      <Box x={1064} y={400} w={760} h={250} at={625} title="Relay, site, cloud" sub="read the chain, hold no key" tone={C.ink}>
        <svg width={92} height={92} viewBox="0 0 32 32" style={{ flexShrink: 0 }}><path d="M9 24a6 6 0 010-12 8 8 0 0115 2 5 5 0 010 10z" fill="none" stroke={C.ink} strokeWidth="2.4" strokeLinejoin="round" /></svg>
      </Box>
      <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <line x1={870} y1={525} x2={870 + 180 * x} y2={525} stroke={C.red} strokeWidth={9} strokeLinecap="round" strokeDasharray="4 20" />
        {x > 0.95 && <><circle cx={960} cy={525} r={44} fill={C.red} /><path d="M942 507l36 36M978 507l-36 36" stroke="#fff" strokeWidth={8} strokeLinecap="round" /></>}
      </svg>
      <Sfx name="deny" at={640} volume={0.4} />
    </>
  );
}

// phase 5: the plain warning
function Warning() {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 36 }}>
      <Pop at={668} style={{}}>
        <span style={{ display: "inline-block", background: "#ffe08a", color: C.ink, borderRadius: 999, padding: "22px 64px", fontSize: 84, fontWeight: 700, letterSpacing: "-0.03em" }}>Devnet only. Unaudited.</span>
      </Pop>
      <div style={{ fontSize: 46, fontWeight: 500, color: C.ink, opacity: interpolate(frame, [690, 704], [0, 1], clamp), textAlign: "center", lineHeight: 1.35 }}>Use a dedicated subaccount.<br /><span style={{ color: C.muted }}>Caps bound traded value and price, not loss.</span></div>
      <Sfx name="thud" at={670} volume={0.5} />
    </AbsoluteFill>
  );
}

export default function Scene() {
  return (
    <AbsoluteFill>
      <Sphere strength={0.06} />
      <Fade to={80}>
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 24 }}>
          <Words text="Agent mandates" at={10} out={72} size={150} />
          <Words text="an AI trades for you, inside limits you sign" at={30} out={72} size={52} weight={500} colour={C.muted} />
        </AbsoluteFill>
      </Fade>
      <Fade from={92} to={312}><Kicker>Agent mandates</Kicker><Delegate /></Fade>
      <Fade from={326} to={590}><Limits /></Fade>
      <Fade from={594} to={648}><Key /></Fade>
      <Fade from={652}><Warning /></Fade>
    </AbsoluteFill>
  );
}
