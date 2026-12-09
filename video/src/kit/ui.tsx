// Small pieces from the site: the blob characters, tags, logos, tiles, a framed screenshot and a lower caption.
import { Img, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Sfx, type Sound } from "./Sfx";
import { C, logo, media, OUT, pane } from "./theme";

const BLOBS = {
  green: { fill: "#5ccf6a", shade: "#2f9e46", d: "M30 6C42 4 46 16 54 18s8 20-4 26-8 14-22 14S8 52 7 40 6 24 14 20 18 8 30 6z" },
  yellow: { fill: "#f4ec52", shade: "#cfc02a", d: "M32 5c9 0 8 11 15 14s14 4 13 14-12 7-15 14-4 13-13 13-9-9-16-13S3 43 4 33s11-6 14-13S23 5 32 5z" },
  purple: { fill: "#b49bfa", shade: "#8561e0", d: "M22 10c6-8 18-6 22 2 10-1 18 8 14 17 7 9 0 22-11 21-5 9-20 10-26 2-12 3-21-9-15-19-6-10 4-24 16-23z" },
  pink: { fill: "#ff8fc0", shade: "#e0568f", d: "M16 10h32c10 0 12 9 8 15 7 6 7 22-6 25-4 9-30 10-37 1C1 49-1 33 8 27 3 18 7 10 16 10z" },
};
export type Tone = keyof typeof BLOBS;

/** A soft, glossy character with two eyes. `blink` frames close its eyes briefly. */
export function Blob({ tone, size = 64, blink = [] as number[] }: { tone: Tone; size?: number; blink?: number[] }) {
  const frame = useCurrentFrame();
  const { fill, shade, d } = BLOBS[tone];
  const shut = blink.some((b) => frame >= b && frame < b + 4) ? 0.15 : 1;
  return (
    <span style={{ display: "grid", placeItems: "center", width: size, height: size, borderRadius: 999, background: "#fff", boxShadow: "0 10px 15px -3px rgb(0 0 0 / 0.1)", flexShrink: 0 }}>
      <svg viewBox="0 0 64 64" style={{ width: "72%", height: "72%" }}>
        <radialGradient id={`blob-${tone}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.25" stopColor={fill} />
          <stop offset="1" stopColor={shade} />
        </radialGradient>
        <path d={d} fill={`url(#blob-${tone})`} />
        <ellipse cx="25" cy="33" rx="3.6" ry={3.6 * shut} fill="#111" />
        <ellipse cx="40" cy="33" rx="3.6" ry={3.6 * shut} fill="#111" />
      </svg>
    </span>
  );
}

export const Tag = ({ tone, children, size = 22 }: { tone: keyof typeof C.tag; children: React.ReactNode; size?: number }) => (
  <span style={{ background: C.tag[tone], borderRadius: 8, padding: "4px 14px", fontSize: size, whiteSpace: "nowrap", color: C.ink }}>{children}</span>
);

export const Logo = ({ file, size = 40 }: { file: string; size?: number }) => <Img src={logo(file)} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />;

/** Pops in with a spring at `at`, like the tiles the pointers set down. */
export function Pop({ at = 0, children, style, sound = "pop" }: { at?: number; children: React.ReactNode; style?: React.CSSProperties; sound?: Sound | null }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = spring({ frame: frame - at, fps, config: { damping: 14, stiffness: 160 } });
  return (
    <div style={{ opacity: Math.min(1, k * 1.5), transform: `scale(${0.6 + 0.4 * k})`, ...style }}>
      {sound && <Sfx name={sound} at={at} volume={0.45} />}
      {children}
    </div>
  );
}

export const Card = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => <div style={{ ...pane, padding: 28, ...style }}>{children}</div>;

/** A real screenshot from web/public/media in a rounded frame, slowly pushed in (Ken Burns). `part` crops [x0,y0,x1,y1] in 0..1.
 * shortcut: y0 is taken as a fraction of the image width and y1 is ignored (height follows the image); for exact crops of non-square images use the Crop in scenes/p5-where.tsx. */
export function Shot({ file, width, part = [0, 0, 1, 1], push = 0.06, at = 0, dur = 150, style }: { file: string; width: number; part?: number[]; push?: number; at?: number; dur?: number; style?: React.CSSProperties }) {
  const frame = useCurrentFrame();
  const z = 1 + interpolate(frame - at, [0, dur], [0, push], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const [x0, y0, x1, y1] = part;
  return (
    <div style={{ width, overflow: "hidden", borderRadius: 20, border: `1px solid ${C.line}`, boxShadow: "0 30px 60px -20px rgb(20 30 70 / 0.35)", ...style }}>
      <div style={{ transform: `scale(${z})`, transformOrigin: "50% 40%" }}>
        <div style={{ width: `${100 / (x1 - x0)}%`, marginLeft: `${(-100 * x0) / (x1 - x0)}%`, marginTop: `${(-100 * y0) / (x1 - x0)}%` }}>
          <Img src={media(file)} style={{ width: "100%", display: "block" }} />
        </div>
      </div>
    </div>
  );
}

/** A short line at the foot of the frame: what the viewer is looking at. */
export function Caption({ at = 0, children }: { at?: number; children: React.ReactNode }) {
  const frame = useCurrentFrame();
  const k = interpolate(frame - at, [0, 14], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 64, display: "flex", justifyContent: "center", opacity: k, transform: `translateY(${(1 - k) * 20}px)` }}>
      <span style={{ background: C.ink, color: "#fff", borderRadius: 999, padding: "10px 24px", fontSize: 26, fontWeight: 500 }}>{children}</span>
    </div>
  );
}

/** Scene heading at the top left, small, as on the slides. */
export const Kicker = ({ children }: { children: React.ReactNode }) => (
  <div style={{ position: "absolute", left: 96, top: 72, fontSize: 24, fontWeight: 500, color: C.muted, letterSpacing: "0.02em" }}>{children}</div>
);
