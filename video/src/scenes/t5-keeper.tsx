// The bonded keeper: sign ahead, open_duty, then either land on time or be claimed against; the T9 landing numbers as a chart.
import { AbsoluteFill, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { Box, Chip, clamp, Fade, Line, mono, Shield, Tick } from "../kit/diagram";
import { C, EASE, OUT } from "../kit/theme";
import { Kicker, Logo, Pop } from "../kit/ui";

// slots to land, 300 timed devnet sends (relay/scripts/landing.ts, 2026-12-09, public and Helius endpoints, fee 0 and 10000)
const COUNTS: Record<number, number> = { 1: 14, 2: 92, 3: 36, 4: 9, 5: 76, 6: 57, 7: 4, 8: 1, 9: 1, 10: 2, 13: 2, 15: 2, 17: 1, 18: 1, 20: 1, 21: 1 };
const SLOTS: [number, number][] = Array.from({ length: 21 }, (_, i) => [i + 1, COUNTS[i + 1] ?? 0]);
const MAX = 92;
// the keeper keeps what it accepted and sends it by itself: a store of jobs, its own clock, then the send
const Store = () => (
  <svg width={92} height={92} viewBox="0 0 32 32" style={{ flexShrink: 0 }}><ellipse cx="16" cy="8" rx="10" ry="4" fill="none" stroke={C.red} strokeWidth="2.4" /><path d="M6 8v16c0 2.2 4.5 4 10 4s10-1.8 10-4V8M6 16c0 2.2 4.5 4 10 4s10-1.8 10-4" fill="none" stroke={C.red} strokeWidth="2.4" strokeLinecap="round" /></svg>
);

function Clock() {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [152, 218], [0, 1], { ...clamp, easing: EASE });
  const a = (160 + t * 150) * (Math.PI / 180);
  const win = interpolate(frame, [196, 214], [0, 1], clamp);
  return (
    <Pop at={148} style={{ position: "absolute", left: 560, top: 400, width: 200, height: 200 }}>
      <svg viewBox="0 0 200 200" width={200} height={200}>
        <circle cx="100" cy="100" r="88" fill="#fff" stroke={C.ink} strokeWidth="6" />
        {/* the window: the last stretch of the dial */}
        <path d="M100 100 L100 14 A86 86 0 0 1 181 71 Z" fill={C.green} opacity={0.25 * win} />
        <line x1="100" y1="100" x2={100 + Math.cos(a) * 66} y2={100 + Math.sin(a) * 66} stroke={C.ink} strokeWidth="8" strokeLinecap="round" />
        <circle cx="100" cy="100" r="9" fill={C.ink} />
      </svg>
      {Array.from({ length: 8 }, (_, i) => <Sfx key={i} name="type" at={156 + i * 8} volume={0.3} />)}
    </Pop>
  );
}

function Diagram() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const signed = spring({ frame: frame - 36, fps, config: { damping: 12, stiffness: 160 } });
  // the wallet signs once at the start, and comes back to claim
  const flights: Flight[] = [
    { who: "Wallet", label: true, clicks: [34, 467], keys: [[0, 520, -80], [26, 200, 245], [110, 200, 245], [150, -240, 300], [405, -240, 1250], [463, 550, 800], [515, 550, 800], [545, 1500, 1250]] },
  ];
  return (
    <>
      <Kicker>Bonded keeper</Kicker>
      <div style={{ position: "absolute", left: 96, top: 108, fontSize: 28, fontFamily: mono, color: C.muted }}>open_duty · land · claim</div>
      <Box x={100} y={150} w={830} at={14} title="You sign ahead" sub="a durable nonce keeps it valid" tone={C.purple}>
        <span style={{ position: "relative", display: "grid" }}>
          <Logo file="phantom.png" size={92} />
          {frame >= 36 && <span style={{ position: "absolute", right: -16, bottom: -14, transform: `scale(${signed})` }}><Tick size={44} /></span>}
        </span>
      </Box>
      <Sfx name="thud" at={36} volume={0.35} />
      <Line pts={[[930, 245], [1010, 245]]} at={70} len={18} colour={C.wire[0]} />
      <Sfx name="whoosh" at={70} volume={0.3} />
      <Box x={1010} y={150} w={810} at={96} title="Keeper opens a duty" sub="open_duty · the bond is reserved" tone={C.red}><Shield /></Box>

      {/* it keeps the accepted duty, and sends it by itself */}
      <Fade to={262}>
        <Line pts={[[1415, 340], [1415, 368], [290, 368], [290, 400]]} at={122} len={30} colour={C.red} />
        <Box x={100} y={400} w={380} h={200} at={140} title="Jobs" sub="1 duty kept" tone={C.red}><Store /></Box>
        <Line pts={[[480, 500], [560, 500]]} at={150} len={10} colour={C.red} />
        <Clock />
        <Line pts={[[760, 500], [820, 500]]} at={205} len={12} colour={C.green} />
        <Box x={820} y={400} w={1000} h={200} at={222} title="Keeper sends it by itself" sub="no request needed" tone={C.green}><Tick size={76} /></Box>
        <Sfx name="chime" at={224} />
      </Fade>

      {/* on time */}
      <Line pts={[[1415, 340], [1415, 368], [60, 368], [60, 795]]} at={260} len={36} colour={C.line} />
      <Line pts={[[60, 490], [100, 490]]} at={296} len={8} colour={C.green} />
      <Sfx name="whoosh" at={270} volume={0.3} />
      <Chip x={100} y={455} at={305} text="land" colour={C.green} mono />
      <Line pts={[[290, 490], [500, 490]]} at={325} len={18} colour={C.green} />
      <Box x={500} y={395} w={1320} at={350} title="The order trades" sub="landed inside its window" tone={C.green} tag={{ at: 368, text: "On time: 2JRYv2…", bg: C.tag.green }}><Tick size={76} /></Box>
      <Sfx name="chime" at={352} />

      {/* missed */}
      <Line pts={[[60, 795], [100, 795]]} at={401} len={8} colour={C.red} />
      <Chip x={100} y={760} at={410} text="window passes" colour={C.muted} />
      <Line pts={[[410, 795], [470, 795]]} at={440} len={14} colour={C.red} />
      <Chip x={470} y={760} at={450} text="claim" colour={C.red} mono />
      <Line pts={[[630, 795], [700, 795]]} at={473} len={14} colour={C.red} />
      <Box x={700} y={700} w={1120} at={505} title="You are paid" sub="from the keeper's bond" tone={C.red} tag={{ at: 527, text: "Missed, paid: Dkorhr…", bg: "#ffd9d4" }}><Tick colour={C.red} size={76} /></Box>
      <Sfx name="deny" at={413} volume={0.35} />
      <Sfx name="rise" at={480} volume={0.4} />
      <Sfx name="chime" at={507} />
      <Pointers flights={flights} />
    </>
  );
}

function Chart() {
  const frame = useCurrentFrame();
  const n = Math.round(interpolate(frame, [560, 640], [0, 300], { ...clamp, easing: OUT }));
  const [x0, y0, w, h] = [820, 300, 1000, 520];
  const bar = w / SLOTS.length;
  return (
    <>
      <Kicker>Landing, 300 timed sends</Kicker>
      <div style={{ position: "absolute", left: 120, top: 300 }}>
        <div style={{ fontSize: 150, fontWeight: 600, letterSpacing: "-0.04em", color: C.ink, lineHeight: 1 }}>{n}<span style={{ color: C.muted }}> / 300</span></div>
        <div style={{ fontSize: 44, fontWeight: 500, color: C.ink, marginTop: 18 }}>landed on devnet</div>
        <div style={{ fontSize: 34, color: C.muted, marginTop: 16, lineHeight: 1.3 }}>median 4 slots · 99% within 17<br />none missed in 90 s</div>
      </div>
      <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <line x1={x0} y1={y0 + h} x2={x0 + w} y2={y0 + h} stroke={C.line} strokeWidth={3} />
        {SLOTS.map(([slot, count], i) => {
          const k = interpolate(frame, [565 + i * 3, 590 + i * 3], [0, 1], { ...clamp, easing: OUT });
          const bh = (count / MAX) * h * k;
          return (
            <g key={slot}>
              <rect x={x0 + i * bar + 6} y={y0 + h - bh} width={bar - 12} height={bh} rx={8} fill={slot <= 4 ? C.green : slot <= 7 ? C.blue : C.purple} />
              <text x={x0 + i * bar + bar / 2} y={y0 + h + 44} textAnchor="middle" fontSize={28} fill={C.muted}>{slot % 2 === 1 || slot <= 7 ? slot : ""}</text>
            </g>
          );
        })}
        <text x={x0 + w / 2} y={y0 + h + 100} textAnchor="middle" fontSize={30} fill={C.muted}>slots from send to landing</text>
      </svg>
      <div style={{ position: "absolute", left: 120, bottom: 70, fontSize: 28, color: C.muted }}>Devnet, one 3.5-hour run. Devnet cannot be made busy.</div>
      <Sfx name="rise" at={562} volume={0.4} />
      <Sfx name="chime" at={648} />
    </>
  );
}

export default function Scene() {
  return (
    <AbsoluteFill>
      <Sphere strength={0.06} />
      <Fade to={548}><Diagram /></Fade>
      {/* the chart keeps its own frame numbers: it starts 20 frames later than they say */}
      <Sequence from={20} layout="none"><Fade from={540}><Chart /></Fade></Sequence>
    </AbsoluteFill>
  );
}
