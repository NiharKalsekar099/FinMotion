import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compile,
  extractSources,
  inputSchema,
  segmentScript,
  validateStoryboard,
  wordBudgetForDuration,
  type Storyboard,
} from '../src/pipeline/lesson';
import {showcaseTimeline} from '../src/ExplainerVideo';
import {claimRun, run} from '../src/pipeline/run';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const sampleScript =
  'Costco barely profits on groceries. ' +
  'In the U.S. market, membership fees generate 4.8 billion dollars vs. razor-thin shelf margins. ' +
  'Markups stay capped at 14 percent across warehouses. ' +
  'Renewal rates climbed past 92 percent in 2024.';

const segments = segmentScript(sampleScript);

const sampleBoard: Storyboard = {
  kicker: 'RETAIL ECONOMICS',
  scenes: [
    {
      segment: 's1',
      wordIndex: 2,
      type: 'headline_hook',
      category: 'UNIT ECONOMICS',
      headline: 'Costco barely profits on groceries',
      accentText: 'profits on groceries',
      subtext: 'Subscriptions power its bottom line.',
    },
    {
      segment: 's2',
      wordIndex: 6,
      type: 'stat_callout',
      kicker: 'MEMBERSHIP REVENUE',
      value: 4.8,
      decimals: 1,
      prefix: '$',
      suffix: 'B',
      label: 'Annual fee revenue flowing nearly straight to operating income.',
      deltaText: '+7.6% YoY',
      deltaTone: 'positive',
    },
    {
      segment: 's3',
      wordIndex: 4,
      type: 'bar_chart',
      title: 'Retail Gross Margin Comparison',
      unit: '%',
      bars: [
        {label: 'Costco Cap', value: 14, displayValue: '14%'},
        {label: 'Walmart', value: 24, displayValue: '24%'},
        {label: 'Target', value: 28, displayValue: '28%'},
      ],
      highlightIndex: 0,
    },
    {
      segment: 's4',
      wordIndex: 4,
      type: 'line_trend',
      title: 'US Renewal Rate (%)',
      points: [
        {label: '2020', value: 91.0},
        {label: '2022', value: 92.6},
        {label: '2024', value: 92.9},
      ],
      calloutIndex: 2,
      calloutLabel: '92.9% Peak',
      tone: 'positive',
    },
  ],
};

const exactAlignment = {
  characters: [...sampleScript],
  character_start_times_seconds: [...sampleScript].map((_, i) => i * 0.05),
  character_end_times_seconds: [...sampleScript].map((_, i) => (i + 1) * 0.05),
};

test('reject invalid lesson input before provider calls and support 25s default', () => {
  for (const bad of [
    {},
    {topic: '  '},
    {topic: 'hi'},
    {topic: 'Inflation', duration: '9'},
    {topic: 'Inflation', duration: '61'},
    {topic: 'Inflation', duration: '25.5'},
    {topic: 'Inflation', duration: 'abc'},
    {topic: 'GDP', extra: 1},
  ]) {
    assert.throws(() => inputSchema.parse(bad));
  }
  const parsed = inputSchema.parse({topic: '  Yield curve inversion  '});
  assert.equal(parsed.topic, 'Yield curve inversion');
  assert.equal(parsed.duration, 25);
  assert.equal(parsed.theme, 'dark');
  assert.equal(parsed.skit, true);
  assert.equal(parsed.research, true);
  assert.equal(inputSchema.parse({topic: 'Bonds', skit: false}).skit, false);

  assert.equal(inputSchema.parse({topic: 'Bonds', duration: '25'}).duration, 25);
  assert.equal(inputSchema.parse({topic: 'Bonds', duration: 25}).duration, 25);
  assert.equal(inputSchema.parse({topic: 'Bonds', duration: '10'}).duration, 10);
  assert.equal(inputSchema.parse({topic: 'Bonds', duration: '60'}).duration, 60);

  assert.deepEqual(wordBudgetForDuration(25), {min: 54, max: 77});
  for (let sec = 10; sec <= 60; sec++) {
    const {min, max} = wordBudgetForDuration(sec);
    assert.ok(min > 0 && min < max && max <= 150, `Invalid word budget for ${sec}s: ${min}..${max}`);
  }
  assert.equal(showcaseTimeline.frames, 750);
  assert.equal(showcaseTimeline.scenes[0].type, 'skit_hook');
});

test('extract and deduplicate Google Search grounding citations', () => {
  const result = extractSources({
    webSearchQueries: ['costco membership revenue 2024', ''],
    groundingChunks: [
      {web: {title: 'Costco 10-K Filing', uri: 'https://investor.costco.com/10k'}},
      {web: {title: 'Duplicate Link', uri: 'https://investor.costco.com/10k'}},
      {web: {title: '', uri: 'https://www.sec.gov/edgar'}},
      {web: {title: 'Invalid URI', uri: 'not-a-url'}},
    ],
  });
  assert.deepEqual(result.queries, ['costco membership revenue 2024']);
  assert.deepEqual(result.sources, [
    {title: 'Costco 10-K Filing', uri: 'https://investor.costco.com/10k'},
    {title: 'sec.gov', uri: 'https://www.sec.gov/edgar'},
  ]);
  assert.deepEqual(extractSources(undefined), {queries: [], sources: []});
});

test('abbreviation-safe segmentation preserves exact character offsets', () => {
  assert.equal(segments.length, 4);
  assert.ok(segments[1].text.includes('U.S.'));
  assert.ok(segments[1].text.includes('vs.'));
  for (const s of segments) {
    for (const w of s.words) {
      assert.equal(sampleScript.slice(w.start, w.end), w.text);
    }
  }
});

test('validate storyboard coverage, skit_hook s1 placement, chart bounds, and scene diversity', () => {
  assert.deepEqual(validateStoryboard(sampleBoard, segments, false), sampleBoard);

  // When skit=true, s1 MUST be skit_hook and s2..sN MUST NOT be skit_hook
  assert.throws(() => validateStoryboard(sampleBoard, segments, true), /s1.*skit_hook/i);

  const skitScene = {
    segment: 's1',
    wordIndex: 2,
    type: 'skit_hook' as const,
    tag: 'EXIT LIQUIDITY',
    leftRole: 'Buyer',
    leftLine: 'Just bought the dip!',
    leftMood: 'panic' as const,
    rightRole: 'Friend',
    rightLine: 'Thanks for my exit liquidity!',
    rightMood: 'pointing' as const,
    prop: 'red_chart' as const,
  };
  const skitBoard: Storyboard = {
    ...sampleBoard,
    scenes: [skitScene, ...sampleBoard.scenes.slice(1)],
  };
  assert.deepEqual(validateStoryboard(skitBoard, segments, true), skitBoard);
  assert.throws(() => validateStoryboard(skitBoard, segments, false), /disabled/i);
  assert.throws(
    () =>
      validateStoryboard(
        {...skitBoard, scenes: [skitScene, {...skitScene, segment: 's2'}, ...sampleBoard.scenes.slice(2)]},
        segments,
        true,
      ),
    /only on the opening scene s1/i,
  );

  // Out-of-bounds wordIndex
  assert.throws(() =>
    validateStoryboard(
      {...sampleBoard, scenes: sampleBoard.scenes.map((s, i) => (i === 0 ? {...s, wordIndex: 99} : s))},
      segments,
    ),
  );

  // Out-of-bounds bar highlightIndex
  assert.throws(() =>
    validateStoryboard(
      {
        ...sampleBoard,
        scenes: sampleBoard.scenes.map(s => (s.type === 'bar_chart' ? {...s, highlightIndex: 5} : s)),
      },
      segments,
    ),
  );

  // Insufficient visual diversity (all 4 scenes identical type)
  const monotonous: Storyboard = {
    kicker: 'MONO',
    scenes: segments.map(s => ({
      segment: s.id,
      wordIndex: 0,
      type: 'headline_hook' as const,
      category: 'FINANCE',
      headline: 'Monotonous slide text',
      accentText: 'slide',
      subtext: '',
    })),
  };
  assert.throws(() => validateStoryboard(monotonous, segments), /consecutive|distinct/i);
});

test('compile aligns cues and handles normalized numbers, years, percentages, and initialisms', () => {
  const timeline = compile(sampleScript, segments, sampleBoard, exactAlignment, 24.5, 'light');
  assert.equal(timeline.frames, 750);
  assert.equal(timeline.theme, 'light');
  assert.equal(timeline.kicker, 'RETAIL ECONOMICS');
  assert.equal(timeline.scenes.length, 4);
  assert.equal(timeline.scenes[0].frame, 0);
  assert.ok(timeline.scenes[1].cue > timeline.scenes[1].frame);

  // Test normalized alignment expansion (14%, 2024, GDP)
  const shortText = 'US GDP grew 14% in 2024.';
  const shortSpoken = 'U S G D P grew fourteen percent in twenty twenty four';
  const shortSegs = segmentScript(shortText);
  const twoText = shortText + ' Inflation cooled fast.';
  const twoSpoken = shortSpoken + ' Inflation cooled fast';
  const twoSegs = segmentScript(twoText);
  const chars = [...twoSpoken];
  const normTiming = {
    characters: chars,
    character_start_times_seconds: chars.map((_, i) => i * 0.05),
    character_end_times_seconds: chars.map((_, i) => (i + 1) * 0.05),
  };
  const miniBoard: Storyboard = {
    kicker: 'MACRO',
    scenes: [
      {
        segment: 's1',
        wordIndex: 3,
        type: 'stat_callout',
        kicker: 'GROWTH',
        value: 14,
        decimals: 0,
        prefix: '',
        suffix: '%',
        label: 'Output surge',
        deltaText: '+14%',
        deltaTone: 'positive',
      },
      {
        segment: 's2',
        wordIndex: 1,
        type: 'process_flow',
        title: 'Disinflation Path',
        steps: [
          {label: 'Supply Recovers', detail: 'Bottlenecks clear'},
          {label: 'Prices Stabilize', detail: 'CPI moderates'},
        ],
        activeStep: 1,
      },
    ],
  };
  assert.equal(shortSegs.length, 1);
  const compiledNorm = compile(twoText, twoSegs, miniBoard, normTiming, 8, 'dark');
  assert.deepEqual(
    compiledNorm.words.slice(0, 6).map(w => w.text),
    ['US', 'GDP', 'grew', '14%', 'in', '2024.'],
  );
  assert.throws(() => compile(sampleScript, segments, sampleBoard, exactAlignment, 60.5));
});

test('interrupted run reclaims dead PID while protecting live owner', () => {
  const folder = mkdtempSync(join(tmpdir(), 'finmotion-lock-'));
  const lock = join(folder, '.active');
  try {
    const child = spawnSync(process.execPath, ['-e', '']);
    writeFileSync(lock, String(child.pid));
    claimRun(lock);
    assert.equal(readFileSync(lock, 'utf8'), String(process.pid));
    assert.throws(() => claimRun(lock), /already active/);
  } finally {
    rmSync(folder, {recursive: true, force: true});
  }
});

test('failed offline render preserves previous MP4 and releases lock', async () => {
  const id = 'run-recovery-test-' + process.pid;
  const dir = join('runs', id);
  mkdirSync('runs', {recursive: true});
  mkdirSync(dir);
  try {
    writeFileSync(join(dir, 'input.json'), JSON.stringify({topic: 'Central bank rates'}));
    writeFileSync(
      join(dir, 'timeline.json'),
      JSON.stringify(compile(sampleScript, segments, sampleBoard, exactAlignment, 15, 'dark')),
    );
    writeFileSync(join(dir, 'draft.mp4'), 'last verified fixture');
    await assert.rejects(run(undefined, id, 'render', false), /ENOENT/);
    assert.equal(readFileSync(join(dir, 'draft.mp4'), 'utf8'), 'last verified fixture');
    assert.equal(existsSync(join(dir, '.active')), false);
    assert.equal(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).elevenLabsCalls, 0);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
