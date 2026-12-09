import { Composition } from 'remotion';
import { ExplainerVideo, showcaseTimeline } from './ExplainerVideo';

export const RemotionRoot = () => (
  <>
    <Composition
      id="ExplainerVideo"
      component={ExplainerVideo}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={showcaseTimeline.frames}
      defaultProps={{
        timeline: showcaseTimeline,
        hasAudio: false,
        audioUrl: undefined as string | undefined,
      }}
      calculateMetadata={({ props }) => ({ durationInFrames: props.timeline.frames })}
    />
  </>
);
