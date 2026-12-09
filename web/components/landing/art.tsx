import { cn } from "@/lib/utils";

const BLOBS = {
  green: { fill: "#5ccf6a", shade: "#2f9e46", d: "M30 6C42 4 46 16 54 18s8 20-4 26-8 14-22 14S8 52 7 40 6 24 14 20 18 8 30 6z" },
  yellow: { fill: "#f4ec52", shade: "#cfc02a", d: "M32 5c9 0 8 11 15 14s14 4 13 14-12 7-15 14-4 13-13 13-9-9-16-13S3 43 4 33s11-6 14-13S23 5 32 5z" },
  purple: { fill: "#b49bfa", shade: "#8561e0", d: "M22 10c6-8 18-6 22 2 10-1 18 8 14 17 7 9 0 22-11 21-5 9-20 10-26 2-12 3-21-9-15-19-6-10 4-24 16-23z" },
  pink: { fill: "#ff8fc0", shade: "#e0568f", d: "M16 10h32c10 0 12 9 8 15 7 6 7 22-6 25-4 9-30 10-37 1C1 49-1 33 8 27 3 18 7 10 16 10z" },
};

/** A soft, glossy character with two eyes. */
export function Blob({ tone, className }: { tone: keyof typeof BLOBS; className?: string }) {
  const { fill, shade, d } = BLOBS[tone];
  return (
    <span className={cn("grid size-16 shrink-0 place-items-center rounded-full bg-white shadow-lg shadow-black/10", className)}>
      <svg viewBox="0 0 64 64" className="size-[72%] drop-shadow-md" aria-hidden>
        <radialGradient id={`blob-${tone}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.25" stopColor={fill} />
          <stop offset="1" stopColor={shade} />
        </radialGradient>
        <path d={d} fill={`url(#blob-${tone})`} />
        <circle cx="25" cy="33" r="3.6" fill="#111" />
        <circle cx="40" cy="33" r="3.6" fill="#111" />
      </svg>
    </span>
  );
}

/** The wall of a sphere seen from inside: its lines of latitude and longitude. */
export function Sphere() {
  const point = (lon: number, lat: number) => {
    const [x, y, z] = [Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)];
    // seen from a little behind the centre, which bows every line
    const k = 760 / (z + 0.55);
    return `${(720 + x * k).toFixed(1)} ${(450 + y * k).toFixed(1)}`;
  };
  const steps = Array.from({ length: 41 }, (_, i) => ((i - 20) / 20) * 1.45);
  const rings = Array.from({ length: 15 }, (_, i) => ((i - 7) / 7) * 1.3);
  const paths = [...rings.map((lon) => steps.map((lat) => point(lon, lat))), ...rings.map((lat) => steps.map((lon) => point(lon, lat)))];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg viewBox="0 0 1440 900" preserveAspectRatio="none" className="size-full text-foreground/[0.09] [mask-image:radial-gradient(ellipse_at_center,transparent_18%,#000_85%)]">
        {paths.map((p, i) => <path key={i} d={`M${p.join(" L")}`} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />)}
      </svg>
      {/* the wall turns away towards the rim */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#fff_30%,transparent_62%,rgb(94_110_160/0.16)_100%)]" />
    </div>
  );
}
