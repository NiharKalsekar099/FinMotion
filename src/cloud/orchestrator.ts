import {createHash, randomUUID} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseEnv} from 'node:util';
import {
  projectDocumentSchema,
  runArtifactsSchema,
  storageKeys,
  type PostPackage,
  type ProjectDocument,
  type RunArtifactsDocument,
  type RunError,
  type RunMode,
  type RunStage,
} from './contracts';
import {
  measureAudioBufferSeconds,
  normalizePostPackage,
  pickCoverFrame,
  renderStudioMedia,
  type RenderStudioMediaOptions,
  type RenderStudioMediaResult,
} from './renderer';
import {
  PreconditionFailedError,
  promoteVerifiedRun,
  upsertProjectIndexSummary,
  type StudioStorage,
} from './storage';
import {
  compile,
  researchRecordSchema,
  segmentScript,
  validateStoryboard,
  wordBudgetForDuration,
  type LessonInput,
  type ResearchRecord,
  type Segments,
  type Timeline,
} from '../pipeline/lesson';
import {gemini, required, timedSpeech} from '../pipeline/providers';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class RunConflictError extends Error {
  readonly statusCode = 409;
  constructor(message = 'A generation or upgrade run is already active for this project.') {
    super(message);
    this.name = 'RunConflictError';
  }
}

export interface TimedSpeechPayload {
  audio_base64: string;
  alignment: unknown;
  normalized_alignment: unknown;
}

export interface StudioGeminiClient {
  research: (topic: string) => Promise<ResearchRecord>;
  script: (
    input: LessonInput,
    researchBrief: string,
    min: number,
    max: number,
    feedback: string,
  ) => Promise<string>;
  storyboard: (
    topic: string,
    segments: Segments,
    researchBrief: string,
    skit: boolean,
    feedback: string,
  ) => Promise<string>;
  postPackage: (topic: string, narration: string, kicker: string) => Promise<string>;
}

export interface StudioPipelineDeps {
  env?: Record<string, string | undefined>;
  createGemini?: (env: Record<string, string | undefined>, onCall: () => void) => StudioGeminiClient;
  synthesizeSpeech?: (
    text: string,
    voiceId: string,
    modelId: string,
    apiKey: string,
  ) => Promise<TimedSpeechPayload>;
  measureAudioSeconds?: (audioBytes: Buffer) => number;
  renderMedia?: (opts: RenderStudioMediaOptions) => Promise<RenderStudioMediaResult>;
}

function loadMergedEnv(override?: Record<string, string | undefined>): Record<string, string | undefined> {
  if (override) return override;
  const dotEnv = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
  return {...dotEnv, ...process.env};
}

export function classifyPipelineError(err: unknown, failedStage: RunStage): RunError {
  const message = err instanceof Error ? err.message : String(err);
  if (/search grounding/i.test(message) || (failedStage === 'research' && /429|quota/i.test(message))) {
    return {
      code: 'SEARCH_GROUNDING_QUOTA',
      message,
      failedStage,
      retryable: true,
      recoveryAction: 'CONTINUE_WITHOUT_RESEARCH',
    };
  }
  if (/ElevenLabs HTTP (401|402|429)|quota_exceeded/i.test(message)) {
    return {
      code: 'ELEVENLABS_QUOTA_EXCEEDED',
      message,
      failedStage,
      retryable: false,
    };
  }
  if (failedStage === 'script' || failedStage === 'storyboard') {
    return {
      code: 'GEMINI_VALIDATION_EXHAUSTED',
      message,
      failedStage,
      retryable: true,
    };
  }
  if (failedStage === 'render') {
    return {
      code: 'ERR_RENDER_502',
      message,
      failedStage,
      retryable: true,
      recoveryAction: 'RETRY_RENDER',
    };
  }
  return {
    code: 'PIPELINE_FAILED',
    message,
    failedStage,
    retryable: true,
  };
}

export async function claimPendingRun(opts: {
  storage: StudioStorage;
  projectId: string;
  mode: RunMode;
  input: LessonInput;
  runId?: string;
}): Promise<{project: ProjectDocument; run: RunArtifactsDocument}> {
  const {storage, projectId, mode, input} = opts;
  const runId = opts.runId ?? `run-${randomUUID()}`;
  const now = new Date().toISOString();

  const updatedProject = await storage.updateJsonAtomic<ProjectDocument>(
    storageKeys.projectDoc(projectId),
    current => {
      if (!current) throw new Error('Project not found.');
      const parsed = projectDocumentSchema.parse(current);
      if (parsed.pendingRunId) {
        throw new RunConflictError();
      }
      return {
        ...parsed,
        topic: input.topic,
        settings: {
          duration: input.duration,
          voice: input.voice,
          theme: input.theme,
          skit: input.skit,
          research: input.research,
        },
        pendingRunId: runId,
        lastError: null,
        updatedAt: now,
      };
    },
  );

  const initialRun: RunArtifactsDocument = runArtifactsSchema.parse({
    schemaVersion: 1,
    id: runId,
    projectId,
    mode,
    stage: 'queued',
    sandbox: {sandboxId: null, renderId: null, progress: 0},
    media: {
      voiceoverKey: null,
      draftVideoKey: null,
      finalVideoKey: null,
      coverKey: null,
      audioDurationSec: null,
      coverFrame: 30,
    },
    input,
    research: null,
    sources: [],
    narration: null,
    narrationHash: null,
    speechCacheKey: null,
    segments: null,
    storyboard: null,
    timeline: null,
    postPackage: null,
    metrics: {
      geminiModel: null,
      voiceModel: null,
      geminiCalls: 0,
      elevenLabsCalls: 0,
      speechCacheHit: false,
      elapsedMs: 0,
    },
    error: null,
    createdAt: now,
    updatedAt: now,
  });

  await storage.putJsonConditional(storageKeys.runArtifacts(projectId, runId), initialRun, {
    ifNoneMatchStar: true,
  });

  await upsertProjectIndexSummary(storage, {
    id: updatedProject.id,
    topic: updatedProject.topic,
    kicker: 'SYNTHESIZING',
    duration: updatedProject.settings.duration,
    theme: updatedProject.settings.theme,
    status: 'generating',
    publishStatus: updatedProject.publish.status,
    activeRunId: updatedProject.activeRunId,
    updatedAt: now,
  });

  return {project: updatedProject, run: initialRun};
}

async function resolveTimedSpeechWithCache(opts: {
  storage: StudioStorage;
  runId: string;
  text: string;
  voiceId: string;
  modelId: string;
  apiKeyGetter: () => string;
  synthesize: (text: string, voice: string, model: string, key: string) => Promise<TimedSpeechPayload>;
  onApiCall: () => void;
}): Promise<{speech: TimedSpeechPayload; cacheKey: string; cacheHit: boolean}> {
  const {storage, runId, text, voiceId, modelId, apiKeyGetter, synthesize, onApiCall} = opts;
  const cacheKey = sha256(JSON.stringify([text, voiceId, modelId, 'mp3_44100_128']));
  const r2CachePath = storageKeys.speechCache(cacheKey);

  // 1. Check Studio Storage speech cache (R2 or .studio-data/)
  const cached = await storage.getJsonWithEtag<TimedSpeechPayload>(r2CachePath);
  if (cached?.data?.audio_base64) {
    return {speech: cached.data, cacheKey, cacheHit: true};
  }

  // 2. Also check local CLI cache (`runs/.speech/<hash>/timed.json`) so existing CLI voiceovers cost 0 credits
  const legacyCliCache = resolve(/* turbopackIgnore: true */ 'runs', '.speech', cacheKey, 'timed.json');
  if (existsSync(legacyCliCache)) {
    const legacy = JSON.parse(readFileSync(legacyCliCache, 'utf8')) as TimedSpeechPayload;
    if (legacy?.audio_base64) {
      await storage.updateJsonAtomic(r2CachePath, () => legacy);
      return {speech: legacy, cacheKey, cacheHit: true};
    }
  }

  // 3. Acquire distributed lock to prevent duplicate ElevenLabs billing
  const lockKey = storageKeys.speechLock(cacheKey);
  let acquired = false;
  for (let i = 0; i < 2 && !acquired; i++) {
    try {
      await storage.putJsonConditional(
        lockKey,
        {runId, createdAtMs: Date.now()},
        {ifNoneMatchStar: true},
      );
      acquired = true;
    } catch (err) {
      if (!(err instanceof PreconditionFailedError)) throw err;
      const existingLock = await storage.getJsonWithEtag<{createdAtMs: number}>(lockKey);
      if (existingLock && Date.now() - existingLock.data.createdAtMs > 180_000) {
        await storage.deleteKey(lockKey);
        continue;
      }
      // Wait for sibling synthesizer
      for (let waitIdx = 0; waitIdx < 15; waitIdx++) {
        await sleep(1000);
        const ready = await storage.getJsonWithEtag<TimedSpeechPayload>(r2CachePath);
        if (ready?.data?.audio_base64) {
          return {speech: ready.data, cacheKey, cacheHit: true};
        }
      }
      throw new Error('Speech synthesis already pending for identical narration. Retry shortly.');
    }
  }

  const apiKey = apiKeyGetter();
  onApiCall();
  try {
    const speech = await synthesize(text, voiceId, modelId, apiKey);
    await storage.updateJsonAtomic(r2CachePath, () => speech);
    await storage.deleteKey(lockKey);
    return {speech, cacheKey, cacheHit: false};
  } catch (err) {
    if (/^ElevenLabs HTTP 4\d\d/.test((err as Error).message)) {
      await storage.deleteKey(lockKey);
    }
    throw err;
  }
}

export async function executeStudioRun(opts: {
  storage: StudioStorage;
  projectId: string;
  runId: string;
  deps?: StudioPipelineDeps;
}): Promise<RunArtifactsDocument> {
  const {storage, projectId, runId, deps} = opts;
  const env = loadMergedEnv(deps?.env);
  const createGemini = deps?.createGemini ?? gemini;
  const synthesizeSpeech = deps?.synthesizeSpeech ?? timedSpeech;
  const probeSeconds = deps?.measureAudioSeconds ?? measureAudioBufferSeconds;
  const renderMediaFn = deps?.renderMedia ?? renderStudioMedia;

  const startedMs = Date.now();
  const runKey = storageKeys.runArtifacts(projectId, runId);
  const initialEntry = await storage.getJsonWithEtag<RunArtifactsDocument>(runKey);
  if (!initialEntry) {
    throw new Error(`Run artifacts "${runId}" not found.`);
  }
  let state = runArtifactsSchema.parse(initialEntry.data);
  let currentStage: RunStage = 'queued';

  const persistStage = async (patch: Partial<RunArtifactsDocument>) => {
    if (patch.stage) currentStage = patch.stage;
    state = await storage.updateJsonAtomic<RunArtifactsDocument>(runKey, cur => {
      const base = cur ? runArtifactsSchema.parse(cur) : state;
      return {
        ...base,
        ...patch,
        metrics: {
          ...base.metrics,
          ...(patch.metrics ?? {}),
          elapsedMs: Date.now() - startedMs,
        },
        updatedAt: new Date().toISOString(),
      };
    });
  };

  try {
    const projEntry = await storage.getJsonWithEtag<ProjectDocument>(storageKeys.projectDoc(projectId));
    if (!projEntry) throw new Error('Project not found.');
    const project = projectDocumentSchema.parse(projEntry.data);

    // Load activeRun if needed for zero-TTS reroll or 1080p upgrade
    let baseRun: RunArtifactsDocument | null = null;
    if (project.activeRunId) {
      const activeEntry = await storage.getJsonWithEtag<RunArtifactsDocument>(
        storageKeys.runArtifacts(projectId, project.activeRunId),
      );
      if (activeEntry) baseRun = runArtifactsSchema.parse(activeEntry.data);
    }

    let geminiCalls = 0;
    let elevenLabsCalls = 0;
    const getGemini = () =>
      createGemini(env, () => {
        geminiCalls++;
      });

    // =========================================================================
    // MODE A: Upgrade Draft -> 1080p Final (0 Gemini calls, 0 ElevenLabs calls)
    // =========================================================================
    if (state.mode === 'upgrade_final') {
      if (!baseRun || !baseRun.timeline || !baseRun.media.voiceoverKey || !baseRun.media.audioDurationSec) {
        throw new Error('No verified draft run available to upgrade.');
      }
      const audioObj = await storage.getBinary(baseRun.media.voiceoverKey);
      if (!audioObj) throw new Error('Stored voiceover audio missing for 1080p upgrade.');

      await persistStage({
        stage: 'render',
        research: baseRun.research,
        sources: baseRun.sources,
        narration: baseRun.narration,
        narrationHash: baseRun.narrationHash,
        speechCacheKey: baseRun.speechCacheKey,
        segments: baseRun.segments,
        storyboard: baseRun.storyboard,
        timeline: baseRun.timeline,
        postPackage: baseRun.postPackage,
        media: {...baseRun.media},
      });

      // Render 1080p into the EXISTING activeRunId so draft & final coexist without re-uploading audio!
      const targetRunId = baseRun.id;
      const rendered = await renderMediaFn({
        projectId,
        runId: targetRunId,
        timeline: baseRun.timeline,
        audioBytes: audioObj.bytes,
        audioDurationSec: baseRun.media.audioDurationSec,
        quality: 'final',
        renderCover: !baseRun.media.coverKey,
        coverFrame: baseRun.media.coverFrame,
        storage,
        onProgress: async p => {
          await persistStage({sandbox: {sandboxId: null, renderId: null, progress: p}});
        },
      });

      const upgradedBase: RunArtifactsDocument = {
        ...baseRun,
        input: {...baseRun.input, quality: 'final'},
        media: {
          ...baseRun.media,
          finalVideoKey: rendered.videoKey,
          coverKey: rendered.coverKey ?? baseRun.media.coverKey,
        },
        updatedAt: new Date().toISOString(),
      };

      // Mark the polled upgrade runId as 'verified' BEFORE promoting so UI polling receives 200 { stage: "verified" }
      if (runId !== targetRunId) {
        await persistStage({
          stage: 'verified',
          sandbox: {sandboxId: null, renderId: null, progress: 1},
          media: upgradedBase.media,
          error: null,
        });
      }

      // Promote upgradedBase in-place and clear pendingRunId
      await promoteVerifiedRun(storage, projectId, upgradedBase);
      await storage.updateJsonAtomic<ProjectDocument>(storageKeys.projectDoc(projectId), cur => ({
        ...cur!,
        pendingRunId: null,
      }));
      return upgradedBase;
    }

    // =========================================================================
    // MODE B: Switch Theme ('dark' <-> 'light') (0 Gemini calls, 0 TTS calls)
    // =========================================================================
    if (state.mode === 'reroll_theme') {
      if (!baseRun || !baseRun.timeline || !baseRun.media.voiceoverKey || !baseRun.media.audioDurationSec) {
        throw new Error('No active run available to switch theme.');
      }
      const audioObj = await storage.getBinary(baseRun.media.voiceoverKey);
      if (!audioObj) throw new Error('Cached voiceover audio not found.');

      const nextTheme = state.input.theme;
      const updatedTimeline: Timeline = {
        ...baseRun.timeline,
        theme: nextTheme,
      };
      const voiceoverKey = storageKeys.runMedia(projectId, runId, 'voiceover.mp3');
      await storage.putBinary(voiceoverKey, audioObj.bytes, 'audio/mpeg');

      await persistStage({
        stage: 'render',
        research: baseRun.research,
        sources: baseRun.sources,
        narration: baseRun.narration,
        narrationHash: baseRun.narrationHash,
        speechCacheKey: baseRun.speechCacheKey,
        segments: baseRun.segments,
        storyboard: baseRun.storyboard,
        timeline: updatedTimeline,
        postPackage: baseRun.postPackage,
        media: {
          voiceoverKey,
          draftVideoKey: null,
          finalVideoKey: null,
          coverKey: null,
          audioDurationSec: baseRun.media.audioDurationSec,
          coverFrame: baseRun.media.coverFrame,
        },
        metrics: {
          ...baseRun.metrics,
          geminiCalls: 0,
          elevenLabsCalls: 0,
          speechCacheHit: true,
          elapsedMs: 0,
        },
      });

      const rendered = await renderMediaFn({
        projectId,
        runId,
        timeline: updatedTimeline,
        audioBytes: audioObj.bytes,
        audioDurationSec: baseRun.media.audioDurationSec,
        quality: 'draft',
        renderCover: true,
        coverFrame: baseRun.media.coverFrame,
        storage,
        onProgress: async p => {
          await persistStage({sandbox: {sandboxId: null, renderId: null, progress: p}});
        },
      });

      const completed: RunArtifactsDocument = {
        ...state,
        stage: 'verified',
        media: {
          ...state.media,
          voiceoverKey,
          draftVideoKey: rendered.videoKey,
          coverKey: rendered.coverKey,
          coverFrame: rendered.coverFrame,
        },
      };
      await promoteVerifiedRun(storage, projectId, completed);
      return completed;
    }

    // =========================================================================
    // MODE C: Re-roll Visuals Only (1 Gemini call, 0 ElevenLabs TTS calls)
    // =========================================================================
    if (state.mode === 'reroll_storyboard') {
      if (
        !baseRun ||
        !baseRun.narration ||
        !baseRun.segments ||
        !baseRun.speechCacheKey ||
        !baseRun.media.voiceoverKey ||
        !baseRun.media.audioDurationSec
      ) {
        throw new Error('No locked narration and cached voiceover available to re-roll visuals.');
      }

      const cachedSpeech = await storage.getJsonWithEtag<TimedSpeechPayload>(
        storageKeys.speechCache(baseRun.speechCacheKey),
      );
      const audioObj = await storage.getBinary(baseRun.media.voiceoverKey);
      if (!cachedSpeech || !audioObj) {
        throw new Error('Cached voice alignment missing; run full Regenerate instead.');
      }

      await persistStage({
        stage: 'storyboard',
        research: baseRun.research,
        sources: baseRun.sources,
        narration: baseRun.narration,
        narrationHash: baseRun.narrationHash,
        speechCacheKey: baseRun.speechCacheKey,
        segments: baseRun.segments,
        postPackage: baseRun.postPackage,
      });

      const director = getGemini();
      const brief =
        baseRun.research?.brief ?? 'Use verified figures and causal explanations from the narration.';
      let board = null;
      let feedback = 'Choose a noticeably fresh combination of chart and infographic layouts.';
      for (let attempt = 0; attempt < 3; attempt++) {
        const reply = await director.storyboard(
          state.input.topic,
          baseRun.segments,
          brief,
          state.input.skit,
          feedback,
        );
        try {
          board = validateStoryboard(JSON.parse(reply), baseRun.segments, state.input.skit);
          break;
        } catch (e) {
          feedback = (e as Error).message.slice(0, 1000);
        }
      }
      if (!board) throw new Error('Storyboard validation: ' + feedback);

      await persistStage({
        stage: 'timing',
        storyboard: board,
        metrics: {...state.metrics, geminiCalls, elevenLabsCalls: 0, speechCacheHit: true},
      });

      const timeline = compile(
        baseRun.narration,
        baseRun.segments,
        board,
        cachedSpeech.data.alignment ?? cachedSpeech.data.normalized_alignment,
        baseRun.media.audioDurationSec,
        state.input.theme,
      );

      const voiceoverKey = storageKeys.runMedia(projectId, runId, 'voiceover.mp3');
      await storage.putBinary(voiceoverKey, audioObj.bytes, 'audio/mpeg');
      const coverFrame = pickCoverFrame(timeline);

      await persistStage({
        stage: 'render',
        timeline,
        media: {
          voiceoverKey,
          draftVideoKey: null,
          finalVideoKey: null,
          coverKey: null,
          audioDurationSec: baseRun.media.audioDurationSec,
          coverFrame,
        },
      });

      const rendered = await renderMediaFn({
        projectId,
        runId,
        timeline,
        audioBytes: audioObj.bytes,
        audioDurationSec: baseRun.media.audioDurationSec,
        quality: 'draft',
        renderCover: true,
        coverFrame,
        storage,
        onProgress: async p => {
          await persistStage({sandbox: {sandboxId: null, renderId: null, progress: p}});
        },
      });

      const completed: RunArtifactsDocument = {
        ...state,
        stage: 'verified',
        media: {
          ...state.media,
          voiceoverKey,
          draftVideoKey: rendered.videoKey,
          coverKey: rendered.coverKey,
          coverFrame: rendered.coverFrame,
        },
        metrics: {
          ...state.metrics,
          geminiModel: env.GEMINI_MODEL ?? null,
          geminiCalls,
          elevenLabsCalls: 0,
          speechCacheHit: true,
          elapsedMs: Date.now() - startedMs,
        },
      };
      await promoteVerifiedRun(storage, projectId, completed);
      return completed;
    }

    // =========================================================================
    // MODE D: Full End-to-End Generation ('generate')
    // =========================================================================
    const lesson = state.input;

    // Stage 1: Research Grounding
    await persistStage({
      stage: 'research',
      metrics: {...state.metrics, geminiModel: env.GEMINI_MODEL ?? null},
    });
    let researchData: ResearchRecord;
    if (lesson.research) {
      const res = await getGemini().research(lesson.topic);
      researchData = researchRecordSchema.parse(res);
    } else {
      researchData = {
        brief: 'Research grounding disabled (--no-research). Use established financial and economic facts.',
        queries: [],
        sources: [],
      };
    }

    // Stage 2: Calibrated Scriptwriting & Sentence Tokenization
    await persistStage({
      stage: 'script',
      research: researchData,
      sources: researchData.sources,
      metrics: {...state.metrics, geminiCalls},
    });

    const {min, max} = wordBudgetForDuration(lesson.duration);
    const writer = getGemini();
    let narrationText: string | null = null;
    let scriptFeedback = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      const draft = await writer.script(lesson, researchData.brief, min, max, scriptFeedback);
      const wordLen = draft.split(/\s+/).filter(Boolean).length;
      const segCount = segmentScript(draft).length;
      if (wordLen >= min && wordLen <= max && segCount >= 2 && !/^```|^#|^\s*[-*]\s/m.test(draft)) {
        narrationText = draft;
        break;
      }
      scriptFeedback = `Previous draft had ${wordLen} words across ${segCount} sentences. Stay strictly within ${min}–${max} words and at least 2 plain sentences without bullet lists or markdown.`;
    }
    if (!narrationText) {
      throw new Error('Script outside the target word budget after 3 revisions.');
    }

    const segments = segmentScript(narrationText);
    const narrationHash = sha256(narrationText);

    // Stage 3: DFA-Slimmed Storyboard & Local Zod Diversity Repair
    await persistStage({
      stage: 'storyboard',
      narration: narrationText,
      narrationHash,
      segments,
      metrics: {...state.metrics, geminiCalls},
    });

    const director = getGemini();
    let board = null;
    let boardFeedback = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      const reply = await director.storyboard(
        lesson.topic,
        segments,
        researchData.brief,
        lesson.skit,
        boardFeedback,
      );
      try {
        board = validateStoryboard(JSON.parse(reply), segments, lesson.skit);
        break;
      } catch (e) {
        boardFeedback = (e as Error).message.slice(0, 1000);
      }
    }
    if (!board) {
      throw new Error('Storyboard validation: ' + boardFeedback);
    }

    // Stage 3b: Instagram Post Package (Title, Caption, Hashtags)
    await persistStage({
      stage: 'post_package',
      storyboard: board,
      metrics: {...state.metrics, geminiCalls},
    });
    let postPkg: PostPackage;
    try {
      const pkgReply = await getGemini().postPackage(lesson.topic, narrationText, board.kicker);
      postPkg = normalizePostPackage(JSON.parse(pkgReply), lesson.topic);
    } catch {
      postPkg = normalizePostPackage({}, lesson.topic);
    }

    // Stage 4: ElevenLabs Character-Aligned Speech (Content-Addressed Cache)
    const voiceId = required(env, 'ELEVENLABS_' + lesson.voice.toUpperCase() + '_VOICE_ID');
    const voiceModel = required(env, 'ELEVENLABS_MODEL_ID');
    await persistStage({
      stage: 'speech',
      postPackage: postPkg,
      metrics: {...state.metrics, geminiCalls, voiceModel},
    });

    const {speech, cacheKey, cacheHit} = await resolveTimedSpeechWithCache({
      storage,
      runId,
      text: narrationText,
      voiceId,
      modelId: voiceModel,
      apiKeyGetter: () => required(env, 'ELEVENLABS_API_KEY'),
      synthesize: synthesizeSpeech,
      onApiCall: () => {
        elevenLabsCalls++;
      },
    });

    const audioBytes = Buffer.from(speech.audio_base64, 'base64');
    const voiceoverKey = storageKeys.runMedia(projectId, runId, 'voiceover.mp3');
    await storage.putBinary(voiceoverKey, audioBytes, 'audio/mpeg');

    // Stage 5: Audio-Master-Clock to 30fps Frame Compiler
    await persistStage({
      stage: 'timing',
      speechCacheKey: cacheKey,
      metrics: {
        ...state.metrics,
        geminiCalls,
        elevenLabsCalls,
        speechCacheHit: cacheHit,
        voiceModel,
      },
    });

    const mp3Seconds = probeSeconds(audioBytes);
    const timeline = compile(
      narrationText,
      segments,
      board,
      speech.alignment ?? speech.normalized_alignment,
      mp3Seconds,
      lesson.theme,
    );
    const coverFrame = pickCoverFrame(timeline);

    // Stage 6: Remotion Render + Cover Frame Extraction + 4-Way Verification
    await persistStage({
      stage: 'render',
      timeline,
      media: {
        voiceoverKey,
        draftVideoKey: null,
        finalVideoKey: null,
        coverKey: null,
        audioDurationSec: mp3Seconds,
        coverFrame,
      },
    });

    const targetQuality = lesson.quality === 'final' ? 'final' : 'draft';
    const rendered = await renderMediaFn({
      projectId,
      runId,
      timeline,
      audioBytes,
      audioDurationSec: mp3Seconds,
      quality: targetQuality,
      renderCover: true,
      coverFrame,
      storage,
      onProgress: async p => {
        await persistStage({sandbox: {sandboxId: null, renderId: null, progress: p}});
      },
    });

    const completed: RunArtifactsDocument = {
      ...state,
      stage: 'verified',
      media: {
        voiceoverKey,
        draftVideoKey: targetQuality === 'draft' ? rendered.videoKey : null,
        finalVideoKey: targetQuality === 'final' ? rendered.videoKey : null,
        coverKey: rendered.coverKey,
        audioDurationSec: mp3Seconds,
        coverFrame: rendered.coverFrame,
      },
      metrics: {
        geminiModel: env.GEMINI_MODEL ?? null,
        voiceModel,
        geminiCalls,
        elevenLabsCalls,
        speechCacheHit: cacheHit,
        elapsedMs: Date.now() - startedMs,
      },
      error: null,
      updatedAt: new Date().toISOString(),
    };

    await promoteVerifiedRun(storage, projectId, completed);
    return completed;
  } catch (err) {
    const classified = classifyPipelineError(err, currentStage);
    await persistStage({stage: 'failed', error: classified});

    const now = new Date().toISOString();
    const failedProject = await storage.updateJsonAtomic<ProjectDocument>(
      storageKeys.projectDoc(projectId),
      cur => {
        if (!cur) throw err;
        return {
          ...cur,
          pendingRunId: cur.pendingRunId === runId ? null : cur.pendingRunId,
          lastError: classified,
          updatedAt: now,
        };
      },
    );

    // Keep previous activeRunId status if a working video exists (R08), otherwise mark 'failed'
    let fallbackStatus: 'failed' | 'draft_ready' | 'final_ready' | 'published' = 'failed';
    if (failedProject.activeRunId) {
      if (failedProject.publish.status === 'PUBLISHED') {
        fallbackStatus = 'published';
      } else {
        const activeArt = await storage.getJsonWithEtag<RunArtifactsDocument>(
          storageKeys.runArtifacts(projectId, failedProject.activeRunId),
        );
        fallbackStatus = activeArt?.data?.media?.finalVideoKey ? 'final_ready' : 'draft_ready';
      }
    }

    await upsertProjectIndexSummary(storage, {
      id: failedProject.id,
      topic: failedProject.topic,
      kicker: 'RECOVERY',
      duration: failedProject.settings.duration,
      theme: failedProject.settings.theme,
      status: fallbackStatus,
      publishStatus: failedProject.publish.status,
      activeRunId: failedProject.activeRunId,
      updatedAt: now,
    });

    throw err;
  }
}
