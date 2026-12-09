// The bonded keeper: sign ahead, open_duty, then either land on time or be claimed against; the T9 landing numbers as a chart.
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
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
function Diagram() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const signed = spring({ frame: frame - 36, fps, config: { damping: 12, stiffness: 160 } });
  // the wallet signs once at the start, and comes back to claim
  const flights: Flight[] = [
    { who: "Wallet", label: true, clicks: [34, 392], keys: [[0, 520, -80], [26, 200, 245], [110, 200, 245], [150, -240, 300], [330, -240, 1250], [388, 550, 800], [440, 550, 800], [470, 1500, 1250]] },
  ];
  return (
    <>
      <Kicker>Bonded keeper</Kicker>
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

      {/* on time */}
      <Line pts={[[1415, 340], [1415, 368], [60, 368], [60, 795]]} at={160} len={36} colour={C.line} />
      <Line pts={[[60, 490], [100, 490]]} at={196} len={8} colour={C.green} />
      <Sfx name="whoosh" at={170} volume={0.3} />
      <Chip x={100} y={455} at={205} text="land" colour={C.green} mono />
      <Line pts={[[290, 490], [500, 490]]} at={225} len={18} colour={C.green} />
      <Box x={500} y={395} w={1320} at={250} title="The order trades" sub="landed inside its window" tone={C.green} tag={{ at: 268, text: "On time: 2JRYv2…", bg: C.tag.green }}><Tick size={76} /></Box>
      <Sfx name="chime" at={252} />

      {/* missed */}
      <Line pts={[[60, 795], [100, 795]]} at={326} len={8} colour={C.red} />
      <Chip x={100} y={760} at={335} text="window passes" colour={C.muted} />
      <Line pts={[[410, 795], [470, 795]]} at={365} len={14} colour={C.red} />
      <Chip x={470} y={760} at={375} text="claim" colour={C.red} mono />
      <Line pts={[[630, 795], [700, 795]]} at={398} len={14} colour={C.red} />
      <Box x={700} y={700} w={1120} at={430} title="You are paid" sub="from the keeper's bond" tone={C.red} tag={{ at: 452, text: "Missed, paid: Dkorhr…", bg: "#ffd9d4" }}><Tick colour={C.red} size={76} /></Box>
      <Sfx name="deny" at={338} volume={0.35} />
      <Sfx name="rise" at={405} volume={0.4} />
      <Sfx name="chime" at={432} />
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
      <Fade to={528}><Diagram /></Fade>
      <Fade from={540}><Chart /></Fade>
    </AbsoluteFill>
  );
}
