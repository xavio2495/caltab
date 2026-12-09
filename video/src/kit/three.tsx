// Small pieces for the 3D scenes: a texture that Remotion waits for, a rounded pane, a lit wire that draws itself.
import { useLoader } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";

// An SVG without its own width and height cannot be drawn into a WebGL texture as it is: give it a size and rasterise it.
class LogoLoader extends THREE.Loader<THREE.Texture, string> {
  load(url: string, onLoad: (t: THREE.Texture) => void, _progress?: unknown, onError?: (e: unknown) => void) {
    const done = (image: CanvasImageSource) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 512;
      canvas.getContext("2d")!.drawImage(image, 0, 0, 512, 512);
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      onLoad(t);
    };
    const image = new Image();
    image.onerror = (e) => onError?.(e);
    if (!url.endsWith(".svg")) {
      image.onload = () => done(image);
      image.src = url;
      return;
    }
    fetch(url).then((r) => r.text()).then((svg) => {
      image.onload = () => done(image);
      image.src = URL.createObjectURL(new Blob([svg.replace("<svg ", '<svg width="512" height="512" ')], { type: "image/svg+xml" }));
    }, (e) => onError?.(e));
  }
}

/** A texture from `url`; R3F suspends until it is there, and the canvas holds the render while it does. */
export function useTexture(url: string) {
  return useLoader(LogoLoader, url);
}

export function roundedRect(w: number, h: number, r: number) {
  const shape = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r); shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h); shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

/** A white rounded pane with a coloured rim and a logo, facing the camera's side. */
export function Pane({ logo, colour, size = [1.9, 1.3], scale = 1, opacity = 1 }: { logo: string; colour: string; size?: [number, number]; scale?: number; opacity?: number }) {
  const tex = useTexture(logo);
  const shape = useMemo(() => roundedRect(size[0], size[1], 0.18), [size]);
  const rim = useMemo(() => new THREE.EdgesGeometry(new THREE.ShapeGeometry(roundedRect(size[0], size[1], 0.18), 16)), [size]);
  return (
    <group scale={scale}>
      <mesh position={[0.05, -0.05, -0.04]}>
        <shapeGeometry args={[shape, 16]} />
        <meshBasicMaterial color="#9aa6c8" transparent opacity={0.22 * opacity} />
      </mesh>
      <mesh>
        <shapeGeometry args={[shape, 16]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={opacity} />
      </mesh>
      <lineSegments geometry={rim}><lineBasicMaterial color={colour} transparent opacity={opacity} /></lineSegments>
      <mesh position={[0, 0, 0.01]}>
        <planeGeometry args={[size[1] * 0.58, size[1] * 0.58]} />
        <meshBasicMaterial map={tex} transparent opacity={opacity} />
      </mesh>
    </group>
  );
}

/** A tube along `points` of which only the first `progress` (0..1) is drawn. */
export function Wire({ points, progress, colour, radius = 0.035 }: { points: THREE.Vector3[]; progress: number; colour: string; radius?: number }) {
  const curve = useMemo(() => new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.4), [points]);
  const geometry = useMemo(() => new THREE.TubeGeometry(curve, 160, radius, 8, false), [curve, radius]);
  geometry.setDrawRange(0, Math.floor((geometry.index!.count * Math.max(0, Math.min(1, progress))) / 3) * 3);
  return <mesh geometry={geometry}><meshBasicMaterial color={colour} /></mesh>;
}

export const along = (points: THREE.Vector3[], t: number) => new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.4).getPointAt(Math.max(0, Math.min(1, t)));
