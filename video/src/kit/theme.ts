// The site's look, so the videos and caltab.xavio.dev read as one thing.
import { loadFont } from "@remotion/google-fonts/Inter";
import { Easing, staticFile } from "remotion";

export const { fontFamily } = loadFont("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] });

export const FPS = 30;
export const W = 1920;
export const H = 1080;
export const s = (seconds: number) => Math.round(seconds * FPS);

export const C = {
  ink: "#252525",
  muted: "#737373",
  line: "#e5e5e5",
  paper: "#ffffff",
  soft: "#f5f5f5",
  purple: "#9951f5",
  blue: "#5ea8f3",
  green: "#1f9d4c",
  red: "#f0685c",
  orange: "#d97757",
  // the wire on the home page runs through these
  wire: ["#c86bf0", "#f0685c", "#5ea8f3", "#2fbf6b"],
  // tag tones from the landing stage
  tag: { green: "#b9f2b0", yellow: "#eff77a", purple: "#c9b8ff", pink: "#ffc1dc", blue: "#bfe0ff" },
};

// the site's own curve for every flight and arrival
export const EASE = Easing.bezier(0.45, 0.05, 0.25, 1);
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);

export const logo = (file: string) => staticFile(`logos/${file}`);
export const media = (file: string) => staticFile(`media/${file}`);

export const pane: React.CSSProperties = {
  borderRadius: 24,
  border: `1px solid ${C.line}`,
  background: C.paper,
  boxShadow: "0 18px 40px -12px rgb(20 30 70 / 0.22)",
};
