// The architecture builds up on a tilted board: tools, worker, relay, venue, keeper and site, joined by wires an order travels on.
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, EASE, logo, OUT } from "../kit/theme";
import { Caption, Logo } from "../kit/ui";

type Pt = [number, number];
type NodeSpec = { id: string; x: number; y: number; w: number; h: number; at: number; title: string; sub?: string[]; file?: string; tone: string; small?: boolean };

// plane coordinates, 1920 x 1080; every box is built where it stays, from the first frame
const T = (i: number) => 140 + i * 146;
const NODES: NodeSpec[] = [
  { id: "sheets", x: 150, y: T(0), w: 330, h: 120, at: 10, title: "Sheets", file: "google-sheets.png", tone: C.green, small: true },
  { id: "calendar", x: 150, y: T(1), w: 330, h: 120, at: 30, title: "Calendar", file: "google-calendar.png", tone: "#2f7fe0", small: true },
  { id: "notion", x: 150, y: T(2), w: 330, h: 120, at: 50, title: "Notion", file: "notion.svg", tone: "#111", small: true },
  { id: "excel", x: 150, y: T(3), w: 330, h: 120, at: 62, title: "Excel", tone: "#1f7a46", small: true },
  { id: "mcp", x: 150, y: T(4), w: 330, h: 120, at: 80, title: "Your AI", file: "claude.svg", tone: C.orange, small: true },
  { id: "worker", x: 540, y: 360, w: 400, h: 210, at: 150, title: "Worker", sub: ["service account", "on Cloud Run"], file: "google-cloud.svg", tone: "#2f7fe0" },
  { id: "relay", x: 1000, y: 250, w: 380, h: 250, at: 230, title: "Relay", sub: ["checks, builds,", "watches fills"], tone: C.purple },
  { id: "db", x: 1000, y: 580, w: 380, h: 150, at: 300, title: "SQLite", sub: ["continuous", "backups"], tone: C.ink },
  { id: "venue", x: 1440, y: 250, w: 440, h: 210, at: 380, title: "Devnet venue", sub: ["Phoenix", "order format"], file: "phoenix.svg", tone: C.green },
  { id: "keeper", x: 1440, y: 580, w: 420, h: 210, at: 450, title: "Keeper", sub: ["duty program,", "lands on chain"], tone: C.red },
  { id: "site", x: 540, y: 660, w: 400, h: 170, at: 480, title: "Dashboard", sub: ["wallet sign-in"], tone: C.blue },
];
const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));

// each wire is a list of points; it draws from `at` over `len` frames, and a dot rides it afterwards
const WIRES: { pts: Pt[]; at: number; len: number; colour: string }[] = [
  ...["sheets", "calendar", "notion", "excel", "mcp"].map((id, i) => ({ pts: [[480, byId[id].y + 60], [510, byId[id].y + 60], [510, 465], [540, 465]] as Pt[], at: 120 + i * 4, len: 34, colour: C.wire[i % 4] })),
  { pts: [[940, 465], [970, 465], [970, 330], [1000, 330]], at: 215, len: 30, colour: C.wire[0] },
  { pts: [[1190, 500], [1190, 580]], at: 300, len: 24, colour: C.wire[2] },
  { pts: [[1380, 375], [1440, 375]], at: 400, len: 26, colour: C.wire[3] },
  { pts: [[1380, 440], [1410, 440], [1410, 685], [1440, 685]], at: 470, len: 34, colour: C.wire[1] },
  { pts: [[1640, 580], [1640, 460]], at: 490, len: 24, colour: C.wire[1] },
  { pts: [[940, 745], [985, 745], [985, 450], [1000, 450]], at: 500, len: 34, colour: C.wire[2] },
];

const lengthOf = (pts: Pt[]) => pts.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
function onWire(pts: Pt[], t: number): Pt {
  let left = t * lengthOf(pts);
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (left <= d) return [pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * left) / d, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * left) / d];
    left -= d;
  }
  return pts[pts.length - 1];
}

// small drawn icons for the parts that have no logo
function Glyph({ id, tone, size }: { id: string; tone: string; size: number }) {
  const line = { fill: "none", stroke: tone, strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" style={{ flexShrink: 0 }}>
      {id === "excel" && <><rect x="3" y="3" width="26" height="26" rx="5" fill={tone} /><path d="M10 10l12 12M22 10L10 22" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></>}
      {id === "relay" && <><circle cx="16" cy="16" r="4.5" {...line} /><circle cx="5" cy="7" r="2.4" {...line} /><circle cx="27" cy="7" r="2.4" {...line} /><circle cx="16" cy="28" r="2.4" {...line} /><path d="M7 8.5l5.5 4.5M25 8.5L19.5 13M16 20.5V25.6" {...line} /></>}
      {id === "db" && <><ellipse cx="16" cy="8" rx="10" ry="4" {...line} /><path d="M6 8v16c0 2.2 4.5 4 10 4s10-1.8 10-4V8M6 16c0 2.2 4.5 4 10 4s10-1.8 10-4" {...line} /></>}
      {id === "keeper" && <><path d="M16 3l11 4v8c0 7-5 12-11 14C10 27 5 22 5 15V7z" {...line} /><path d="M11 16l4 4 7-8" {...line} /></>}
      {id === "site" && <><rect x="3" y="5" width="26" height="22" rx="4" {...line} /><path d="M3 11h26M8 8h.1M12 8h.1" {...line} /></>}
    </svg>
  );
}

function Node({ n }: { n: NodeSpec }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = spring({ frame: frame - n.at, fps, config: { damping: 14, stiffness: 140 } });
  const z = (1 - k) * 160;
  return (
    <div style={{ position: "absolute", left: n.x, top: n.y, width: n.w, height: n.h, transformStyle: "preserve-3d", transform: `translateZ(${z}px)`, opacity: Math.min(1, k * 1.6) }}>
      <Sfx name="pop" at={n.at} volume={0.4} />
      {/* the slab: a darker copy below, so the tile has a thickness */}
      <div style={{ position: "absolute", inset: 0, borderRadius: 22, background: n.tone, opacity: 0.9, transform: "translateZ(-22px)", boxShadow: "0 40px 60px -10px rgb(20 30 70 / 0.35)" }} />
      <div style={{ position: "absolute", inset: 0, borderRadius: 22, background: "#fff", border: `3px solid ${n.tone}`, display: "flex", alignItems: "center", gap: 20, padding: "0 28px" }}>
        {n.file ? <Logo file={n.file} size={n.small ? 64 : 84} /> : <Glyph id={n.id} tone={n.tone} size={n.small ? 64 : 84} />}
        <div>
          <div style={{ fontSize: n.small ? 42 : 42, whiteSpace: "nowrap", fontWeight: 600, color: C.ink, letterSpacing: "-0.02em", lineHeight: 1.1 }}>{n.title}</div>
          {n.sub && <div style={{ fontSize: 32, color: C.muted, marginTop: 6, lineHeight: 1.2, whiteSpace: "nowrap" }}>{n.sub.map((l, i) => <div key={i}>{l}</div>)}</div>}
        </div>
      </div>
    </div>
  );
}

export default function Scene() {
  const frame = useCurrentFrame();
  // the camera does not move for the first seconds: the board is built where it stays
  const tilt = 34;
  // a pointer lands just left of its tile, so its name sits in the margin and not over the box; one at a time
  const tool = (who: "Sheets" | "Calendar" | "Notion" | "Your AI", id: string): Flight => {
    const n = byId[id];
    const y = n.y + 60;
    return { who, label: true, clicks: [n.at - 2], keys: [[0, -700, y], [n.at - 26, -700, y], [n.at - 4, 10, y], [n.at + 16, 10, y], [n.at + 44, -700, y]] };
  };
  const flights: Flight[] = [
    tool("Sheets", "sheets"), tool("Calendar", "calendar"), tool("Notion", "notion"), tool("Your AI", "mcp"),
    { who: "Wallet", label: true, clicks: [492], keys: [[0, 2600, 1300], [470, 2600, 1300], [490, 700, 880], [540, 700, 880], [580, 2600, 1300]] },
  ];
  const badge = spring({ frame: frame - 545, fps: 30, config: { damping: 12, stiffness: 120 } });
  const caption = frame < 300 ? ["Worker · relay · devnet venue", 150] : frame < 520 ? ["SQLite, continuous backups", 300] : null;
  return (
    <AbsoluteFill>
      <Sphere strength={0.06} />
      <AbsoluteFill style={{ perspective: 2600, perspectiveOrigin: "50% 36%" }}>
        <div style={{ position: "absolute", inset: 0, transformStyle: "preserve-3d", transform: `translateY(-14px) rotateX(${tilt}deg) scale(0.93)` }}>
          <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
            {WIRES.map((w, i) => {
              const p = interpolate(frame, [w.at, w.at + w.len], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
              // after it is drawn, an order rides along it now and then
              const ride = ((frame - w.at - w.len + i * 17) % 90) / 70;
              const dot = p >= 1 && frame > 140 && ride >= 0 && ride <= 1 ? onWire(w.pts, ride) : null;
              return (
                <g key={i}>
                  {p > 0 && p < 0.08 && <Sfx name="whoosh" at={w.at} volume={0.25} />}
                  <polyline points={w.pts.map((q) => q.join(",")).join(" ")} fill="none" stroke={w.colour} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} />
                  {dot && <circle cx={dot[0]} cy={dot[1]} r={13} fill="#fff" stroke={w.colour} strokeWidth={5} />}
                </g>
              );
            })}
          </svg>
          {NODES.map((n) => <Node key={n.id} n={n} />)}
          <Pointers flights={flights} />
        </div>
      </AbsoluteFill>
      {caption && <Caption at={caption[1] as number}>{caption[0]}</Caption>}
      <Sfx name="chime" at={548} />
      <Sfx name="thud" at={548} volume={0.4} />
      {frame >= 540 && (
        <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 52 }}>
          <div style={{ opacity: Math.min(1, badge * 1.5), transform: `scale(${0.7 + 0.3 * badge})`, display: "flex", alignItems: "center", gap: 22, background: C.ink, color: "#fff", borderRadius: 999, padding: "20px 44px", fontSize: 52, fontWeight: 600, letterSpacing: "-0.02em", boxShadow: "0 20px 40px -10px rgb(0 0 0 / 0.4)" }}>
            <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round"><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3M14 9l2 2" /><path d="M3 21L21 3" stroke={C.red} strokeWidth="2.6" /></svg>
            No component holds your key
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
}
