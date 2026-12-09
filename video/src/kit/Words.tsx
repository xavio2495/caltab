// Words arrive letter by letter and, at `out`, break into specks that drift off: the site's page change.
import { interpolate, random, useCurrentFrame } from "remotion";
import { Sfx } from "./Sfx";
import { C, OUT } from "./theme";

type Props = { text: string; at?: number; out?: number; size?: number; weight?: number; colour?: string; style?: React.CSSProperties; seed?: string };

export function Words({ text, at = 0, out, size = 72, weight = 600, colour = C.ink, style, seed = text }: Props) {
  const frame = useCurrentFrame();
  return (
    <span style={{ display: "inline-block", fontSize: size, fontWeight: weight, color: colour, letterSpacing: "-0.03em", lineHeight: 1.08, ...style }}>
      {out !== undefined && <Sfx name="dust" at={out} volume={0.5} />}
      {[...text].map((ch, i) => {
        const t = frame - at - i * 0.9;
        const shown = interpolate(t, [0, 12], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const gone = out === undefined ? 0 : interpolate(frame - out - random(`${seed}${i}`) * 10, [0, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        if (ch === "\n") return <br key={i} />;
        return (
          <span key={i} style={{ position: "relative", display: "inline-block", whiteSpace: "pre", transform: `translateY(${(1 - shown) * size * 0.35}px)` }}>
            <span style={{ opacity: shown * (1 - gone), filter: `blur(${(1 - shown) * 8 + gone * 3}px)` }}>{ch}</span>
            {gone > 0 && gone < 1 && ch.trim() &&
              Array.from({ length: 5 }, (_, d) => {
                const r = (k: string) => random(`${seed}${i}${d}${k}`);
                return <span key={d} style={{ position: "absolute", left: `${r("x") * 100}%`, top: `${20 + r("y") * 60}%`, width: 4, height: 4, borderRadius: 4, background: colour, opacity: 1 - gone, transform: `translate(${(r("a") - 0.3) * 140 * gone}px, ${(r("b") - 0.7) * 120 * gone}px)` }} />;
              })}
          </span>
        );
      })}
    </span>
  );
}
