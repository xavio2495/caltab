// The architecture builds up on a tilted board: tools, worker, relay, venue, keeper and site, joined by wires an order travels on.
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, EASE, logo, OUT } from "../kit/theme";
import { Caption, Logo } from "../kit/ui";

type Pt = [number, number];
type NodeSpec = { id: string; x: number; y: number; w: number; h: number; at: number; title: string; sub?: string; file?: string; tone: string; small?: boolean };

// plane coordinates, 1920 x 1080
const NODES: NodeSpec[] = [
  { id: "sheets", x: 70, y: 130, w: 340, h: 104, at: 14, title: "Sheets", file: "google-sheets.png", tone: C.green, small: true },
  { id: "calendar", x: 70, y: 262, w: 340, h: 104, at: 30, title: "Calendar", file: "google-calendar.png", tone: "#2f7fe0", small: true },
  { id: "notion", x: 70, y: 394, w: 340, h: 104, at: 46, title: "Notion", file: "notion.svg", tone: "#111", small: true },
  { id: "excel", x: 70, y: 526, w: 340, h: 104, at: 62, title: "Excel", tone: "#1f7a46", small: true },
  { id: "mcp", x: 70, y: 658, w: 340, h: 104, at: 78, title: "Your AI · MCP", file: "claude.svg", tone: C.orange, small: true },
  { id: "worker", x: 520, y: 330, w: 420, h: 170, at: 150, title: "Worker", sub: "service account · Cloud Run", file: "google-cloud.svg", tone: "#2f7fe0" },
  { id: "relay", x: 1020, y: 250, w: 400, h: 210, at: 230, title: "Relay", sub: "checks, builds, watches fills", tone: C.purple },
  { id: "db", x: 1020, y: 540, w: 400, h: 130, at: 300, title: "SQLite", sub: "continuous backups", tone: C.ink },
  { id: "venue", x: 1500, y: 250, w: 380, h: 210, at: 380, title: "Devnet venue", sub: "Phoenix order format", file: "phoenix.svg", tone: C.green },
  { id: "keeper", x: 1500, y: 560, w: 380, h: 190, at: 450, title: "Keeper", sub: "duty program", tone: C.red },
  { id: "site", x: 520, y: 640, w: 400, h: 140, at: 480, title: "Site + dashboard", sub: "wallet sign-in", tone: C.blue },
];
const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));

// each wire is a list of points; it draws from `at` over `len` frames, and a dot rides it afterwards
const WIRES: { pts: Pt[]; at: number; len: number; colour: string }[] = [
  ...["sheets", "calendar", "notion", "excel", "mcp"].map((id, i) => ({ pts: [[410, byId[id].y + 52], [480, byId[id].y + 52], [480, 415], [560, 415]] as Pt[], at: 120 + i * 4, len: 34, colour: C.wire[i % 4] })),
  { pts: [[920, 415], [970, 415], [970, 355], [1020, 355]], at: 215, len: 30, colour: C.wire[0] },
  { pts: [[1210, 460], [1210, 540]], at: 300, len: 24, colour: C.wire[2] },
  { pts: [[1420, 355], [1500, 355]], at: 400, len: 26, colour: C.wire[3] },
  { pts: [[1420, 420], [1465, 420], [1465, 650], [1500, 650]], at: 470, len: 34, colour: C.wire[1] },
  { pts: [[1690, 560], [1690, 460]], at: 490, len: 24, colour: C.wire[1] },
  { pts: [[920, 710], [980, 710], [980, 420], [1020, 420]], at: 500, len: 34, colour: C.wire[2] },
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
      <div style={{ position: "absolute", inset: 0, borderRadius: 22, background: "#fff", border: `3px solid ${n.tone}`, display: "flex", alignItems: "center", gap: 20, padding: n.small ? "0 26px" : "0 30px" }}>
        {n.file ? <Logo file={n.file} size={n.small ? 52 : 70} /> : <Glyph id={n.id} tone={n.tone} size={n.small ? 52 : 70} />}
        <div>
          <div style={{ fontSize: n.small ? 34 : 40, whiteSpace: "nowrap", fontWeight: 600, color: C.ink, letterSpacing: "-0.02em", lineHeight: 1.1 }}>{n.title}</div>
          {n.sub && <div style={{ fontSize: 28, color: C.muted, marginTop: 6, lineHeight: 1.2 }}>{n.sub}</div>}
        </div>
      </div>
    </div>
  );
}

export default function Scene() {
  const frame = useCurrentFrame();
  const yaw = interpolate(frame, [0, 660], [-3, 2], { easing: EASE });
  const tilt = interpolate(frame, [0, 120, 660], [44, 36, 30], { easing: EASE });
  const centre = (id: string): [number, number] => [byId[id].x + byId[id].w / 2, byId[id].y + byId[id].h / 2];
  const park = [2600, -200] as const;
  const flights: Flight[] = [
    { who: "Sheets", label: true, clicks: [14], keys: [[0, 1000, -80], [10, ...centre("sheets")], [100, ...centre("sheets")], [160, 700, 420], [190, ...park]] },
    { who: "Calendar", label: true, clicks: [30], keys: [[0, 1000, -80], [26, ...centre("calendar")], [100, ...centre("calendar")], [165, 740, 440], [195, ...park]] },
    { who: "Notion", label: true, clicks: [46], keys: [[0, 1000, -80], [42, ...centre("notion")], [100, ...centre("notion")], [170, 780, 380], [200, ...park]] },
    { who: "Your AI", label: true, clicks: [78], keys: [[0, 1000, -80], [74, ...centre("mcp")], [110, ...centre("mcp")], [175, 760, 470], [205, ...park]] },
    { who: "Wallet", label: true, clicks: [492], keys: [[0, ...park], [440, ...park], [488, ...centre("site")], [560, ...centre("site")], [600, ...park]] },
  ];
  const badge = spring({ frame: frame - 545, fps: 30, config: { damping: 12, stiffness: 120 } });
  const caption = frame < 300 ? ["Worker · relay · devnet venue", 150] : frame < 520 ? ["SQLite, continuous backups", 300] : null;
  return (
    <AbsoluteFill>
      <Sphere strength={0.06} />
      <AbsoluteFill style={{ perspective: 2600, perspectiveOrigin: "50% 36%" }}>
        <div style={{ position: "absolute", inset: 0, transformStyle: "preserve-3d", transform: `translateY(-30px) rotateX(${tilt}deg) rotateZ(${yaw}deg) scale(0.9)` }}>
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
