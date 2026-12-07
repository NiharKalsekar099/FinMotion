import {spring} from 'remotion';
import type {CompiledScene} from '../pipeline/lesson';
import {FONT_MONO, FONT_SANS, type Palette} from './theme';

type SceneProps<T extends CompiledScene['type']> = {
  scene: Extract<CompiledScene, {type: T}>;
  sceneAge: number;
  cueAge: number;
  fps: number;
  palette: Palette;
};

export function HeadlineHookScene({scene, sceneAge, cueAge, fps, palette}: SceneProps<'headline_hook'>) {
  const enter = spring({frame: sceneAge, fps, config: {damping: 17, stiffness: 135}});
  const cuePop = cueAge >= 0 ? spring({frame: cueAge, fps, config: {damping: 14, stiffness: 165}}) : 0;

  const lowerHead = scene.headline.toLowerCase();
  const lowerAccent = scene.accentText.toLowerCase();
  const matchIdx = lowerAccent ? lowerHead.indexOf(lowerAccent) : -1;

  const before = matchIdx >= 0 ? scene.headline.slice(0, matchIdx) : scene.headline;
  const matched = matchIdx >= 0 ? scene.headline.slice(matchIdx, matchIdx + scene.accentText.length) : '';
  const after = matchIdx >= 0 ? scene.headline.slice(matchIdx + scene.accentText.length) : '';

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        transform: `translateY(${(1 - enter) * 34}px)`,
        opacity: enter,
      }}
    >
      <div
        style={{
          background: palette.surface,
          border: `2px solid ${palette.border}`,
          borderRadius: 38,
          padding: '68px 56px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.22)',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            fontFamily: FONT_MONO,
            fontSize: 25,
            fontWeight: 700,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: palette.accent,
            background: palette.accentSoft,
            border: `1.5px solid ${palette.accent}`,
            borderRadius: 999,
            padding: '10px 24px',
            marginBottom: 38,
          }}
        >
          {scene.category}
        </div>

        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: scene.headline.length > 54 ? 62 : 72,
            fontWeight: 800,
            lineHeight: 1.14,
            letterSpacing: '-0.025em',
            color: palette.text,
          }}
        >
          {matchIdx >= 0 ? (
            <>
              {before}
              <span
                style={{
                  color: cueAge >= 0 ? palette.highlight : palette.accent,
                  background: cueAge >= 0 ? palette.highlightSoft : 'transparent',
                  padding: '2px 12px',
                  borderRadius: 14,
                  boxDecorationBreak: 'clone',
                }}
              >
                {matched}
              </span>
              {after}
            </>
          ) : (
            scene.headline
          )}
        </div>

        {matchIdx < 0 && scene.accentText.length > 0 && (
          <div
            style={{
              marginTop: 34,
              display: 'inline-block',
              fontFamily: FONT_MONO,
              fontSize: 34,
              fontWeight: 800,
              color: palette.highlight,
              background: palette.highlightSoft,
              border: `2px solid ${palette.highlight}`,
              borderRadius: 18,
              padding: '14px 26px',
              transform: `scale(${0.9 + 0.1 * cuePop})`,
              opacity: Math.max(0.35, cuePop),
            }}
          >
            {scene.accentText}
          </div>
        )}

        {scene.subtext.length > 0 && (
          <div
            style={{
              marginTop: 36,
              fontFamily: FONT_SANS,
              fontSize: 36,
              fontWeight: 500,
              lineHeight: 1.36,
              color: palette.muted,
            }}
          >
            {scene.subtext}
          </div>
        )}
      </div>
    </div>
  );
}

export function ComparisonScene({scene, sceneAge, cueAge, fps, palette}: SceneProps<'comparison'>) {
  const leftEnter = spring({frame: sceneAge, fps, config: {damping: 18, stiffness: 130}});
  const rightEnter = spring({frame: Math.max(0, sceneAge - 6), fps, config: {damping: 18, stiffness: 130}});
  const cueActive = cueAge >= 0;

  const cards = [
    {side: 'left' as const, data: scene.left, enter: leftEnter},
    {side: 'right' as const, data: scene.right, enter: rightEnter},
  ];

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 26,
      }}
    >
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 48,
          fontWeight: 800,
          lineHeight: 1.15,
          letterSpacing: '-0.02em',
          color: palette.text,
          padding: '0 8px',
        }}
      >
        {scene.title}
      </div>

      {cards.map(({side, data, enter}, idx) => {
        const isWinner = cueActive && scene.winner === side;
        const isLoser = cueActive && scene.winner !== 'none' && scene.winner !== side;
        const borderColor = isWinner ? palette.positive : palette.border;

        return (
          <div key={side}>
            {idx === 1 && (
              <div
                style={{
                  textAlign: 'center',
                  fontFamily: FONT_MONO,
                  fontSize: 24,
                  fontWeight: 800,
                  letterSpacing: '0.16em',
                  color: palette.muted,
                  marginBottom: 22,
                }}
              >
                — VERSUS —
              </div>
            )}
            <div
              style={{
                background: isWinner ? palette.surfaceAlt : palette.surface,
                border: `3px solid ${borderColor}`,
                borderRadius: 32,
                padding: '42px 46px',
                opacity: enter * (isLoser ? 0.76 : 1),
                transform: `translateY(${(1 - enter) * 26}px)`,
                boxShadow: isWinner ? '0 20px 50px rgba(0,0,0,0.26)' : '0 12px 32px rgba(0,0,0,0.14)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 18,
                }}
              >
                <span
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 26,
                    fontWeight: 700,
                    letterSpacing: '0.1em',
                    textTransform: 'uppercase',
                    color: isWinner ? palette.positive : palette.accent,
                  }}
                >
                  {data.heading}
                </span>
                {isWinner && (
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 22,
                      fontWeight: 800,
                      color: palette.positive,
                      background: palette.positiveSoft,
                      border: `1.5px solid ${palette.positive}`,
                      borderRadius: 999,
                      padding: '6px 18px',
                    }}
                  >
                    ★ KEY EDGE
                  </span>
                )}
              </div>

              <div
                style={{
                  fontFamily: FONT_SANS,
                  fontSize: 72,
                  fontWeight: 800,
                  lineHeight: 1.05,
                  letterSpacing: '-0.025em',
                  fontVariantNumeric: 'tabular-nums',
                  color: palette.text,
                  marginBottom: 14,
                }}
              >
                {data.metric}
              </div>

              <div
                style={{
                  fontFamily: FONT_SANS,
                  fontSize: 34,
                  fontWeight: 500,
                  lineHeight: 1.32,
                  color: palette.muted,
                }}
              >
                {data.detail}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ProcessFlowScene({scene, sceneAge, cueAge, fps, palette}: SceneProps<'process_flow'>) {
  const cueActive = cueAge >= 0;

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 48,
          fontWeight: 800,
          lineHeight: 1.15,
          letterSpacing: '-0.02em',
          color: palette.text,
          marginBottom: 32,
          padding: '0 8px',
        }}
      >
        {scene.title}
      </div>

      <div style={{display: 'flex', flexDirection: 'column'}}>
        {scene.steps.map((step, i) => {
          const enter = spring({
            frame: Math.max(0, sceneAge - i * 5),
            fps,
            config: {damping: 18, stiffness: 130},
          });
          const isFocus = cueActive && i === scene.activeStep;

          return (
            <div key={i} style={{opacity: enter, transform: `translateY(${(1 - enter) * 20}px)`}}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 26,
                  background: isFocus ? palette.surfaceAlt : palette.surface,
                  border: `2.5px solid ${isFocus ? palette.highlight : palette.border}`,
                  borderRadius: 28,
                  padding: scene.steps.length === 4 ? '26px 34px' : '34px 38px',
                }}
              >
                <div
                  style={{
                    minWidth: 58,
                    height: 58,
                    borderRadius: 16,
                    background: isFocus ? palette.highlightSoft : palette.accentSoft,
                    border: `2px solid ${isFocus ? palette.highlight : palette.accent}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: FONT_MONO,
                    fontSize: 26,
                    fontWeight: 800,
                    color: isFocus ? palette.highlight : palette.accent,
                  }}
                >
                  0{i + 1}
                </div>
                <div style={{flex: 1}}>
                  <div
                    style={{
                      fontFamily: FONT_SANS,
                      fontSize: 36,
                      fontWeight: 800,
                      color: isFocus ? palette.highlight : palette.text,
                      marginBottom: 6,
                    }}
                  >
                    {step.label}
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_SANS,
                      fontSize: 30,
                      fontWeight: 500,
                      lineHeight: 1.3,
                      color: palette.muted,
                    }}
                  >
                    {step.detail}
                  </div>
                </div>
              </div>

              {i < scene.steps.length - 1 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'center',
                    padding: '8px 0',
                    fontFamily: FONT_MONO,
                    fontSize: 26,
                    fontWeight: 800,
                    color: palette.accent,
                  }}
                >
                  ↓
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
