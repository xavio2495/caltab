import { Composition } from "remotion";
import { AbsoluteFill } from "remotion";
import { fontFamily, FPS, H, W } from "./kit/theme";
import { SCENES } from "./registry";
import { length, PITCH, TECH } from "./timeline";
import { Video } from "./Video";

export function Root() {
  return (
    <>
      <Composition id="Pitch" component={Video} defaultProps={{ list: PITCH, voice: "vo/pitch.wav" }} durationInFrames={length(PITCH)} fps={FPS} width={W} height={H} />
      <Composition id="Technical" component={Video} defaultProps={{ list: TECH, voice: "vo/tech.wav" }} durationInFrames={length(TECH)} fps={FPS} width={W} height={H} />
      {/* each scene alone, for stills and short previews: npx remotion still <id> --frame=N */}
      {[...PITCH, ...TECH].map((e) => (
        <Composition key={e.id} id={e.id} component={() => { const S = SCENES[e.id]; return <AbsoluteFill style={{ fontFamily }}><S /></AbsoluteFill>; }} durationInFrames={Math.round(e.seconds * FPS)} fps={FPS} width={W} height={H} />
      ))}
    </>
  );
}
