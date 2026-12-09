// A 3D cold open: the tools float around the sphere, one order travels as a lit wire from a row to a Solana block.
import { ThreeCanvas } from "@remotion/three";
import { useMemo } from "react";
import * as THREE from "three";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Sfx } from "../kit/Sfx";
import { Sphere } from "../kit/Sphere";
import { along, Pane, useTexture, Wire } from "../kit/three";
import { EASE, H, logo, OUT, W } from "../kit/theme";
import { Words } from "../kit/Words";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// Sheets, Calendar, Notion, Your AI, Wallet, in the colours of the site's pointers
const PANES = [
  { file: "google-sheets.png", colour: "#1f9d4c", at: v(-3.5, 1.2, 0.6), delay: 6 },
  { file: "google-calendar.png", colour: "#2f7fe0", at: v(-3.4, -1.3, 0.9), delay: 12 },
  { file: "notion.svg", colour: "#111111", at: v(-1.6, 2.5, -1.4), delay: 18 },
  { file: "claude.svg", colour: "#d97757", at: v(1.0, 2.6, -1.0), delay: 24 },
  { file: "phantom.png", colour: "#9951f5", at: v(2.3, -1.5, 0.6), delay: 30 },
];
const RELAY = v(0, 0.1, 0);
const BLOCK = v(4.6, 0.2, -0.6);
const PATH = [PANES[0].at, v(-1.7, 0.8, 0.4), RELAY, v(1.2, -0.9, 0.5), PANES[4].at, v(3.4, -0.3, 0.1), v(4.3, 0.2, -0.4)];

function Block({ pulse }: { pulse: number }) {
  const tex = useTexture(logo("solana.svg"));
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(1.5, 1.5, 1.5)), []);
  return (
    <group position={BLOCK} scale={1 + pulse * 0.18} rotation={[0.3, 0.5, 0]}>
      {/* it lights up purple when the order lands */}
      <mesh scale={1.12}><boxGeometry args={[1.5, 1.5, 1.5]} /><meshBasicMaterial color="#9951f5" transparent opacity={pulse * 0.45} side={THREE.BackSide} depthWrite={false} /></mesh>
      <mesh><boxGeometry args={[1.5, 1.5, 1.5]} /><meshBasicMaterial color={new THREE.Color("#ffffff").lerp(new THREE.Color("#d2b8ff"), Math.min(1, pulse * 1.2))} /></mesh>
      <lineSegments geometry={edges}><lineBasicMaterial color={pulse > 0.05 ? "#9951f5" : "#252525"} /></lineSegments>
      <mesh position={[0, 0, 0.76]}><planeGeometry args={[0.95, 0.95]} /><meshBasicMaterial map={tex} transparent /></mesh>
    </group>
  );
}

function World() {
  const frame = useCurrentFrame();
  const draw = interpolate(frame, [70, 168], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pulse = interpolate(frame, [168, 178, 215], [0, 1, 0.35], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const packet = along(PATH, draw);
  const orbit = Math.sin(frame / 90) * 0.35;
  const relay = useMemo(() => new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.62, 1)), []);
  return (
    <group rotation={[0, orbit, 0]}>
      {PANES.map((p, i) => {
        const k = interpolate(frame - p.delay, [0, 26], [0, 1], { easing: OUT, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <group key={i} position={[p.at.x, p.at.y + Math.sin((frame + i * 20) / 28) * 0.08, p.at.z]} rotation={[0, -p.at.x * 0.09, 0]}>
            <Pane logo={logo(p.file)} colour={p.colour} scale={0.5 + 0.5 * k} opacity={k} />
          </group>
        );
      })}
      <group position={RELAY} rotation={[frame * 0.01, frame * 0.014, 0]}>
        <mesh><icosahedronGeometry args={[0.6, 1]} /><meshBasicMaterial color="#ffffff" /></mesh>
        <lineSegments geometry={relay}><lineBasicMaterial color="#252525" /></lineSegments>
      </group>
      <Wire points={PATH} progress={draw} colour="#c86bf0" />
      {draw > 0 && draw < 1 && (
        <group position={packet}>
          <mesh><sphereGeometry args={[0.09, 20, 20]} /><meshBasicMaterial color="#ffffff" /></mesh>
          <mesh><sphereGeometry args={[0.22, 20, 20]} /><meshBasicMaterial color="#f0685c" transparent opacity={0.35} /></mesh>
        </group>
      )}
      <Block pulse={pulse} />
    </group>
  );
}

export default function Scene() {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Sphere strength={0.07} />
      <Sfx name="whoosh" at={6} />
      <Sfx name="rise" at={70} volume={0.4} />
      <Sfx name="chime" at={170} />
      <Sfx name="thud" at={171} volume={0.5} />
      <ThreeCanvas width={W} height={H} camera={{ position: [0.3 + Math.sin(frame / 120) * 0.6, 0.6, 10.5], fov: 38, near: 0.1, far: 60 }} gl={{ alpha: true, antialias: true, toneMapping: THREE.NoToneMapping }} style={{ position: "absolute" }}>
        <World />
      </ThreeCanvas>
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 96 }}>
        <Words text="One order, end to end" at={20} size={84} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
