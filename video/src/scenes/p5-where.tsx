// p5-where: the same order in the tools people already use, as fast cuts of real screenshots (25 s).
// Sheets live cells, =HEDGE from the model, Calendar events that answer FILLED, Notion in words, an AI drafting through MCP, Excel.
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from "remotion";
import { Pointers } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { Heading, ramp, Seg } from "../kit/stage";
import { Logo, Pop, Tag } from "../kit/ui";
import { C, media, pane } from "../kit/theme";

const SIZE: Record<string, [number, number]> = {
  "sheets.png": [3284, 2648], "model-hedge.png": [3284, 354], "calendar.png": [1400, 400], "notion.png": [1030, 544], "ai-agent.png": [3720, 1760],
};

/** A region of a real screenshot, [x0,y0,x1,y1] as fractions of its width and height, shown `width` px wide with a slow push-in. */
function Crop({ file, box, width, push = 0.05, dur = 120, style }: { file: string; box: [number, number, number, number]; width: number; push?: number; dur?: number; style?: React.CSSProperties }) {
  const f = useCurrentFrame();
  const [W, H] = SIZE[file];
  const [x0, y0, x1, y1] = box;
  const imgW = width / (x1 - x0);
  const imgH = (imgW * H) / W;
  const z = 1 + interpolate(f, [0, dur], [0, push], { extrapolateRight: "clamp" });
  return (
    <div style={{ width, height: (y1 - y0) * imgH, overflow: "hidden", borderRadius: 20, border: `1px solid ${C.line}`, boxShadow: "0 30px 60px -20px rgb(20 30 70 / 0.35)", background: "#000", ...style }}>
      <div style={{ transform: `scale(${z})`, transformOrigin: "50% 40%", width: "100%", height: "100%", overflow: "hidden" }}>
        <Img src={media(file)} style={{ width: imgW, maxWidth: "none", marginLeft: -x0 * imgW, marginTop: -y0 * imgH, display: "block" }} />
      </div>
    </div>
  );
}
const Label = ({ at = 14, children }: { at?: number; children: React.ReactNode }) => <Pop at={at} style={{ position: "absolute", left: 0, right: 0, bottom: 90, display: "flex", justifyContent: "center" }}><Tag tone="yellow" size={36}>{children}</Tag></Pop>;

function SheetsLive() {
  return (
    <>
      <Heading text="Live prices, funding, positions" at={2} />
      <Pop at={6} style={{ position: "absolute", left: 90, top: 400 }}><Crop file="sheets.png" box={[0, 0.372, 0.36, 0.492]} width={1100} /></Pop>
      <Pop at={14} style={{ position: "absolute", left: 1250, top: 360 }}><Crop file="sheets.png" box={[0.405, 0.372, 0.68, 0.58]} width={580} /></Pop>
      <Label>in your cells, from the live book</Label>
      <Pointers flights={[{ who: "Sheets", label: true, keys: [[0, 300, 900], [40, 700, 700], [100, 760, 740]] }]} />
    </>
  );
}
function Hedge() {
  return (
    <>
      <Heading text="=HEDGE() from your model" at={2} />
      <Pop at={6} style={{ position: "absolute", left: 310, top: 250 }}><Crop file="model-hedge.png" box={[0, 0, 0.43, 1]} width={1300} push={0.03} /></Pop>
      <Pop at={22} style={{ position: "absolute", left: 310, top: 610 }}><Crop file="model-hedge.png" box={[0.538, 0, 1, 1]} width={1300} push={0.03} /></Pop>
      <Pointers flights={[{ who: "Sheets", label: true, keys: [[0, 300, 900], [50, 1560, 760], [110, 1640, 800]] }]} />
    </>
  );
}
function Calendar() {
  return (
    <>
      <Heading text="An event is an order" at={2} />
      <Pop at={6} style={{ position: "absolute", left: 210, top: 330 }}><Crop file="calendar.png" box={[0.2, 0, 1, 1]} width={1500} push={0.04} /></Pop>
      <Label>and it answers back: FILLED</Label>
      <Pointers flights={[{ who: "Calendar", label: true, keys: [[0, 300, 900], [50, 700, 480], [90, 720, 480]], clicks: [60] }]} />
    </>
  );
}
function NotionOrder() {
  return (
    <>
      <Heading text="In Notion, orders in words" at={2} />
      <Pop at={6} style={{ position: "absolute", left: 220, top: 260 }}><Crop file="notion.png" box={[0.25, 0.2, 1, 0.96]} width={1480} push={0.03} /></Pop>
      <Pointers flights={[{ who: "Notion", label: true, keys: [[0, 300, 900], [50, 600, 520], [100, 640, 540]] }]} />
    </>
  );
}
function Ai() {
  return (
    <>
      <Heading text="Your AI drafts. You sign." at={2} />
      <Pop at={6} style={{ position: "absolute", left: 120, top: 250 }}><Crop file="ai-agent.png" box={[0.027, 0.08, 0.329, 0.5]} width={1000} push={0.03} /></Pop>
      <Pop at={18} style={{ position: "absolute", left: 1220, top: 380, width: 600 }}>
        <Tag tone="purple" size={44}>draft_order</Tag>
        <div style={{ fontSize: 56, fontWeight: 600, lineHeight: 1.15, marginTop: 26, letterSpacing: "-0.02em" }}>Pending until you sign in your wallet.</div>
      </Pop>
      <Label at={30}>through MCP, inside caps, no key</Label>
    </>
  );
}
const ROWS: [string, string][] = [["SOL mark", '=CALTAB.PERP_PRICE("SOL")'], ["SOL funding", '=CALTAB.FUNDING("SOL")'], ["Hedge units", '=CALTAB.HEDGE("sol_price")']];
const VALUES = ["60.02", "0.00126", "-40"];
function Excel() {
  const f = useCurrentFrame();
  return (
    <>
      <Heading text="Excel works too" at={2} />
      <Pop at={6} style={{ position: "absolute", left: 300, top: 320 }}>
        <div style={{ ...pane, width: 1320, padding: 0, overflow: "hidden", borderRadius: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, background: "#1d6f42", color: "#fff", padding: "16px 28px", fontSize: 32, fontWeight: 600 }}>
            <span style={{ background: "#fff", color: "#1d6f42", borderRadius: 8, padding: "0 12px", fontWeight: 800 }}>X</span>Excel · Caltab functions
          </div>
          {ROWS.map(([name, formula], i) => {
            const at = 24 + i * 16;
            return (
              <div key={name} style={{ display: "flex", fontSize: 40, borderBottom: `1px solid ${C.line}`, opacity: ramp(f, at, at + 8) }}>
                <Sfx name="pop" at={at} volume={0.35} />
                <div style={{ width: 340, padding: "22px 28px", background: C.soft, fontWeight: 600 }}>{name}</div>
                <div style={{ flex: 1, padding: "22px 28px", fontFamily: "ui-monospace, monospace", color: C.muted }}>{formula}</div>
                <div style={{ width: 220, padding: "22px 28px", textAlign: "right", fontWeight: 700 }}>{VALUES[i]}</div>
              </div>
            );
          })}
        </div>
      </Pop>
      <Pop at={60} style={{ position: "absolute", left: 0, right: 0, top: 760, display: "flex", justifyContent: "center", gap: 20 }}><Logo file="phoenix.svg" size={56} /><Tag tone="green" size={40}>same functions, same relay</Tag></Pop>
    </>
  );
}

export default function Scene() {
  return (
    <AbsoluteFill style={{ fontFamily: "Inter, sans-serif" }}>
      <Sphere strength={0.06} />
      <Seg a={0} b={130}><SheetsLive /></Seg>
      <Seg a={120} b={250}><Hedge /></Seg>
      <Seg a={240} b={400}><Calendar /></Seg>
      <Seg a={390} b={520}><NotionOrder /></Seg>
      <Seg a={510} b={640}><Ai /></Seg>
      <Seg a={630} b={750}><Excel /></Seg>
    </AbsoluteFill>
  );
}
