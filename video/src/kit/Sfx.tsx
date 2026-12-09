// Sound effects made in-house with ffmpeg (public/sfx); no music in these videos.
import { Audio, Sequence, staticFile } from "remotion";

export type Sound = "click" | "pop" | "whoosh" | "dust" | "type" | "chime" | "deny" | "rise" | "thud";

// effects sit under the voice-over, so every one plays at this share of its own volume
const UNDER_VOICE = 0.55;

/** Plays `name` at frame `at` of the scene. */
export const Sfx = ({ name, at, volume = 0.6 }: { name: Sound; at: number; volume?: number }) => (
  <Sequence from={Math.max(0, Math.round(at))} durationInFrames={30} layout="none">
    <Audio src={staticFile(`sfx/${name}.wav`)} volume={volume * UNDER_VOICE} />
  </Sequence>
);

/** One key tick per letter while text types out from `at`, `every` frames apart. */
export const Typing = ({ at, letters, every = 2 }: { at: number; letters: number; every?: number }) => (
  <>{Array.from({ length: letters }, (_, i) => <Sfx key={i} name="type" at={at + i * every} volume={0.35} />)}</>
);
