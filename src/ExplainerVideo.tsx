import {AbsoluteFill, Html5Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {CompiledScene, Timeline} from './pipeline/lesson';
import {BarChartScene, LineTrendScene, StatCalloutScene} from './scenes/Charts';
import {ComparisonScene, HeadlineHookScene, ProcessFlowScene} from './scenes/Layouts';
import {SkitHookScene} from './scenes/SkitScene';
import {FONT_MONO, FONT_SANS, PALETTES} from './scenes/theme';

export const showcaseTimeline: Timeline = {
  kicker: 'RETAIL ECONOMICS',
  theme: 'dark',
  frames: 750,
  words: [
    // s1: 0.0s - 3.9s (frames 0..119)
    {segment: 's1', index: 0, text: 'Did', start: 0.0, end: 0.3},
    {segment: 's1', index: 1, text: 'you', start: 0.3, end: 0.55},
    {segment: 's1', index: 2, text: 'know', start: 0.55, end: 0.85},
    {segment: 's1', index: 3, text: 'Costco', start: 0.85, end: 1.3},
    {segment: 's1', index: 4, text: 'barely', start: 1.3, end: 1.75},
    {segment: 's1', index: 5, text: 'makes', start: 1.75, end: 2.1},
    {segment: 's1', index: 6, text: 'any', start: 2.1, end: 2.35},
    {segment: 's1', index: 7, text: 'profit', start: 2.35, end: 2.8},
    {segment: 's1', index: 8, text: 'selling', start: 2.8, end: 3.3},
    {segment: 's1', index: 9, text: 'groceries?', start: 3.3, end: 3.9},
    // s2: 4.0s - 8.1s (frames 120..245)
    {segment: 's2', index: 0, text: 'Instead,', start: 4.0, end: 4.45},
    {segment: 's2', index: 1, text: 'annual', start: 4.45, end: 4.8},
    {segment: 's2', index: 2, text: 'membership', start: 4.8, end: 5.35},
    {segment: 's2', index: 3, text: 'fees', start: 5.35, end: 5.7},
    {segment: 's2', index: 4, text: 'bring', start: 5.7, end: 6.0},
    {segment: 's2', index: 5, text: 'in', start: 6.0, end: 6.2},
    {segment: 's2', index: 6, text: '4.8', start: 6.2, end: 6.55},
    {segment: 's2', index: 7, text: 'billion', start: 6.55, end: 6.95},
    {segment: 's2', index: 8, text: 'dollars', start: 6.95, end: 7.3},
    {segment: 's2', index: 9, text: 'of', start: 7.3, end: 7.45},
    {segment: 's2', index: 10, text: 'pure', start: 7.45, end: 7.75},
    {segment: 's2', index: 11, text: 'profit.', start: 7.75, end: 8.1},
    // s3: 8.2s - 12.4s (frames 246..374)
    {segment: 's3', index: 0, text: 'Costco', start: 8.2, end: 8.6},
    {segment: 's3', index: 1, text: 'strictly', start: 8.6, end: 9.05},
    {segment: 's3', index: 2, text: 'caps', start: 9.05, end: 9.4},
    {segment: 's3', index: 3, text: 'store', start: 9.4, end: 9.75},
    {segment: 's3', index: 4, text: 'markups', start: 9.75, end: 10.15},
    {segment: 's3', index: 5, text: 'at', start: 10.15, end: 10.3},
    {segment: 's3', index: 6, text: 'fourteen', start: 10.3, end: 10.75},
    {segment: 's3', index: 7, text: 'percent,', start: 10.75, end: 11.15},
    {segment: 's3', index: 8, text: 'far', start: 11.15, end: 11.4},
    {segment: 's3', index: 9, text: 'below', start: 11.4, end: 11.7},
    {segment: 's3', index: 10, text: 'retail', start: 11.7, end: 12.05},
    {segment: 's3', index: 11, text: 'rivals.', start: 12.05, end: 12.4},
    // s4: 12.5s - 16.7s (frames 375..503)
    {segment: 's4', index: 0, text: 'Because', start: 12.5, end: 12.9},
    {segment: 's4', index: 1, text: 'shoppers', start: 12.9, end: 13.35},
    {segment: 's4', index: 2, text: 'save', start: 13.35, end: 13.65},
    {segment: 's4', index: 3, text: 'so', start: 13.65, end: 13.85},
    {segment: 's4', index: 4, text: 'much,', start: 13.85, end: 14.2},
    {segment: 's4', index: 5, text: 'renewals', start: 14.2, end: 14.65},
    {segment: 's4', index: 6, text: 'climbed', start: 14.65, end: 15.05},
    {segment: 's4', index: 7, text: 'past', start: 15.05, end: 15.35},
    {segment: 's4', index: 8, text: 'ninety-two', start: 15.35, end: 16.05},
    {segment: 's4', index: 9, text: 'percent.', start: 16.05, end: 16.7},
    // s5: 16.8s - 20.8s (frames 504..626)
    {segment: 's5', index: 0, text: 'Stocking', start: 16.8, end: 17.25},
    {segment: 's5', index: 1, text: 'only', start: 17.25, end: 17.55},
    {segment: 's5', index: 2, text: 'four', start: 17.55, end: 17.85},
    {segment: 's5', index: 3, text: 'thousand', start: 17.85, end: 18.3},
    {segment: 's5', index: 4, text: 'items', start: 18.3, end: 18.65},
    {segment: 's5', index: 5, text: 'unlocks', start: 18.65, end: 19.1},
    {segment: 's5', index: 6, text: 'massive', start: 19.1, end: 19.55},
    {segment: 's5', index: 7, text: 'supplier', start: 19.55, end: 20.1},
    {segment: 's5', index: 8, text: 'leverage.', start: 20.1, end: 20.8},
    // s6: 20.9s - 24.5s + 0.5s hold = 25.0s (frames 627..749)
    {segment: 's6', index: 0, text: 'Those', start: 20.9, end: 21.25},
    {segment: 's6', index: 1, text: 'fees', start: 21.25, end: 21.6},
    {segment: 's6', index: 2, text: 'subsidize', start: 21.6, end: 22.15},
    {segment: 's6', index: 3, text: 'low', start: 22.15, end: 22.45},
    {segment: 's6', index: 4, text: 'prices,', start: 22.45, end: 22.9},
    {segment: 's6', index: 5, text: 'fueling', start: 22.9, end: 23.3},
    {segment: 's6', index: 6, text: 'an', start: 23.3, end: 23.5},
    {segment: 's6', index: 7, text: 'unstoppable', start: 23.5, end: 24.0},
    {segment: 's6', index: 8, text: 'flywheel.', start: 24.0, end: 24.5},
  ],
  scenes: [
    {
      segment: 's1',
      wordIndex: 8,
      frame: 0,
      cue: 84,
      type: 'skit_hook',
      tag: 'RETAIL STRATEGY',
      leftRole: 'Shopper',
      leftLine: '$1.50 hot dog? You lose money!',
      leftMood: 'confused',
      rightRole: 'Costco',
      rightLine: 'You paid $65 just to walk in!',
      rightMood: 'smug',
      prop: 'card',
    },
    {
      segment: 's2',
      wordIndex: 6,
      frame: 120,
      cue: 186,
      type: 'stat_callout',
      kicker: 'ANNUAL MEMBERSHIP FEES',
      value: 4.8,
      decimals: 1,
      prefix: '$',
      suffix: 'B',
      label: 'Pure high-margin fee revenue flowing almost straight to operating profit.',
      deltaText: '+92.7% US Renewal',
      deltaTone: 'positive',
    },
    {
      segment: 's3',
      wordIndex: 6,
      frame: 246,
      cue: 309,
      type: 'bar_chart',
      title: 'Typical Retail Gross Margin Cap',
      unit: '% Markup',
      bars: [
        {label: 'Costco Cap', value: 14, displayValue: '14%'},
        {label: 'Walmart', value: 24, displayValue: '24%'},
        {label: 'Target', value: 28, displayValue: '28%'},
        {label: 'Supermarkets', value: 30, displayValue: '30%'},
      ],
      highlightIndex: 0,
    },
    {
      segment: 's4',
      wordIndex: 8,
      frame: 375,
      cue: 461,
      type: 'line_trend',
      title: 'US & Canada Renewal Rate (%)',
      points: [
        {label: '2019', value: 90.9},
        {label: '2020', value: 91.0},
        {label: '2021', value: 91.3},
        {label: '2022', value: 92.6},
        {label: '2024', value: 92.9},
      ],
      calloutIndex: 4,
      calloutLabel: '92.9% Retention',
      tone: 'positive',
    },
    {
      segment: 's5',
      wordIndex: 2,
      frame: 504,
      cue: 527,
      type: 'comparison',
      title: 'Bargaining Power per Product',
      left: {
        heading: 'Costco Warehouse',
        metric: '~4,000 SKUs',
        detail: 'Massive volume per item forces supplier discounts.',
      },
      right: {
        heading: 'Typical Supermarket',
        metric: '30,000+ SKUs',
        detail: 'Fragmented shelf space and higher handling overhead.',
      },
      winner: 'left',
    },
    {
      segment: 's6',
      wordIndex: 8,
      frame: 627,
      cue: 720,
      type: 'process_flow',
      title: 'The Membership Flywheel',
      steps: [
        {label: 'Cap Markups at ~14%', detail: 'Sell bulk goods near wholesale cost'},
        {label: 'Lock In 93% Renewals', detail: 'Members save more than the annual card fee'},
        {label: 'Fund Lower Prices', detail: 'Fee profits subsidize everyday discounts'},
      ],
      activeStep: 2,
    },
  ],
};

function RenderScene({
  scene,
  sceneAge,
  cueAge,
  fps,
  palette,
}: {
  scene: CompiledScene;
  sceneAge: number;
  cueAge: number;
  fps: number;
  palette: (typeof PALETTES)['dark'];
}) {
  switch (scene.type) {
    case 'skit_hook':
      return <SkitHookScene scene={scene} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />;
    case 'headline_hook':
      return <HeadlineHookScene scene={scene} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />;
    case 'stat_callout':
      return <StatCalloutScene scene={scene} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />;
    case 'bar_chart':
      return <BarChartScene scene={scene} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />;
    case 'line_trend':
      return <LineTrendScene scene={scene} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />;
    case 'comparison':
      return <ComparisonScene scene={scene} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />;
    case 'process_flow':
      return <ProcessFlowScene scene={scene} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />;
  }
}

export function ExplainerVideo({
  timeline,
  hasAudio = false,
  audioUrl,
}: {
  timeline: Timeline;
  hasAudio?: boolean;
  audioUrl?: string;
}) {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const palette = PALETTES[timeline.theme ?? 'dark'];

  let sceneIdx = 0;
  for (let i = timeline.scenes.length - 1; i >= 0; i--) {
    if (timeline.scenes[i].frame <= frame) {
      sceneIdx = i;
      break;
    }
  }
  const scene = timeline.scenes[sceneIdx];
  const sceneAge = scene ? Math.max(0, frame - scene.frame) : frame;
  const cueAge = scene ? frame - scene.cue : -1;

  const segWords = scene ? timeline.words.filter(w => w.segment === scene.segment) : [];
  const activeIdx = segWords.filter(w => Math.round(w.start * fps) <= frame).length - 1;
  const speaking =
    activeIdx >= 0 &&
    frame < Math.max(Math.round(segWords[activeIdx].start * fps) + 2, Math.round(segWords[activeIdx].end * fps) + 4);
  const chunkStart = activeIdx >= 0 ? Math.floor(activeIdx / 4) * 4 : 0;
  const caption =
    activeIdx >= 0 && frame < Math.ceil(segWords[activeIdx].end * fps) + 10
      ? segWords.slice(chunkStart, Math.min(segWords.length, chunkStart + 4))
      : [];

  const progressPct = Math.min(100, ((frame + 1) / Math.max(1, timeline.frames)) * 100);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        backgroundImage: `
          linear-gradient(to right, ${palette.grid} 1px, transparent 1px),
          linear-gradient(to bottom, ${palette.grid} 1px, transparent 1px)
        `,
        backgroundSize: '72px 72px',
      }}
    >
      {hasAudio && timeline.words.length > 0 && (
        <Html5Audio src={audioUrl || staticFile('voiceover.mp3')} />
      )}

      {/* Top Header & Progress Safe Zone */}
      <div style={{position: 'absolute', top: 68, left: 68, right: 68}}>
        <div
          style={{
            height: 6,
            width: '100%',
            background: palette.border,
            borderRadius: 999,
            overflow: 'hidden',
            marginBottom: 26,
          }}
        >
          <div style={{height: '100%', width: `${progressPct}%`, background: palette.accent}} />
        </div>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: palette.muted,
            }}
          >
            {timeline.kicker}
          </span>
          {timeline.scenes.length > 0 && (
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 24,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                color: palette.muted,
              }}
            >
              {String(sceneIdx + 1).padStart(2, '0')} / {String(timeline.scenes.length).padStart(2, '0')}
            </span>
          )}
        </div>
      </div>

      {/* Dedicated Infographic Stage */}
      <div
        style={{
          position: 'absolute',
          top: 175,
          left: 68,
          right: 68,
          height: 1185,
        }}
      >
        {scene && <RenderScene scene={scene} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />}
      </div>

      {/* Lower Caption Safe Zone */}
      {caption.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 1410,
            left: 64,
            right: 64,
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              background: palette.captionBg,
              border: `2px solid ${palette.border}`,
              borderRadius: 24,
              padding: '20px 34px',
              textAlign: 'center',
              fontFamily: FONT_SANS,
              fontSize: 52,
              fontWeight: 800,
              lineHeight: 1.24,
              color: palette.captionText,
              boxShadow: '0 16px 40px rgba(0,0,0,0.3)',
            }}
          >
            {caption.map((w, i) => {
              const isCurrent = speaking && w.index === activeIdx;
              return (
                <span
                  key={w.index}
                  style={{
                    color: isCurrent ? palette.highlight : undefined,
                  }}
                >
                  {i > 0 ? ' ' : ''}
                  {w.text}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
}
