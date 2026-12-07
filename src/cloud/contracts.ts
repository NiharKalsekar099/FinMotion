import {NextResponse} from 'next/server';
import {z} from 'zod';
import {encryptedPayloadSchema} from './crypto';
import {
  inputSchema,
  researchRecordSchema,
  sourceSchema,
  storyboardSchema,
  type CompiledScene,
  type WordTiming,
} from '../pipeline/lesson';

export const PROJECT_ID_RE = /^proj_[a-zA-Z0-9_-]{6,64}$/;
export const RUN_ID_RE = /^run-[a-zA-Z0-9_-]{4,64}$/;

export function assertValidProjectId(id: string): string {
  if (!PROJECT_ID_RE.test(id)) throw new Error('Invalid project ID.');
  return id;
}

export function assertValidRunId(id: string): string {
  if (!RUN_ID_RE.test(id)) throw new Error('Invalid run ID.');
  return id;
}

export const storageKeys = {
  projectsIndex: () => 'state/projects-index.json',
  instagramAccount: () => 'state/instagram.enc.json',
  speechCache: (hash: string) => {
    if (!/^[0-9a-f]{64}$/i.test(hash)) throw new Error('Invalid speech cache hash.');
    return `cache/speech/${hash.toLowerCase()}.json`;
  },
  speechLock: (hash: string) => {
    if (!/^[0-9a-f]{64}$/i.test(hash)) throw new Error('Invalid speech lock hash.');
    return `cache/speech/${hash.toLowerCase()}.lock.json`;
  },
  projectPrefix: (projectId: string) => `projects/${assertValidProjectId(projectId)}/`,
  projectDoc: (projectId: string) => `projects/${assertValidProjectId(projectId)}/project.json`,
  runPrefix: (projectId: string, runId: string) =>
    `projects/${assertValidProjectId(projectId)}/runs/${assertValidRunId(runId)}/`,
  runArtifacts: (projectId: string, runId: string) =>
    `projects/${assertValidProjectId(projectId)}/runs/${assertValidRunId(runId)}/artifacts.json`,
  runMedia: (
    projectId: string,
    runId: string,
    filename: 'voiceover.mp3' | 'video-draft.mp4' | 'video-final.mp4' | 'cover.jpg',
  ) => `projects/${assertValidProjectId(projectId)}/runs/${assertValidRunId(runId)}/${filename}`,
};

export const projectSettingsSchema = z.strictObject({
  duration: z.number().int().min(10).max(60).default(25),
  voice: z.enum(['male', 'female']).default('male'),
  theme: z.enum(['dark', 'light']).default('dark'),
  skit: z.boolean().default(true),
  research: z.boolean().default(true),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

export const projectStatusSchema = z.enum([
  'generating',
  'draft_ready',
  'final_ready',
  'published',
  'failed',
]);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const publishStatusSchema = z.enum([
  'NONE',
  'UPGRADING_FINAL',
  'CONTAINER_CREATED',
  'PROCESSING',
  'CONTAINER_READY',
  'UNCERTAIN',
  'PUBLISHED',
  'FAILED',
]);
export type PublishStatus = z.infer<typeof publishStatusSchema>;

export const projectSummarySchema = z.strictObject({
  id: z.string().regex(PROJECT_ID_RE),
  topic: z.string().trim().min(3).max(2000),
  kicker: z.string().trim().max(40).default('FINANCE EXPLAINER'),
  duration: z.number().int().min(10).max(60),
  theme: z.enum(['dark', 'light']),
  status: projectStatusSchema,
  publishStatus: publishStatusSchema.default('NONE'),
  activeRunId: z.string().regex(RUN_ID_RE).nullable(),
  updatedAt: z.string(),
});
export type ProjectSummary = z.infer<typeof projectSummarySchema>;

export const projectsIndexSchema = z.strictObject({
  schemaVersion: z.literal(1),
  updatedAt: z.string(),
  projects: z.array(projectSummarySchema),
});
export type ProjectsIndexDocument = z.infer<typeof projectsIndexSchema>;

export const runErrorSchema = z.strictObject({
  code: z.string(),
  message: z.string(),
  failedStage: z.string().optional(),
  retryable: z.boolean().default(true),
  recoveryAction: z.string().optional(),
});
export type RunError = z.infer<typeof runErrorSchema>;

export const publishRecordSchema = z.strictObject({
  status: publishStatusSchema.default('NONE'),
  targetRunId: z.string().regex(RUN_ID_RE).nullable().default(null),
  shareToFeed: z.boolean().default(true),
  igUserId: z.string().nullable().default(null),
  igUsername: z.string().nullable().default(null),
  igCreationId: z.string().nullable().default(null),
  igMediaId: z.string().nullable().default(null),
  igPermalink: z.string().nullable().default(null),
  startedAt: z.string().nullable().default(null),
  publishedAt: z.string().nullable().default(null),
  error: z.string().nullable().default(null),
});
export type PublishRecord = z.infer<typeof publishRecordSchema>;

export const projectDocumentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.string().regex(PROJECT_ID_RE),
  topic: z.string().trim().min(3).max(2000),
  settings: projectSettingsSchema,
  activeRunId: z.string().regex(RUN_ID_RE).nullable(),
  pendingRunId: z.string().regex(RUN_ID_RE).nullable(),
  lastError: runErrorSchema.nullable(),
  publish: publishRecordSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectDocument = z.infer<typeof projectDocumentSchema>;

export const postPackageSchema = z.strictObject({
  title: z.string().trim().min(1).max(80),
  caption: z.string().trim().max(2000),
  hashtags: z
    .array(z.string().trim().regex(/^#[A-Za-z0-9_]{1,40}$/))
    .max(30)
    .default([]),
  shareToFeed: z.boolean().default(true),
});
export type PostPackage = z.infer<typeof postPackageSchema>;

export function formatInstagramCaption(pkg: Pick<PostPackage, 'caption' | 'hashtags'>): string {
  const tags = pkg.hashtags.join(' ').trim();
  const body = pkg.caption.trim();
  const combined = tags ? (body ? `${body}\n\n${tags}` : tags) : body;
  if (combined.length > 2200) {
    throw new Error(`Combined caption and hashtags (${combined.length} chars) exceed Instagram's 2,200 character limit.`);
  }
  return combined;
}

export const runModeSchema = z.enum([
  'generate',
  'reroll_storyboard',
  'reroll_theme',
  'upgrade_final',
]);
export type RunMode = z.infer<typeof runModeSchema>;

export const runStageSchema = z.enum([
  'queued',
  'research',
  'script',
  'storyboard',
  'post_package',
  'speech',
  'timing',
  'render',
  'verified',
  'failed',
]);
export type RunStage = z.infer<typeof runStageSchema>;

const segmentWordSchema = z.strictObject({
  index: z.number().int().nonnegative(),
  text: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

const segmentItemSchema = z.strictObject({
  id: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  text: z.string(),
  words: z.array(segmentWordSchema),
});

export const runArtifactsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.string().regex(RUN_ID_RE),
  projectId: z.string().regex(PROJECT_ID_RE),
  mode: runModeSchema,
  stage: runStageSchema,
  sandbox: z
    .strictObject({
      sandboxId: z.string().nullable().default(null),
      renderId: z.string().nullable().default(null),
      progress: z.number().min(0).max(1).default(0),
    })
    .default({sandboxId: null, renderId: null, progress: 0}),
  media: z.strictObject({
    voiceoverKey: z.string().nullable().default(null),
    draftVideoKey: z.string().nullable().default(null),
    finalVideoKey: z.string().nullable().default(null),
    coverKey: z.string().nullable().default(null),
    audioDurationSec: z.number().nonnegative().nullable().default(null),
    coverFrame: z.number().int().nonnegative().default(30),
  }),
  input: inputSchema,
  research: researchRecordSchema.nullable().default(null),
  sources: z.array(sourceSchema).default([]),
  narration: z.string().nullable().default(null),
  narrationHash: z.string().nullable().default(null),
  speechCacheKey: z.string().nullable().default(null),
  segments: z.array(segmentItemSchema).nullable().default(null),
  storyboard: storyboardSchema.nullable().default(null),
  timeline: z
    .object({
      kicker: z.string(),
      theme: z.enum(['dark', 'light']),
      frames: z.number().int().positive(),
      words: z.array(z.custom<WordTiming>()),
      scenes: z.array(z.custom<CompiledScene>()),
    })
    .nullable()
    .default(null),
  postPackage: postPackageSchema.nullable().default(null),
  metrics: z.strictObject({
    geminiModel: z.string().nullable().default(null),
    voiceModel: z.string().nullable().default(null),
    geminiCalls: z.number().int().nonnegative().default(0),
    elevenLabsCalls: z.number().int().nonnegative().default(0),
    speechCacheHit: z.boolean().default(false),
    elapsedMs: z.number().nonnegative().default(0),
  }),
  error: runErrorSchema.nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RunArtifactsDocument = z.infer<typeof runArtifactsSchema>;

export const encryptedInstagramAccountSchema = z.strictObject({
  schemaVersion: z.literal(1),
  igUserId: z.string().min(1),
  username: z.string().min(1),
  accountType: z.string().default('CREATOR'),
  encryptedToken: encryptedPayloadSchema,
  tokenExpiresAt: z.string(),
  connectedAt: z.string(),
  refreshedAt: z.string(),
});
export type EncryptedInstagramAccountDocument = z.infer<typeof encryptedInstagramAccountSchema>;

export function apiError(
  status: number,
  code: string,
  message: string,
  options?: {retryable?: boolean; recoveryAction?: string},
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        retryable: options?.retryable ?? false,
        ...(options?.recoveryAction ? {recoveryAction: options.recoveryAction} : {}),
      },
    },
    {status},
  );
}
