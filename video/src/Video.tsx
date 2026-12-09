// A whole video from its timeline: scenes in order, joined by the site's kinds of change.
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { fontFamily } from "./kit/theme";
import { SCENES } from "./registry";
import { type Entry, TRANSITION } from "./timeline";

// one presentation type for all three, so a scene can ask for any of them
const CUTS = { fade: fade(), slide: slide({ direction: "from-right" }), wipe: wipe({ direction: "from-left" }) } as unknown as Record<"fade" | "slide" | "wipe", ReturnType<typeof fade>>;

// the voice starts this long after its scene does, once the cut has settled
const LEAD = 9;

/** Each scene's slice of the recorded voice-over, placed where the scene starts, so the pictures keep their own timing. */
function Voice({ list, file }: { list: Entry[]; file: string }) {
  let at = 0;
  return (
    <>
      {list.map((e, i) => {
        const start = at;
        at += Math.round(e.seconds * 30) - TRANSITION;
        if (!e.vo) return null;
        const [from, to] = e.vo.map((sec) => Math.round(sec * 30));
        return (
          <Sequence key={e.id} from={i === 0 ? 0 : start + LEAD} durationInFrames={to - from} layout="none">
            <Audio src={staticFile(file)} trimBefore={from} trimAfter={to} />
          </Sequence>
        );
      })}
    </>
  );
}

export function Video({ list, voice }: { list: Entry[]; voice?: string }) {
  return (
    <AbsoluteFill style={{ fontFamily, background: "#fff" }}>
      {voice && <Voice list={list} file={voice} />}
      <TransitionSeries>
        {list.flatMap((e, i) => {
          const Scene = SCENES[e.id];
          const parts = [
            <TransitionSeries.Sequence key={e.id} durationInFrames={Math.round(e.seconds * 30)}>
              <Scene />
            </TransitionSeries.Sequence>,
          ];
          const next = list[i + 1];
          // a scene that ends with its own dust or morph asks for no cut ("none"): a hard join, no overlap
          if (next && e.cut !== "none") parts.push(<TransitionSeries.Transition key={`${e.id}>`} presentation={CUTS[e.cut === "slide" || e.cut === "wipe" ? e.cut : "fade"]} timing={linearTiming({ durationInFrames: TRANSITION })} />);
          return parts;
        })}
      </TransitionSeries>
    </AbsoluteFill>
  );
}
