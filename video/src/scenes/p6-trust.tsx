// Why you can trust it: no key in your tools, on time or paid, and a mandate you can revoke.
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Col, colX, Head } from "../kit/cols";
import { mono, clamp } from "../kit/diagram";
import { Pointers, type Flight } from "../kit/Pointers";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { C, OUT } from "../kit/theme";
import { Logo, Pop } from "../kit/ui";

const KeyIcon = ({ size = 56, colour = C.ink }: { size?: number; colour?: string }) => (
  <svg width={size} height={size} viewBox="0 0 32 32"><circle cx="9" cy="16" r="5" fill="none" stroke={colour} strokeWidth="2.4" /><path d="M14 16h14M23 16v5M27 16v4" stroke={colour} strokeWidth="2.4" strokeLinecap="round" /></svg>
);

// no key in any of the places an order passes through
function NoKey() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const places: { file?: string; label: string }[] = [{ file: "google-sheets.png", label: "Sheet" }, { file: "google-calendar.png", label: "Calendar" }, { label: "Relay" }];
  return (
    <div style={{ display: "flex", gap: 16 }}>
      {places.map((p, i) => {
        const x = spring({ frame: frame - (70 + i * 16), fps, config: { damping: 12, stiffness: 180 } });
        return (
          <div key={p.label} style={{ display: "grid", gap: 14, justifyItems: "center" }}>
            {p.file ? <Logo file={p.file} size={116} /> : (
              <svg width={116} height={116} viewBox="0 0 32 32"><circle cx="16" cy="16" r="4.5" fill="none" stroke={C.purple} strokeWidth="2.4" /><circle cx="5" cy="7" r="2.4" fill="none" stroke={C.purple} strokeWidth="2.4" /><circle cx="27" cy="7" r="2.4" fill="none" stroke={C.purple} strokeWidth="2.4" /><circle cx="16" cy="28" r="2.4" fill="none" stroke={C.purple} strokeWidth="2.4" /><path d="M7 8.5l5.5 4.5M25 8.5L19.5 13M16 20.5V25.6" stroke={C.purple} strokeWidth="2.4" strokeLinecap="round" /></svg>
            )}
            <span style={{ position: "relative", display: "grid", placeItems: "center", opacity: Math.min(1, x * 2), transform: `scale(${0.5 + 0.5 * x})` }}>
              <KeyIcon size={92} colour={C.muted} />
              <svg width={112} height={112} viewBox="0 0 32 32" style={{ position: "absolute" }}><path d="M5 27L27 5" stroke={C.red} strokeWidth="3.2" strokeLinecap="round" /></svg>
            </span>
            <Sfx name="deny" at={70 + i * 16} volume={0.3} />
          </div>
        );
      })}
    </div>
  );
}

// the keeper lands it on time, or the bond pays
function OnTime() {
  const frame = useCurrentFrame();
  const bar = interpolate(frame, [215, 255], [0, 1], { ...clamp, easing: OUT });
  return (
    <div style={{ width: 470, display: "grid", gap: 22 }}>
      <div style={{ position: "relative", height: 48, borderRadius: 24, background: C.soft }}>
        <div style={{ position: "absolute", left: "38%", width: `${30 * bar}%`, top: 0, bottom: 0, borderRadius: 24, background: C.green }} />
        <span style={{ position: "absolute", left: "38%", top: 62, fontSize: 32, color: C.muted }}>window</span>
      </div>
      <Pop at={262} sound="chime" style={{ marginTop: 40 }}>
        <span style={{ display: "inline-block", background: C.tag.green, borderRadius: 14, padding: "12px 26px", fontSize: 46, fontFamily: mono, color: C.ink }}>✓ 2JRYv2…</span>
      </Pop>
      <Pop at={330} sound="chime">
        <span style={{ display: "inline-block", background: "#ffd9d4", borderRadius: 14, padding: "12px 26px", fontSize: 46, fontFamily: mono, color: C.ink }}>paid: Dkorhr…</span>
      </Pop>
    </div>
  );
}

// a mandate: capped, expiring, and a button to stop it
function Mandate() {
  const frame = useCurrentFrame();
  const revoked = frame >= 640;
  return (
    <div style={{ width: 470, display: "grid", gap: 22 }}>
      {["capped", "named markets", "expires"].map((t, i) => (
        <Pop key={t} at={470 + i * 14} sound={null} style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg width={58} height={58} viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill={revoked ? C.line : C.green} /><path d="M9 16.5l5 5 9-10" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span style={{ fontSize: 50, fontWeight: 500, color: revoked ? C.muted : C.ink, textDecoration: revoked ? "line-through" : "none" }}>{t}</span>
        </Pop>
      ))}
      <Pop at={520} sound={null}>
        <span style={{ display: "inline-block", marginTop: 8, background: revoked ? C.ink : C.red, color: "#fff", borderRadius: 999, padding: "14px 48px", fontSize: 52, fontWeight: 600 }}>{revoked ? "Revoked" : "Revoke"}</span>
      </Pop>
      <Sfx name="thud" at={640} volume={0.5} />
    </div>
  );
}

export default function Scene() {
  const flights: Flight[] = [{ who: "Wallet", label: true, clicks: [636], keys: [[0, 2600, 1300], [590, 2600, 1300], [628, colX(2) + 330, 700], [690, colX(2) + 330, 700], [725, 2600, 1300]] }];
  return (
    <AbsoluteFill>
      <Sphere strength={0.06} />
      <Head at={4}>You stay in control</Head>
      <Col i={0} at={20} active={[20, 195]} title="No key in your tools" sub="not the sheet, the calendar or the relay" tone={C.red}><NoKey /></Col>
      <Col i={1} at={200} active={[200, 440]} title="On time, or you're paid" sub="a bonded keeper lands it, or its bond pays you" tone={C.green}><OnTime /></Col>
      <Col i={2} at={450} active={[450, 750]} title="Mandates: capped, revocable" sub="an AI trades inside your limits. Devnet." tone={C.purple}><Mandate /></Col>
      <Pointers flights={flights} />
    </AbsoluteFill>
  );
}
