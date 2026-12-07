import {interpolate, spring} from 'remotion';
import type {CompiledScene} from '../pipeline/lesson';
import {FONT_MONO, FONT_SANS, type Palette} from './theme';

type SceneProps<T extends CompiledScene['type']> = {
  scene: Extract<CompiledScene, {type: T}>;
  sceneAge: number;
  cueAge: number;
  fps: number;
  palette: Palette;
};

export function StatCalloutScene({scene, sceneAge, cueAge, fps, palette}: SceneProps<'stat_callout'>) {
  const enter = spring({frame: sceneAge, fps, config: {damping: 18, stiffness: 130}});
  const countProgress = interpolate(sceneAge, [0, 28], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const eased = 1 - Math.pow(1 - countProgress, 3);
  const currentVal = scene.value * eased;
  const formattedNumber = currentVal.toLocaleString('en-US', {
    minimumFractionDigits: scene.decimals,
    maximumFractionDigits: scene.decimals,
  });
  const display = `${scene.prefix}${formattedNumber}${scene.suffix}`;
  const fontSize = display.length > 10 ? 112 : display.length > 7 ? 136 : 164;

  const cuePop = cueAge >= 0 ? spring({frame: cueAge, fps, config: {damping: 14, stiffness: 170}}) : 0;
  const toneColor =
    scene.deltaTone === 'positive'
      ? palette.positive
      : scene.deltaTone === 'negative'
        ? palette.negative
        : palette.highlight;
  const toneBg =
    scene.deltaTone === 'positive'
      ? palette.positiveSoft
      : scene.deltaTone === 'negative'
        ? palette.negativeSoft
        : palette.highlightSoft;
  const arrow = scene.deltaTone === 'positive' ? '▲ ' : scene.deltaTone === 'negative' ? '▼ ' : '● ';

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        transform: `translateY(${(1 - enter) * 32}px)`,
        opacity: enter,
      }}
    >
      <div
        style={{
          background: palette.surface,
          border: `2px solid ${cueAge >= 0 ? toneColor : palette.border}`,
          borderRadius: 36,
          padding: '68px 56px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.22)',
        }}
      >
        <div
          style={{
            fontFamily: FONT_MONO,
            fontSize: 26,
            fontWeight: 700,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: palette.accent,
            marginBottom: 28,
          }}
        >
          {scene.kicker}
        </div>

        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize,
            fontWeight: 800,
            lineHeight: 1.02,
            letterSpacing: '-0.03em',
            fontVariantNumeric: 'tabular-nums',
            color: palette.text,
            marginBottom: 30,
          }}
        >
          {display}
        </div>

        {scene.deltaText.length > 0 && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: toneBg,
              border: `2px solid ${toneColor}`,
              color: toneColor,
              borderRadius: 999,
              padding: '12px 26px',
              fontFamily: FONT_MONO,
              fontSize: 28,
              fontWeight: 700,
              marginBottom: 36,
              transform: `scale(${0.85 + 0.15 * cuePop})`,
              opacity: Math.max(0.25, cuePop),
            }}
          >
            {arrow}
            {scene.deltaText}
          </div>
        )}

        <div style={{height: 2, background: palette.border, marginBottom: 32}} />

        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: 40,
            fontWeight: 600,
            lineHeight: 1.32,
            color: palette.muted,
          }}
        >
          {scene.label}
        </div>
      </div>
    </div>
  );
}

export function BarChartScene({scene, sceneAge, cueAge, fps, palette}: SceneProps<'bar_chart'>) {
  const maxVal = Math.max(...scene.bars.map(b => b.value), 1);
  const cActive = cueAge >= 0;
  const cuePop = cActive ? spring({frame: cueAge, fps, config: {damping: 14, stiffness: 160}}) : 0;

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
          background: palette.surface,
          border: `2px solid ${palette.border}`,
          borderRadius: 36,
          padding: '52px 48px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.2)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 20,
            marginBottom: 42,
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
            }}
          >
            {scene.title}
          </div>
          {scene.unit.length > 0 && (
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 24,
                fontWeight: 700,
                color: palette.accent,
                background: palette.accentSoft,
                padding: '8px 18px',
                borderRadius: 12,
                whiteSpace: 'nowrap',
              }}
            >
              {scene.unit}
            </div>
          )}
        </div>

        <div style={{display: 'flex', flexDirection: 'column', gap: 30}}>
          {scene.bars.map((bar, i) => {
            const grow = spring({
              frame: Math.max(0, sceneAge - i * 4),
              fps,
              config: {damping: 18, stiffness: 120},
            });
            const isHighlighted = i === scene.highlightIndex;
            const widthPct = Math.max(6, (bar.value / maxVal) * 100 * grow);
            const barColor = isHighlighted && cActive ? palette.highlight : isHighlighted ? palette.accent : palette.accent;
            const rowOpacity = cActive && !isHighlighted ? 0.72 : 1;

            return (
              <div
                key={i}
                style={{
                  opacity: rowOpacity,
                  transform: isHighlighted && cActive ? `scale(${1 + 0.02 * cuePop})` : undefined,
                  transformOrigin: 'left center',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    marginBottom: 12,
                  }}
                >
                  <span
                    style={{
                      fontFamily: FONT_SANS,
                      fontSize: 34,
                      fontWeight: isHighlighted ? 800 : 600,
                      color: isHighlighted && cActive ? palette.highlight : palette.text,
                    }}
                  >
                    {bar.label}
                  </span>
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 34,
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                      color: isHighlighted && cActive ? palette.highlight : palette.text,
                    }}
                  >
                    {bar.displayValue}
                  </span>
                </div>
                <div
                  style={{
                    height: 44,
                    width: '100%',
                    background: palette.surfaceAlt,
                    borderRadius: 14,
                    overflow: 'hidden',
                    border: isHighlighted && cActive ? `2px solid ${palette.highlight}` : `1px solid ${palette.border}`,
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${widthPct}%`,
                      background: barColor,
                      borderRadius: 12,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function LineTrendScene({scene, sceneAge, cueAge, fps, palette}: SceneProps<'line_trend'>) {
  const w = 840;
  const h = 520;
  const padX = 54;
  const padTop = 86;
  const padBottom = 76;
  const values = scene.points.map(p => p.value);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = maxV - minV || 1;

  const coords = scene.points.map((pt, i) => {
    const x = padX + (i / (scene.points.length - 1)) * (w - padX * 2);
    const y = padTop + (1 - (pt.value - minV) / span) * (h - padTop - padBottom);
    return {...pt, x, y};
  });

  const reveal = interpolate(sceneAge, [0, 30], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${h - padBottom} L ${coords[0].x.toFixed(1)} ${h - padBottom} Z`;

  const strokeColor =
    scene.tone === 'positive' ? palette.positive : scene.tone === 'negative' ? palette.negative : palette.accent;
  const target = coords[scene.calloutIndex] ?? coords[coords.length - 1];
  const cuePop = cueAge >= 0 ? spring({frame: cueAge, fps, config: {damping: 13, stiffness: 165}}) : 0;
  const badgeWidth = Math.max(210, scene.calloutLabel.length * 17 + 44);
  const badgeX = Math.min(Math.max(target.x - badgeWidth / 2, 12), w - badgeWidth - 12);
  const badgeY = target.y > 70 ? target.y - 72 : target.y + 24;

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
          background: palette.surface,
          border: `2px solid ${palette.border}`,
          borderRadius: 36,
          padding: '50px 48px 42px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.2)',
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
            marginBottom: 24,
          }}
        >
          {scene.title}
        </div>

        <svg width="100%" viewBox={`0 0 ${w} ${h}`} style={{overflow: 'visible'}}>
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.34" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
            </linearGradient>
            <clipPath id="trendReveal">
              <rect x="0" y="0" width={w * reveal} height={h} />
            </clipPath>
          </defs>

          {[0, 0.5, 1].map((t, idx) => {
            const gy = padTop + t * (h - padTop - padBottom);
            return (
              <line
                key={idx}
                x1={padX}
                x2={w - padX}
                y1={gy}
                y2={gy}
                stroke={palette.border}
                strokeWidth="2"
                strokeDasharray="8 8"
              />
            );
          })}

          <g clipPath="url(#trendReveal)">
            <path d={areaPath} fill="url(#trendFill)" />
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {coords.map((c, i) => (
              <circle
                key={i}
                cx={c.x}
                cy={c.y}
                r={i === scene.calloutIndex && cueAge >= 0 ? 12 : 7}
                fill={i === scene.calloutIndex && cueAge >= 0 ? palette.highlight : strokeColor}
                stroke={palette.surface}
                strokeWidth="4"
              />
            ))}
          </g>

          {coords.map((c, i) => {
            const showLabel = scene.points.length <= 5 || i === 0 || i === coords.length - 1 || i === scene.calloutIndex;
            if (!showLabel) return null;
            return (
              <text
                key={i}
                x={c.x}
                y={h - 22}
                textAnchor="middle"
                fill={i === scene.calloutIndex && cueAge >= 0 ? palette.highlight : palette.muted}
                style={{fontFamily: FONT_MONO, fontSize: 23, fontWeight: 700}}
              >
                {c.label}
              </text>
            );
          })}

          {cueAge >= 0 && (
            <g
              transform={`translate(${badgeX + badgeWidth / 2} ${badgeY + 26}) scale(${0.8 + 0.2 * cuePop}) translate(${-(badgeX + badgeWidth / 2)} ${-(badgeY + 26)})`}
              opacity={cuePop}
            >
              <rect
                x={badgeX}
                y={badgeY}
                width={badgeWidth}
                height={54}
                rx={16}
                fill={palette.surfaceAlt}
                stroke={palette.highlight}
                strokeWidth="3"
              />
              <text
                x={badgeX + badgeWidth / 2}
                y={badgeY + 35}
                textAnchor="middle"
                fill={palette.highlight}
                style={{fontFamily: FONT_MONO, fontSize: 25, fontWeight: 800}}
              >
                {scene.calloutLabel}
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
