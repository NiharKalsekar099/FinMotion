import {z} from 'zod';

const durationSeconds = z
  .union([z.number().int(), z.string().trim().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.number().int().min(10).max(60));

export const inputSchema = z.strictObject({
  topic: z.string().trim().min(3).max(2000),
  duration: durationSeconds.default(25),
  voice: z.enum(['male', 'female']).default('male'),
  theme: z.enum(['dark', 'light']).default('dark'),
  quality: z.enum(['draft', 'final']).default('draft'),
  skit: z.boolean().default(true),
  research: z.boolean().default(true),
});
export type LessonInput = z.infer<typeof inputSchema>;
export type ThemeMode = LessonInput['theme'];

export function wordBudgetForDuration(seconds: number): {min: number; max: number} {
  const speechSeconds = Math.max(8, seconds - 0.5);
  const max = Math.min(150, Math.round(speechSeconds * 3.14));
  const min = Math.min(max - 14, Math.round(speechSeconds * 2.2));
  return {min, max};
}

export const sourceSchema = z.strictObject({
  title: z.string().trim().min(1).max(240),
  uri: z.string().trim().url().max(2000),
});
export type Source = z.infer<typeof sourceSchema>;

export const researchRecordSchema = z.strictObject({
  brief: z.string().trim().min(1),
  queries: z.array(z.string()),
  sources: z.array(sourceSchema),
});
export type ResearchRecord = z.infer<typeof researchRecordSchema>;

export function extractSources(groundingMetadata: unknown): {queries: string[]; sources: Source[]} {
  if (!groundingMetadata || typeof groundingMetadata !== 'object') return {queries: [], sources: []};
  const meta = groundingMetadata as {
    webSearchQueries?: unknown;
    groundingChunks?: Array<{web?: {title?: unknown; uri?: unknown}}>;
  };
  const queries = Array.isArray(meta.webSearchQueries)
    ? meta.webSearchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).map(q => q.trim())
    : [];
  const seen = new Set<string>();
  const sources: Source[] = [];
  for (const chunk of Array.isArray(meta.groundingChunks) ? meta.groundingChunks : []) {
    const rawUri = typeof chunk?.web?.uri === 'string' ? chunk.web.uri.trim() : '';
    if (!rawUri || seen.has(rawUri)) continue;
    let fallbackTitle = 'Web Source';
    try {
      fallbackTitle = new URL(rawUri).hostname.replace(/^www\./, '') || fallbackTitle;
    } catch {
      continue;
    }
    const rawTitle = typeof chunk?.web?.title === 'string' ? chunk.web.title.trim() : '';
    seen.add(rawUri);
    sources.push({title: (rawTitle || fallbackTitle).slice(0, 240), uri: rawUri});
  }
  return {queries, sources};
}

const cueFields = {
  segment: z.string().trim().min(2).max(12),
  wordIndex: z.number().int().nonnegative(),
};

const headlineHookScene = z.strictObject({
  ...cueFields,
  type: z.enum(['headline_hook']),
  category: z.string().trim().min(2).max(28),
  headline: z.string().trim().min(4).max(76),
  accentText: z.string().trim().min(1).max(40),
  subtext: z.string().trim().max(96),
});

const statCalloutScene = z.strictObject({
  ...cueFields,
  type: z.enum(['stat_callout']),
  kicker: z.string().trim().min(2).max(32),
  value: z.number().finite(),
  decimals: z.number().int().min(0).max(2),
  prefix: z.string().max(6),
  suffix: z.string().max(10),
  label: z.string().trim().min(3).max(68),
  deltaText: z.string().trim().max(28),
  deltaTone: z.enum(['positive', 'negative', 'neutral']),
});

const barChartScene = z.strictObject({
  ...cueFields,
  type: z.enum(['bar_chart']),
  title: z.string().trim().min(3).max(56),
  unit: z.string().trim().max(16),
  bars: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(22),
        value: z.number().finite().nonnegative(),
        displayValue: z.string().trim().min(1).max(16),
      }),
    )
    .min(2)
    .max(5),
  highlightIndex: z.number().int().nonnegative(),
});

const lineTrendScene = z.strictObject({
  ...cueFields,
  type: z.enum(['line_trend']),
  title: z.string().trim().min(3).max(56),
  points: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(14),
        value: z.number().finite(),
      }),
    )
    .min(3)
    .max(8),
  calloutIndex: z.number().int().nonnegative(),
  calloutLabel: z.string().trim().min(2).max(34),
  tone: z.enum(['positive', 'negative', 'accent']),
});

const comparisonScene = z.strictObject({
  ...cueFields,
  type: z.enum(['comparison']),
  title: z.string().trim().min(3).max(56),
  left: z.strictObject({
    heading: z.string().trim().min(2).max(24),
    metric: z.string().trim().min(1).max(20),
    detail: z.string().trim().min(3).max(68),
  }),
  right: z.strictObject({
    heading: z.string().trim().min(2).max(24),
    metric: z.string().trim().min(1).max(20),
    detail: z.string().trim().min(3).max(68),
  }),
  winner: z.enum(['left', 'right', 'none']),
});

const processFlowScene = z.strictObject({
  ...cueFields,
  type: z.enum(['process_flow']),
  title: z.string().trim().min(3).max(56),
  steps: z
    .array(
      z.strictObject({
        label: z.string().trim().min(2).max(28),
        detail: z.string().trim().min(3).max(64),
      }),
    )
    .min(2)
    .max(4),
  activeStep: z.number().int().nonnegative(),
});

const skitHookScene = z.strictObject({
  ...cueFields,
  type: z.enum(['skit_hook']),
  tag: z.string().trim().min(2).max(28),
  leftRole: z.string().trim().min(1).max(18),
  leftLine: z.string().trim().min(2).max(44),
  leftMood: z.enum(['happy', 'proud', 'confused', 'panic']),
  rightRole: z.string().trim().min(1).max(18),
  rightLine: z.string().trim().min(2).max(48),
  rightMood: z.enum(['smug', 'pointing', 'chill', 'shocked']),
  prop: z.enum(['red_chart', 'green_chart', 'cash', 'bag', 'card', 'none']),
});

export const sceneSchema = z.union([
  skitHookScene,
  headlineHookScene,
  statCalloutScene,
  barChartScene,
  lineTrendScene,
  comparisonScene,
  processFlowScene,
]);
export type SceneSpec = z.infer<typeof sceneSchema>;

export const storyboardSchema = z.strictObject({
  kicker: z.string().trim().min(2).max(36),
  scenes: z.array(sceneSchema).min(2).max(16),
});
export type Storyboard = z.infer<typeof storyboardSchema>;

const ABBREVIATIONS = /^(?:vs|v|mr|mrs|ms|dr|prof|st|inc|corp|co|ltd|est|approx|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|u\.s|u\.k|e\.u|e\.g|i\.e)\.$/i;

export function segmentScript(text: string) {
  const rawTokens = Array.from(text.matchAll(/\S+/g), m => ({
    text: m[0],
    start: m.index!,
    end: m.index! + m[0].length,
  }));
  if (!rawTokens.length) return [];

  const groups: Array<typeof rawTokens> = [];
  let current: typeof rawTokens = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    current.push(tok);
    const next = rawTokens[i + 1];
    const between = next ? text.slice(tok.end, next.start) : '';
    const hasNewline = between.includes('\n');
    const stripped = tok.text.replace(/["”')\]}]+$/g, '');
    const endsPunct = /[.!?]+$/.test(stripped);
    const isAbbrev = ABBREVIATIONS.test(stripped) || /^[A-Z]\.$/.test(stripped);

    if (!next || hasNewline || (endsPunct && !isAbbrev)) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length) groups.push(current);

  return groups.map((group, idx) => {
    const start = group[0].start;
    const end = group[group.length - 1].end;
    return {
      id: 's' + (idx + 1),
      start,
      end,
      text: text.slice(start, end),
      words: group.map((w, index) => ({
        index,
        text: w.text,
        start: w.start,
        end: w.end,
      })),
    };
  });
}
export type Segments = ReturnType<typeof segmentScript>;

export function validateStoryboard(raw: unknown, segments: Segments, skit = false): Storyboard {
  const board = storyboardSchema.parse(raw);
  if (board.scenes.length !== segments.length) {
    throw Error(`Use exactly one scene per segment (expected ${segments.length}, got ${board.scenes.length}).`);
  }
  if (skit && board.scenes[0]?.type !== 'skit_hook') {
    throw Error('First scene (s1) must use type skit_hook when skit opener is enabled.');
  }
  board.scenes.forEach((scene, i) => {
    const seg = segments[i];
    if (scene.segment !== seg.id || !seg.words[scene.wordIndex]) {
      throw Error('Invalid segment or wordIndex for ' + seg.id);
    }
    if (!skit && scene.type === 'skit_hook') {
      throw Error('skit_hook is disabled when --no-skit is set.');
    }
    if (skit && i > 0 && scene.type === 'skit_hook') {
      throw Error('Use skit_hook only on the opening scene s1; use financial infographic types for s2 onward.');
    }
    if (scene.type === 'stat_callout' && scene.deltaTone === 'positive' && scene.prefix.trim() === '-') {
      throw Error('stat_callout prefix "-" conflicts with positive deltaTone in ' + seg.id);
    }
    if (scene.type === 'bar_chart') {
      if (scene.highlightIndex >= scene.bars.length) throw Error('bar_chart highlightIndex out of range for ' + seg.id);
      if (!scene.bars.some(b => b.value > 0)) throw Error('bar_chart requires at least one positive bar value in ' + seg.id);
    }
    if (scene.type === 'line_trend' && scene.calloutIndex >= scene.points.length) {
      throw Error('line_trend calloutIndex out of range for ' + seg.id);
    }
    if (scene.type === 'process_flow' && scene.activeStep >= scene.steps.length) {
      throw Error('process_flow activeStep out of range for ' + seg.id);
    }
    if (i >= 2 && scene.type === board.scenes[i - 1].type && scene.type === board.scenes[i - 2].type) {
      throw Error('Avoid three consecutive scenes of type ' + scene.type);
    }
  });

  const distinctTypes = new Set(board.scenes.map(s => s.type)).size;
  const minDistinct = segments.length >= 4 ? 3 : 2;
  if (distinctTypes < minDistinct) {
    throw Error(`Use at least ${minDistinct} distinct scene types across the storyboard.`);
  }
  return board;
}

const alignmentSchema = z.object({
  characters: z.array(z.string().min(1)),
  character_start_times_seconds: z.array(z.number().nonnegative()),
  character_end_times_seconds: z.array(z.number().nonnegative()),
});

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function numberWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 9999) return String(n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ONES[n % 10] : '');
  if (n >= 1900 && n <= 2099 && n % 100 !== 0 && !(n >= 2000 && n <= 2009)) {
    return numberWords(Math.floor(n / 100)) + numberWords(n % 100);
  }
  if (n < 1000) return ONES[Math.floor(n / 100)] + 'hundred' + (n % 100 ? numberWords(n % 100) : '');
  return numberWords(Math.floor(n / 1000)) + 'thousand' + (n % 1000 ? numberWords(n % 1000) : '');
}

function normalizeToken(word: string): string {
  const clean = word
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^[“"'([{]+|[.,!?;:"”')\]}]+$/g, '')
    .replace(/’/g, "'")
    .replace(/-/g, '');
  if (/^\d{1,4}$/.test(clean)) return numberWords(Number(clean));
  if (/^\d{1,3}%$/.test(clean)) return numberWords(Number(clean.slice(0, -1))) + 'percent';
  return clean.replace(/\./g, '');
}

export type WordTiming = {
  segment: string;
  index: number;
  text: string;
  start: number;
  end: number;
};

export type CompiledScene = SceneSpec & {
  frame: number;
  cue: number;
};

export type Timeline = {
  kicker: string;
  theme: ThemeMode;
  frames: number;
  words: WordTiming[];
  scenes: CompiledScene[];
};

export function compile(
  text: string,
  segments: Segments,
  board: Storyboard,
  raw: unknown,
  seconds: number,
  theme: ThemeMode = 'dark',
): Timeline {
  if (!(seconds > 0 && seconds <= 60)) {
    throw Error('Speech must be within 60 seconds; saved audio retained.');
  }
  const {
    characters,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  } = alignmentSchema.parse(raw);

  if (!characters.length || starts.length !== characters.length || ends.length !== characters.length) {
    throw Error('Alignment does not match the locked narration; saved audio retained.');
  }

  const units: number[] = [];
  characters.forEach((ch, i) => {
    if (ends[i] < starts[i] || ends[i] > seconds + 0.05 || (i > 0 && (starts[i] < starts[i - 1] || ends[i] < ends[i - 1]))) {
      throw Error('Invalid speech timestamps.');
    }
    for (let j = 0; j < ch.length; j++) units.push(i);
  });

  const spoken = characters.join('');
  const tokens = Array.from(spoken.matchAll(/\S+/g));
  let cursor = 0;

  const words: WordTiming[] = segments.flatMap(s =>
    s.words.map(w => {
      let start = w.start;
      let end = w.end;
      if (spoken !== text) {
        const target = normalizeToken(w.text);
        const stripped = w.text.replace(/^[“"'([{]+|[.,!?;:"”')\]}]+$/g, '');
        const expandable = /^[A-Z.&]{2,6}$/.test(stripped) || /\d|%|\$/.test(stripped) || stripped.includes('-');
        const first = tokens[cursor];
        let matched = '';
        do {
          const part = tokens[cursor++];
          if (!part) throw Error('Alignment does not match the locked narration.');
          matched += normalizeToken(part[0]);
          end = part.index! + part[0].length;
        } while (expandable && matched !== target && target.startsWith(matched));
        if (matched !== target) throw Error('Alignment does not match the locked narration.');
        start = first.index!;
      }
      return {
        segment: s.id,
        index: w.index,
        text: w.text,
        start: starts[units[start]],
        end: ends[units[end - 1]],
      };
    }),
  );

  if (spoken !== text && cursor !== tokens.length) {
    throw Error('Unexpected trailing speech in alignment.');
  }

  const scenes: CompiledScene[] = board.scenes.map((scene, i) => {
    const first = words.find(w => w.segment === scene.segment)!;
    const cue = words.find(w => w.segment === scene.segment && w.index === scene.wordIndex)!;
    return {
      ...scene,
      frame: i === 0 ? 0 : Math.round(first.start * 30),
      cue: Math.round(cue.start * 30),
    };
  });

  return {
    kicker: board.kicker,
    theme,
    frames: Math.min(1800, Math.ceil(seconds * 30) + 15),
    words,
    scenes,
  };
}
