import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  projectDocumentSchema,
  storageKeys,
  type ProjectDocument,
} from '../src/cloud/contracts';
import {
  claimPendingRun,
  executeStudioRun,
  RunConflictError,
  type StudioPipelineDeps,
} from '../src/cloud/orchestrator';
import {normalizePostPackage, pickCoverFrame} from '../src/cloud/renderer';
import {LocalDiskStudioStorage} from '../src/cloud/storage';
import {showcaseTimeline} from '../src/ExplainerVideo';
import {inputSchema, type Storyboard} from '../src/pipeline/lesson';

// Valid ~60-word script matching 25s wordBudgetForDuration (54..77 words) across 4 sentences
const SAMPLE_60W_SCRIPT =
  'A friend brags about saving twenty dollars on bulk snacks at Costco today. ' +
  'Costco barely makes any profit selling groceries because store markups stay strictly capped at fourteen percent. ' +
  'Instead, annual membership fees generate four point eight billion dollars of nearly pure operating profit every single year. ' +
  'Those recurring fees subsidize rock bottom prices, locking in ninety three percent renewals.';

const SAMPLE_BOARD_A: Storyboard = {
  kicker: 'RETAIL ECONOMICS',
  scenes: [
    {
      segment: 's1',
      wordIndex: 5,
      type: 'skit_hook',
      tag: 'RETAIL STRATEGY',
      leftRole: 'Shopper',
      leftLine: 'Saved $20 on bulk snacks!',
      leftMood: 'proud',
      rightRole: 'CFO',
      rightLine: 'Your $65 card is our real profit.',
      rightMood: 'smug',
      prop: 'bag',
    },
    {
      segment: 's2',
      wordIndex: 8,
      type: 'bar_chart',
      title: 'Retail Markup Cap (%)',
      unit: '%',
      bars: [
        {label: 'Costco Cap', value: 14, displayValue: '14%'},
        {label: 'Supermarket', value: 26, displayValue: '26%'},
      ],
      highlightIndex: 0,
    },
    {
      segment: 's3',
      wordIndex: 5,
      type: 'stat_callout',
      kicker: 'ANNUAL FEE PROFIT',
      value: 4.8,
      decimals: 1,
      prefix: '$',
      suffix: 'B',
      label: 'High-margin membership fee revenue.',
      deltaText: '+7.6% YoY',
      deltaTone: 'positive',
    },
    {
      segment: 's4',
      wordIndex: 7,
      type: 'line_trend',
      title: 'Renewal Rate (%)',
      points: [
        {label: '2022', value: 91.5},
        {label: '2023', value: 92.4},
        {label: '2024', value: 93.0},
      ],
      calloutIndex: 2,
      calloutLabel: '93.0% Peak',
      tone: 'positive',
    },
  ],
};

function makeExactAlignment(text: string) {
  const chars = [...text];
  return {
    characters: chars,
    character_start_times_seconds: chars.map((_, i) => i * 0.05),
    character_end_times_seconds: chars.map((_, i) => (i + 1) * 0.05),
  };
}

function createMockDeps(counters: {
  gemini: number;
  tts: number;
  renders: string[];
  failResearchQuota?: boolean;
}): StudioPipelineDeps {
  return {
    env: {
      GEMINI_API_KEY: 'fake-gem-key',
      GEMINI_MODEL: 'gemini-2.5-flash',
      ELEVENLABS_API_KEY: 'fake-tts-key',
      ELEVENLABS_MODEL_ID: 'eleven_flash_v2_5',
      ELEVENLABS_MALE_VOICE_ID: 'voice-male-1',
      ELEVENLABS_FEMALE_VOICE_ID: 'voice-female-1',
    },
    createGemini: (_env, onCall) => ({
      research: async () => {
        onCall();
        counters.gemini++;
        if (counters.failResearchQuota) {
          throw new Error('Gemini search grounding on gemini-2.5-flash failed (HTTP 429).');
        }
        return {
          brief: 'Costco collects $4.8B in membership fees with a 14% markup cap and 93% renewal rate.',
          queries: ['Costco membership profit 10-K'],
          sources: [{title: 'investor.costco.com', uri: 'https://investor.costco.com/fy24'}],
        };
      },
      script: async () => {
        onCall();
        counters.gemini++;
        return SAMPLE_60W_SCRIPT;
      },
      storyboard: async () => {
        onCall();
        counters.gemini++;
        return JSON.stringify(SAMPLE_BOARD_A);
      },
      postPackage: async () => {
        onCall();
        counters.gemini++;
        return JSON.stringify({
          title: 'Costco $4.8B Membership Engine',
          caption: 'Groceries are just the hook—membership fees drive the profit.',
          hashtags: ['uniteconomics', '#Investing', '#costco'],
        });
      },
    }),
    synthesizeSpeech: async text => {
      counters.tts++;
      return {
        audio_base64: Buffer.from('fake-mp3-audio-payload').toString('base64'),
        alignment: makeExactAlignment(text),
        normalized_alignment: null,
      };
    },
    measureAudioSeconds: () => 24.5,
    renderMedia: async opts => {
      counters.renders.push(`${opts.quality}:${opts.timeline.theme}`);
      const videoFilename = opts.quality === 'final' ? 'video-final.mp4' : 'video-draft.mp4';
      const videoKey = storageKeys.runMedia(opts.projectId, opts.runId, videoFilename);
      await opts.storage.putBinary(videoKey, Buffer.from(`mp4-${opts.quality}`), 'video/mp4');
      let coverKey: string | null = null;
      if (opts.renderCover) {
        coverKey = storageKeys.runMedia(opts.projectId, opts.runId, 'cover.jpg');
        await opts.storage.putBinary(coverKey, Buffer.from('jpg-cover'), 'image/jpeg');
      }
      return {
        videoKey,
        coverKey,
        coverFrame: opts.coverFrame ?? pickCoverFrame(opts.timeline),
      };
    },
  };
}

test('normalizePostPackage and pickCoverFrame sanitize tags and bound cover frames', () => {
  const pkg = normalizePostPackage(
    {
      title: 'Costco Secret',
      caption: 'Pure fee profit.',
      hashtags: ['costco', '#Investing!', '#costco'],
    },
    'Fallback Topic',
  );
  assert.deepEqual(pkg.hashtags, ['#costco', '#Investing']);
  const frame = pickCoverFrame(showcaseTimeline);
  assert.ok(frame >= 0 && frame < showcaseTimeline.frames);
});

test('orchestrator runs generate, zero-TTS reroll, zero-AI theme switch, 1080p upgrade, and search-quota recovery', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finmotion-orch-'));
  try {
    const storage = new LocalDiskStudioStorage(dir);
    const projectId = 'proj_orchtest01';
    const now = new Date().toISOString();

    const initialDoc: ProjectDocument = projectDocumentSchema.parse({
      schemaVersion: 1,
      id: projectId,
      topic: 'How Costco makes most of its profit from memberships',
      settings: {duration: 25, voice: 'male', theme: 'dark', skit: true, research: true},
      activeRunId: null,
      pendingRunId: null,
      lastError: null,
      publish: {},
      createdAt: now,
      updatedAt: now,
    });
    await storage.putJsonConditional(storageKeys.projectDoc(projectId), initialDoc, {
      ifNoneMatchStar: true,
    });

    // 1. Full Generate (Draft)
    const counters = {gemini: 0, tts: 0, renders: [] as string[]};
    const deps = createMockDeps(counters);
    const lesson = inputSchema.parse({topic: initialDoc.topic, duration: 25});
    const {run: run1} = await claimPendingRun({
      storage,
      projectId,
      mode: 'generate',
      input: lesson,
    });

    // Concurrent claim while run1 is pending must throw 409 RunConflictError
    await assert.rejects(
      () => claimPendingRun({storage, projectId, mode: 'generate', input: lesson}),
      RunConflictError,
    );

    const verified1 = await executeStudioRun({storage, projectId, runId: run1.id, deps});
    assert.equal(verified1.stage, 'verified');
    assert.equal(counters.gemini, 4); // research + script + storyboard + postPackage
    assert.equal(counters.tts, 1);
    assert.deepEqual(counters.renders, ['draft:dark']);

    // 2. Re-roll Visuals Only -> MUST spend 1 Gemini call and 0 ElevenLabs TTS calls!
    counters.gemini = 0;
    counters.tts = 0;
    const {run: run2} = await claimPendingRun({
      storage,
      projectId,
      mode: 'reroll_storyboard',
      input: lesson,
    });
    const verified2 = await executeStudioRun({storage, projectId, runId: run2.id, deps});
    assert.equal(verified2.stage, 'verified');
    assert.equal(counters.gemini, 1);
    assert.equal(counters.tts, 0);
    assert.equal(verified2.metrics.elevenLabsCalls, 0);
    // Old run1 draft video purged after run2 promoted
    assert.equal(await storage.headObject(storageKeys.runMedia(projectId, run1.id, 'video-draft.mp4')), null);

    // 3. Switch Theme ('dark' -> 'light') -> MUST spend 0 Gemini calls and 0 ElevenLabs TTS calls!
    counters.gemini = 0;
    counters.tts = 0;
    const {run: run3} = await claimPendingRun({
      storage,
      projectId,
      mode: 'reroll_theme',
      input: {...lesson, theme: 'light'},
    });
    const verified3 = await executeStudioRun({storage, projectId, runId: run3.id, deps});
    assert.equal(verified3.timeline?.theme, 'light');
    assert.equal(counters.gemini, 0);
    assert.equal(counters.tts, 0);

    // 4. Upgrade Draft -> 1080p Final -> MUST spend 0 Gemini calls and 0 ElevenLabs TTS calls!
    counters.gemini = 0;
    counters.tts = 0;
    const {run: runUpgrade} = await claimPendingRun({
      storage,
      projectId,
      mode: 'upgrade_final',
      input: {...lesson, theme: 'light', quality: 'final'},
    });
    const upgraded = await executeStudioRun({storage, projectId, runId: runUpgrade.id, deps});
    assert.equal(counters.gemini, 0);
    assert.equal(counters.tts, 0);
    assert.ok(upgraded.media.finalVideoKey);
    assert.ok(await storage.headObject(upgraded.media.finalVideoKey!));

    // Regression check: polling the upgrade runId right after completion must return stage='verified' (not 404!)
    const polledUpgradeArtifact = await storage.getJsonWithEtag<{stage: string; sandbox: {progress: number}}>(
      storageKeys.runArtifacts(projectId, runUpgrade.id),
    );
    assert.ok(polledUpgradeArtifact, 'Polled upgrade run artifact must remain readable for UI completion poll');
    assert.equal(polledUpgradeArtifact.data.stage, 'verified');
    assert.equal(polledUpgradeArtifact.data.sandbox.progress, 1);

    // 5. Failed regeneration on Search 429 sets SEARCH_GROUNDING_QUOTA AND preserves previous activeRunId!
    const failDeps = createMockDeps({...counters, failResearchQuota: true});
    const {run: runFail} = await claimPendingRun({
      storage,
      projectId,
      mode: 'generate',
      input: lesson,
    });
    await assert.rejects(() =>
      executeStudioRun({storage, projectId, runId: runFail.id, deps: failDeps}),
    );

    const projAfterFail = (
      await storage.getJsonWithEtag<ProjectDocument>(storageKeys.projectDoc(projectId))
    )!.data;
    assert.equal(projAfterFail.activeRunId, run3.id); // Previous verified 1080p run untouched!
    assert.equal(projAfterFail.pendingRunId, null);
    assert.equal(projAfterFail.lastError?.code, 'SEARCH_GROUNDING_QUOTA');
    assert.equal(projAfterFail.lastError?.recoveryAction, 'CONTINUE_WITHOUT_RESEARCH');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
