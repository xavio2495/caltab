const point = (minute: number, r: number) => {
  const a = (minute / 60) * 2 * Math.PI;
  return `${(100 + r * Math.sin(a)).toFixed(2)} ${(100 - r * Math.cos(a)).toFixed(2)}`;
};

/** A clock face with an order's window marked on it. An illustration. */
export function WindowClock({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={className} role="img" aria-label="A clock with an order window from five to twenty-five past">
      <circle cx="100" cy="100" r="92" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
      <path d={`M ${point(5, 92)} A 92 92 0 0 1 ${point(25, 92)}`} fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" />
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d={`M ${point(i * 5, 74)} L ${point(i * 5, 80)}`} stroke="currentColor" strokeOpacity="0.45" strokeWidth="2" />
      ))}
      <path d={`M 100 100 L ${point(5, 66)}`} stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path d={`M 100 100 L ${point(48, 44)}`} stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <circle cx="100" cy="100" r="5" fill="currentColor" />
    </svg>
  );
}

// SOL, from worker/template/fill-rates.json: % of past times a limit this far past the mark still filled
const LEADS = ["1 min", "5 min", "15 min", "1 h", "8 h", "1 day", "3 days"];
const BANDS = [
  { band: "2%", rates: [100, 99.8, 99.4, 98.8, 88.9, 76.1, 66.9], dash: undefined, opacity: 1 },
  { band: "1%", rates: [99.9, 98.9, 95.4, 94.7, 75.4, 63.8, 59], dash: "7 5", opacity: 0.8 },
  { band: "0.5%", rates: [99, 93.8, 85, 84.2, 64.1, 56.7, 54.6], dash: "2 4", opacity: 0.65 },
];
const x = (i: number) => 44 + (i * 540) / (LEADS.length - 1);
const y = (rate: number) => 12 + ((100 - rate) / 50) * 188;

export function FillRates() {
  return (
    <div>
      <svg viewBox="0 0 600 232" className="h-auto w-full" role="img" aria-label={`Replayed SOL fill rates by time ahead: ${BANDS.map((b) => `limit ${b.band} past the mark ${b.rates[0]}% at 1 minute, ${b.rates.at(-1)}% at 3 days`).join("; ")}`}>
        {[100, 75, 50].map((rate) => (
          <g key={rate}>
            <path d={`M 44 ${y(rate)} H 584`} stroke="currentColor" strokeOpacity="0.15" />
            <text x="0" y={y(rate) + 4} fontSize="12" fill="currentColor" fillOpacity="0.6">{rate}%</text>
          </g>
        ))}
        {LEADS.map((lead, i) => (
          <text key={lead} x={x(i)} y="226" fontSize="12" textAnchor={i === LEADS.length - 1 ? "end" : "middle"} fill="currentColor" fillOpacity="0.6">{lead}</text>
        ))}
        {BANDS.map(({ band, rates, dash, opacity }) => (
          <path key={band} d={rates.map((r, i) => `${i ? "L" : "M"} ${x(i)} ${y(r)}`).join(" ")} fill="none" stroke="currentColor" strokeOpacity={opacity} strokeWidth="2.5" strokeDasharray={dash} strokeLinejoin="round" />
        ))}
      </svg>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        {BANDS.map(({ band, dash, opacity }) => (
          <li key={band} className="flex items-center gap-2">
            <svg width="28" height="4" aria-hidden className="text-foreground">
              <path d="M0 2 H28" stroke="currentColor" strokeOpacity={opacity} strokeWidth="2.5" strokeDasharray={dash} />
            </svg>
            {band} past the mark
          </li>
        ))}
      </ul>
    </div>
  );
}
