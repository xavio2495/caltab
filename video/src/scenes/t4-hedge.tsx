// t4-hedge: =HEDGE() moves the model's driver, reads the result, restores the cell, sizes the offsetting perp from the order book (15 s).
// Numbers are the sample model in the README: 40 SOL held, 2,500 USDC, driver sol_price 58.69, one tick places the sell.
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Pointers } from "../kit/Pointers";
import { Sfx, Typing } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { Words } from "../kit/Words";
import { Heading, ramp, Seg } from "../kit/stage";
import { Pop, Shot, Tag } from "../kit/ui";
import { C, pane } from "../kit/theme";

const FORMULA = '=HEDGE("sol_price")';

function Model() {
  const f = useCurrentFrame();
  const n = Math.floor(Math.max(0, f - 22) / 1.2);
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: 96, textAlign: "center" }}>
        <span style={{ display: "inline-block", fontFamily: "ui-monospace, monospace", fontSize: 76, fontWeight: 600, background: "#0b1020", color: "#e9e4ff", borderRadius: 18, padding: "10px 34px", minWidth: 760, textAlign: "left" }}>
          {FORMULA.slice(0, n)}<span style={{ opacity: f % 16 < 8 ? 1 : 0 }}>|</span>
        </span>
      </div>
      <Typing at={22} letters={FORMULA.length} every={1.2} />
      <Pop at={4} style={{ position: "absolute", left: 110, top: 330, opacity: 1 - ramp(f, 96, 110) }}>
        <Shot file="model-hedge.png" part={[0, 0, 0.43, 1]} width={1700} push={0.03} dur={100} />
      </Pop>
      <div style={{ position: "absolute", left: 110, top: 330, opacity: ramp(f, 100, 118) }}>
        <Shot file="model-hedge.png" part={[0.538, 0, 1, 1]} width={1700} push={0.03} dur={60} at={100} />
      </div>
      <Sfx name="pop" at={100} volume={0.4} />
      <Pointers flights={[{ who: "Sheets", label: true, keys: [[10, 300, 900], [60, 900, 700], [150, 1200, 760]] }]} />
    </>
  );
}

const Cell = ({ name, value, hot, note }: { name: string; value: string; hot?: boolean; note?: string }) => (
  <div style={{ ...pane, width: 440, padding: "26px 32px", borderColor: hot ? C.purple : C.line, borderWidth: hot ? 3 : 1, boxShadow: hot ? "0 0 0 8px rgb(153 81 245 / 0.15)" : pane.boxShadow }}>
    <div style={{ fontSize: 28, color: C.muted }}>{name}</div>
    <div style={{ fontSize: 76, fontWeight: 700, letterSpacing: "-0.03em" }}>{value}</div>
    <div style={{ fontSize: 28, color: C.purple, height: 34 }}>{note}</div>
  </div>
);
function MoveReadRestore() {
  const f = useCurrentFrame();
  // 0-50 the driver moves, 50-100 the result is read, 100-150 the cell is restored
  const phase = f < 50 ? 0 : f < 100 ? 1 : 2;
  const price = phase === 1 ? "59.69" : "58.69";
  const treasury = phase === 1 ? "4,887.6" : "4,847.6";
  return (
    <>
      <Heading text="Move · read · restore" at={2} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 350, display: "flex", justifyContent: "center", gap: 56, zoom: 1.2 }}>
        <Cell name="sol_price (driver)" value={price} hot={phase !== 1 || f < 60} note={phase === 0 ? "bump +1 …" : phase === 2 ? "restored ✓" : "moved +1"} />
        <Cell name="treasury (target)" value={treasury} hot={phase === 1} note={phase === 1 ? "read: +40 per $1" : ""} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 760, display: "flex", justifyContent: "center", gap: 40, fontSize: 40, fontWeight: 600 }}>
        {["Move", "Read", "Restore"].map((t, i) => (
          <span key={t} style={{ borderRadius: 99, padding: "10px 34px", background: i === phase ? C.ink : "#fff", color: i === phase ? "#fff" : C.muted, border: `1px solid ${C.line}` }}>{t}</span>
        ))}
      </div>
      <Sfx name="click" at={4} />
      <Sfx name="pop" at={50} volume={0.4} />
      <Sfx name="chime" at={100} volume={0.5} />
    </>
  );
}

function Place() {
  const f = useCurrentFrame();
  const placed = f >= 70;
  return (
    <>
      <Heading text="Sized from the live order book" at={2} size={60} />
      <Pop at={8} style={{ position: "absolute", left: 240, top: 330 }}>
        <div style={{ ...pane, width: 1200, padding: "34px 44px", display: "flex", alignItems: "center", gap: 36, zoom: 1.2 }}>
          <Tag tone="pink" size={40}>sell</Tag>
          <div style={{ fontSize: 72, fontWeight: 700, letterSpacing: "-0.03em" }}>40 SOL</div>
          <div style={{ fontSize: 34, lineHeight: 1.35, color: C.muted }}>notional $2,401.39<br />average fill 60.03<br />residual swing 0.00</div>
          <span style={{ marginLeft: "auto", borderRadius: 14, padding: "16px 36px", fontSize: 38, fontWeight: 700, background: placed ? C.green : C.ink, color: "#fff" }}>{placed ? "placed ✓" : "tick"}</span>
        </div>
      </Pop>
      <div style={{ position: "absolute", left: 0, right: 0, top: 700, textAlign: "center", opacity: ramp(f, 76, 96) }}>
        <Words text="One tick places it" at={80} size={84} />
      </div>
      <Sfx name="click" at={64} />
      <Sfx name="chime" at={72} volume={0.55} />
      <Pointers flights={[{ who: "Sheets", label: true, keys: [[10, 700, 900], [50, 1560, 520], [64, 1570, 528], [120, 1570, 528]], clicks: [64] }]} />
    </>
  );
}

export default function Scene() {
  return (
    <AbsoluteFill style={{ fontFamily: "Inter, sans-serif" }}>
      <Sphere strength={0.06} />
      <Seg a={0} b={160}><Model /></Seg>
      <Seg a={150} b={310}><MoveReadRestore /></Seg>
      <Seg a={300} b={450}><Place /></Seg>
    </AbsoluteFill>
  );
}
