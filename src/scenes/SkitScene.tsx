import {interpolate, spring} from 'remotion';
import type {CompiledScene} from '../pipeline/lesson';
import {FONT_MONO, FONT_SANS, type Palette} from './theme';

type SkitProps = {
  scene: Extract<CompiledScene, {type: 'skit_hook'}>;
  sceneAge: number;
  cueAge: number;
  fps: number;
  palette: Palette;
};

function PropBadge({
  prop,
  cueActive,
  cuePop,
  palette,
}: {
  prop: SkitProps['scene']['prop'];
  cueActive: boolean;
  cuePop: number;
  palette: Palette;
}) {
  if (prop === 'none') return null;
  const scale = 0.92 + 0.08 * cuePop;

  return (
    <g transform={`translate(410 215) scale(${scale})`}>
      {prop === 'red_chart' && (
        <g>
          <rect
            x="-64"
            y="-48"
            width="128"
            height="96"
            rx="16"
            fill={palette.surfaceAlt}
            stroke={cueActive ? palette.negative : palette.border}
            strokeWidth="3.5"
          />
          <line x1="-46" y1="24" x2="46" y2="24" stroke={palette.border} strokeWidth="2" />
          <polyline
            points="-44,-14 -16,-24 8,2 38,22"
            fill="none"
            stroke={palette.negative}
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polygon points="44,25 28,26 39,12" fill={palette.negative} />
        </g>
      )}

      {prop === 'green_chart' && (
        <g>
          <rect
            x="-64"
            y="-48"
            width="128"
            height="96"
            rx="16"
            fill={palette.surfaceAlt}
            stroke={cueActive ? palette.positive : palette.border}
            strokeWidth="3.5"
          />
          <line x1="-46" y1="24" x2="46" y2="24" stroke={palette.border} strokeWidth="2" />
          <polyline
            points="-44,18 -14,10 12,-8 38,-24"
            fill="none"
            stroke={palette.positive}
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polygon points="44,-27 28,-26 39,-12" fill={palette.positive} />
        </g>
      )}

      {prop === 'cash' && (
        <g>
          <rect
            x="-58"
            y="-28"
            width="116"
            height="64"
            rx="12"
            fill={palette.positiveSoft}
            stroke={palette.positive}
            strokeWidth="3.5"
          />
          <circle cx="0" cy="4" r="18" fill="none" stroke={palette.positive} strokeWidth="3" />
          <text
            x="0"
            y="12"
            textAnchor="middle"
            fill={palette.positive}
            style={{fontFamily: FONT_MONO, fontSize: 26, fontWeight: 800}}
          >
            $
          </text>
        </g>
      )}

      {prop === 'bag' && (
        <g>
          <path
            d="M-22,-26 C-22,-44 22,-44 22,-26"
            fill="none"
            stroke={cueActive ? palette.highlight : palette.accent}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M-44,-24 L44,-24 L52,42 C52,48 46,52 40,52 L-40,52 C-46,52 -52,48 -52,42 Z"
            fill={palette.surfaceAlt}
            stroke={cueActive ? palette.highlight : palette.accent}
            strokeWidth="3.5"
          />
          <text
            x="0"
            y="24"
            textAnchor="middle"
            fill={cueActive ? palette.highlight : palette.accent}
            style={{fontFamily: FONT_MONO, fontSize: 28, fontWeight: 800}}
          >
            $
          </text>
        </g>
      )}

      {prop === 'card' && (
        <g transform="rotate(-8)">
          <rect
            x="-60"
            y="-36"
            width="120"
            height="76"
            rx="12"
            fill={palette.surfaceAlt}
            stroke={palette.accent}
            strokeWidth="3.5"
          />
          <rect x="-60" y="-18" width="120" height="14" fill={palette.accent} opacity="0.85" />
          <rect x="-42" y="8" width="24" height="16" rx="4" fill={palette.highlight} />
        </g>
      )}
    </g>
  );
}

function LeftActor({
  mood,
  sceneAge,
  cueAge,
  palette,
}: {
  mood: SkitProps['scene']['leftMood'];
  sceneAge: number;
  cueAge: number;
  palette: Palette;
}) {
  const reacted = cueAge >= 0;
  const bob = Math.sin(sceneAge * 0.16) * 2.5;
  const blink = interpolate((sceneAge + 11) % 85, [0, 38, 41, 44, 84], [1, 1, 0.12, 1, 1]);
  const shake =
    reacted && mood === 'panic' ? Math.sin(cueAge * 1.5) * 4 * Math.exp(-Math.max(0, cueAge) / 26) : 0;
  const tilt = reacted && mood === 'confused' ? -9 : mood === 'proud' ? 4 : 0;
  const stroke = palette.text;

  // Arm paths based on mood + cue state
  let leftArm = 'M 0 158 L -38 206 L -28 242';
  let rightArm = 'M 0 158 L 42 194 L 64 172';
  if (reacted && mood === 'panic') {
    leftArm = 'M 0 158 L -46 126 L -34 86';
    rightArm = 'M 0 158 L 46 126 L 34 86';
  } else if (reacted && mood === 'confused') {
    leftArm = 'M 0 158 L -36 208 L -22 242';
    rightArm = 'M 0 158 L 44 134 L 26 92';
  } else if (mood === 'proud') {
    leftArm = 'M 0 158 L -42 192 L -16 218';
    rightArm = 'M 0 158 L 42 192 L 16 218';
  } else if (mood === 'happy') {
    const wave = Math.sin(sceneAge * 0.35) * 10;
    rightArm = `M 0 158 L 44 132 L ${58 + wave} 92`;
  }

  return (
    <g transform={`translate(${200 + shake} ${bob})`}>
      {/* Ground shadow */}
      <ellipse cx="0" cy="356" rx="54" ry="8" fill={palette.border} opacity="0.65" />

      {/* Body & Legs */}
      <g stroke={stroke} strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 0 134 L 0 256" />
        <path d="M 0 256 L -34 350" />
        <path d="M 0 256 L 34 350" />
        <path d={leftArm} />
        <path d={rightArm} />
      </g>

      {/* Head */}
      <g transform={`translate(0 92) rotate(${tilt})`}>
        <circle cx="0" cy="0" r="40" fill={palette.surfaceAlt} stroke={palette.accent} strokeWidth="6.5" />

        {/* Eyes */}
        <ellipse
          cx="-11"
          cy="-6"
          rx={reacted && mood === 'panic' ? 5.5 : 4.2}
          ry={(reacted && mood === 'panic' ? 8 : 5.5) * blink}
          fill={stroke}
        />
        <ellipse
          cx="15"
          cy="-6"
          rx={reacted && mood === 'panic' ? 5.5 : 4.2}
          ry={(reacted && mood === 'panic' ? 8 : 5.5) * blink}
          fill={stroke}
        />

        {/* Brows */}
        {reacted && (mood === 'panic' || mood === 'confused') ? (
          <path
            d="M -20 -19 L -5 -24 M 7 -23 L 22 -17"
            stroke={stroke}
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M -19 -17 Q -11 -22 -4 -18 M 8 -18 Q 15 -22 22 -17"
            stroke={stroke}
            strokeWidth="3.2"
            fill="none"
            strokeLinecap="round"
          />
        )}

        {/* Mouth */}
        {reacted && mood === 'panic' ? (
          <ellipse cx="3" cy="15" rx="8" ry="10" fill={palette.negative} />
        ) : reacted && mood === 'confused' ? (
          <path d="M -8 16 Q 2 10 13 17" stroke={stroke} strokeWidth="4" fill="none" strokeLinecap="round" />
        ) : (
          <path d="M -10 12 Q 3 24 16 11" stroke={stroke} strokeWidth="4" fill="none" strokeLinecap="round" />
        )}

        {/* Reaction Accents on Cue */}
        {reacted && mood === 'panic' && (
          <g>
            <path
              d="M -52 -28 L -66 -40 M -46 -46 L -54 -62"
              stroke={palette.negative}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M 48 -14 C 48 -14 56 -2 56 4 C 56 9 52 12 48 12 C 44 12 40 9 40 4 C 40 -2 48 -14 48 -14 Z"
              fill={palette.accent}
            />
          </g>
        )}

        {reacted && mood === 'confused' && (
          <text
            x="52"
            y="-22"
            fill={palette.highlight}
            style={{fontFamily: FONT_MONO, fontSize: 34, fontWeight: 800}}
          >
            ?
          </text>
        )}
      </g>
    </g>
  );
}

function RightActor({
  mood,
  sceneAge,
  cueAge,
  fps,
  palette,
}: {
  mood: SkitProps['scene']['rightMood'];
  sceneAge: number;
  cueAge: number;
  fps: number;
  palette: Palette;
}) {
  const active = cueAge >= 0;
  const actPop = active ? spring({frame: cueAge, fps, config: {damping: 13, stiffness: 165}}) : 0;
  const bob = Math.sin((sceneAge + 19) * 0.16) * 2.5;
  const blink = interpolate((sceneAge + 43) % 91, [0, 42, 45, 48, 90], [1, 1, 0.12, 1, 1]);
  const stroke = palette.text;
  const headStroke = active ? palette.highlight : palette.border;

  // Pointing / Smug / Chill / Shocked arms (facing left toward LeftActor)
  let frontArm = 'M 0 158 L -36 202 L -52 186';
  let backArm = 'M 0 158 L 36 204 L 24 238';

  if (active && mood === 'pointing') {
    const reachX = -42 - 48 * actPop;
    const reachY = 188 - 44 * actPop;
    frontArm = `M 0 158 L -44 152 L ${reachX.toFixed(1)} ${reachY.toFixed(1)}`;
  } else if (mood === 'smug') {
    frontArm = 'M 0 158 L -38 190 L 10 194';
    backArm = 'M 0 158 L 38 190 L -10 196';
  } else if (active && mood === 'shocked') {
    frontArm = 'M 0 158 L -46 124 L -34 86';
    backArm = 'M 0 158 L 46 124 L 34 86';
  }

  return (
    <g transform={`translate(620 ${bob})`}>
      <ellipse cx="0" cy="356" rx="54" ry="8" fill={palette.border} opacity="0.65" />

      <g stroke={stroke} strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 0 134 L 0 256" />
        <path d="M 0 256 L -34 350" />
        <path d="M 0 256 L 34 350" />
        <path d={frontArm} />
        <path d={backArm} />
      </g>

      <g transform={`translate(0 92) rotate(${active && mood === 'smug' ? 6 : 0})`}>
        <circle cx="0" cy="0" r="40" fill={palette.surfaceAlt} stroke={headStroke} strokeWidth="6.5" />

        {/* Eyes facing left */}
        <ellipse cx="-15" cy="-6" rx="4.2" ry={(mood === 'smug' ? 3.5 : 5.5) * blink} fill={stroke} />
        <ellipse cx="11" cy="-6" rx="4.2" ry={(mood === 'smug' ? 3.5 : 5.5) * blink} fill={stroke} />

        {/* Brows */}
        {mood === 'smug' || mood === 'pointing' ? (
          <path
            d="M -23 -16 L -8 -21 M 5 -19 L 20 -15"
            stroke={stroke}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M -22 -18 Q -15 -23 -8 -18 M 4 -18 Q 11 -23 19 -18"
            stroke={stroke}
            strokeWidth="3.2"
            fill="none"
            strokeLinecap="round"
          />
        )}

        {/* Mouth */}
        {active && mood === 'shocked' ? (
          <ellipse cx="-3" cy="15" rx="7.5" ry="9.5" fill={palette.highlight} />
        ) : mood === 'smug' || mood === 'pointing' ? (
          <path d="M -16 14 Q -2 22 13 8" stroke={stroke} strokeWidth="4" fill="none" strokeLinecap="round" />
        ) : (
          <path d="M -14 12 Q -2 22 11 12" stroke={stroke} strokeWidth="4" fill="none" strokeLinecap="round" />
        )}
      </g>
    </g>
  );
}

export function SkitHookScene({scene, sceneAge, cueAge, fps, palette}: SkitProps) {
  const cardEnter = spring({frame: sceneAge, fps, config: {damping: 18, stiffness: 135}});
  const leftBubblePop = spring({frame: Math.max(0, sceneAge - 3), fps, config: {damping: 16, stiffness: 150}});
  const cueActive = cueAge >= 0;
  const rightBubblePop = cueActive ? spring({frame: cueAge, fps, config: {damping: 13, stiffness: 170}}) : 0;

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        transform: `translateY(${(1 - cardEnter) * 28}px)`,
        opacity: cardEnter,
      }}
    >
      <div
        style={{
          background: palette.surface,
          border: `2px solid ${palette.border}`,
          borderRadius: 38,
          padding: '44px 46px 38px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.22)',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        {/* Top Tag Pill */}
        <div>
          <span
            style={{
              display: 'inline-block',
              fontFamily: FONT_MONO,
              fontSize: 23,
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: palette.accent,
              background: palette.accentSoft,
              border: `1.5px solid ${palette.accent}`,
              borderRadius: 999,
              padding: '8px 22px',
            }}
          >
            {scene.tag}
          </span>
        </div>

        {/* Dedicated Non-Overlapping Dialogue Bubbles Stack */}
        <div style={{display: 'flex', flexDirection: 'column', gap: 18, minHeight: 278}}>
          {/* Left Character Setup Bubble */}
          <div
            style={{
              alignSelf: 'flex-start',
              maxWidth: '84%',
              background: palette.surfaceAlt,
              border: `2px solid ${palette.accent}`,
              borderRadius: '26px 26px 26px 6px',
              padding: '18px 26px',
              transform: `scale(${0.88 + 0.12 * leftBubblePop})`,
              transformOrigin: 'left bottom',
              opacity: leftBubblePop,
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 20,
                fontWeight: 800,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: palette.accent,
                marginBottom: 6,
              }}
            >
              {scene.leftRole}
            </div>
            <div
              style={{
                fontFamily: FONT_SANS,
                fontSize: 33,
                fontWeight: 700,
                lineHeight: 1.24,
                color: palette.text,
              }}
            >
              “{scene.leftLine}”
            </div>
          </div>

          {/* Right Character Punchline Bubble (space reserved so stage never shifts) */}
          <div
            style={{
              alignSelf: 'flex-end',
              maxWidth: '86%',
              background: palette.highlightSoft,
              border: `2.5px solid ${palette.highlight}`,
              borderRadius: '26px 26px 6px 26px',
              padding: '18px 26px',
              transform: `scale(${0.84 + 0.16 * rightBubblePop})`,
              transformOrigin: 'right bottom',
              opacity: cueActive ? rightBubblePop : 0,
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 20,
                fontWeight: 800,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: palette.highlight,
                marginBottom: 6,
                textAlign: 'right',
              }}
            >
              {scene.rightRole}
            </div>
            <div
              style={{
                fontFamily: FONT_SANS,
                fontSize: 34,
                fontWeight: 800,
                lineHeight: 1.24,
                color: palette.text,
              }}
            >
              “{scene.rightLine}”
            </div>
          </div>
        </div>

        {/* Vector Stick-Figure Stage */}
        <svg width="100%" viewBox="0 0 820 420" style={{overflow: 'visible'}}>
          <line x1="48" y1="356" x2="772" y2="356" stroke={palette.border} strokeWidth="3" strokeLinecap="round" />

          <LeftActor mood={scene.leftMood} sceneAge={sceneAge} cueAge={cueAge} palette={palette} />
          <PropBadge prop={scene.prop} cueActive={cueActive} cuePop={rightBubblePop} palette={palette} />
          <RightActor mood={scene.rightMood} sceneAge={sceneAge} cueAge={cueAge} fps={fps} palette={palette} />

          {/* Actor Role Nameplates */}
          <g transform="translate(200 396)">
            <rect x="-86" y="-22" width="172" height="38" rx="19" fill={palette.surfaceAlt} stroke={palette.border} strokeWidth="2" />
            <text
              x="0"
              y="4"
              textAnchor="middle"
              fill={palette.muted}
              style={{fontFamily: FONT_MONO, fontSize: 20, fontWeight: 700, letterSpacing: '0.08em'}}
            >
              {scene.leftRole.toUpperCase()}
            </text>
          </g>

          <g transform="translate(620 396)">
            <rect
              x="-86"
              y="-22"
              width="172"
              height="38"
              rx="19"
              fill={palette.surfaceAlt}
              stroke={cueActive ? palette.highlight : palette.border}
              strokeWidth="2"
            />
            <text
              x="0"
              y="4"
              textAnchor="middle"
              fill={cueActive ? palette.highlight : palette.muted}
              style={{fontFamily: FONT_MONO, fontSize: 20, fontWeight: 700, letterSpacing: '0.08em'}}
            >
              {scene.rightRole.toUpperCase()}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
