import { AbsoluteFill } from "remotion";
import { PITCH, TECH } from "../timeline";
import { Sphere } from "./Sphere";
import { C } from "./theme";

/** Stands in for a scene not built yet: its id, owner and brief over the sphere. */
export function Placeholder({ id }: { id: string }) {
  const e = [...PITCH, ...TECH].find((x) => x.id === id)!;
  return (
    <AbsoluteFill>
      <Sphere />
      <AbsoluteFill style={{ padding: 160, justifyContent: "center", gap: 24 }}>
        <div style={{ fontSize: 28, color: C.muted }}>{e.owner} · {e.seconds}s</div>
        <div style={{ fontSize: 80, fontWeight: 600, color: C.ink }}>{id}</div>
        <div style={{ fontSize: 30, color: C.ink, maxWidth: 1400, lineHeight: 1.35 }}>{e.brief}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
