import {randomUUID} from 'node:crypto';
import {NextResponse} from 'next/server';
import {scheduleBackgroundStudioRun} from '../../../src/cloud/background';
import {
  apiError,
  encryptedInstagramAccountSchema,
  projectDocumentSchema,
  projectsIndexSchema,
  storageKeys,
  type ProjectDocument,
} from '../../../src/cloud/contracts';
import {claimPendingRun} from '../../../src/cloud/orchestrator';
import {getStudioStorage, upsertProjectIndexSummary} from '../../../src/cloud/storage';
import {inputSchema} from '../../../src/pipeline/lesson';

export async function GET() {
  const storage = getStudioStorage();
  const [indexEntry, igEntry] = await Promise.all([
    storage.getJsonWithEtag(storageKeys.projectsIndex()),
    storage.getJsonWithEtag(storageKeys.instagramAccount()),
  ]);

  const projects = indexEntry ? projectsIndexSchema.parse(indexEntry.data).projects : [];

  let instagram: {
    connected: boolean;
    username: string | null;
    igUserId: string | null;
    tokenExpiresAt: string | null;
    needsReconnect: boolean;
  } = {
    connected: false,
    username: null,
    igUserId: null,
    tokenExpiresAt: null,
    needsReconnect: false,
  };

  if (igEntry) {
    const parsedIg = encryptedInstagramAccountSchema.safeParse(igEntry.data);
    if (parsedIg.success) {
      const expiresMs = Date.parse(parsedIg.data.tokenExpiresAt);
      const expired = Number.isFinite(expiresMs) && expiresMs <= Date.now();
      instagram = {
        connected: !expired,
        username: parsedIg.data.username,
        igUserId: parsedIg.data.igUserId,
        tokenExpiresAt: parsedIg.data.tokenExpiresAt,
        needsReconnect: expired,
      };
    }
  }

  return NextResponse.json({
    storageBackend: storage.backend,
    instagram,
    projects,
  });
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(400, 'INVALID_INPUT', 'Expected JSON request body.');
  }

  const parsedInput = inputSchema.safeParse(rawBody);
  if (!parsedInput.success) {
    const msg = parsedInput.error.issues[0]?.message ?? 'Invalid topic or generation parameters.';
    return apiError(400, 'INVALID_INPUT', msg);
  }

  const lesson = parsedInput.data;
  const storage = getStudioStorage();
  const now = new Date().toISOString();
  const projectId = `proj_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const projectDoc: ProjectDocument = projectDocumentSchema.parse({
    schemaVersion: 1,
    id: projectId,
    topic: lesson.topic,
    settings: {
      duration: lesson.duration,
      voice: lesson.voice,
      theme: lesson.theme,
      skit: lesson.skit,
      research: lesson.research,
    },
    activeRunId: null,
    pendingRunId: null,
    lastError: null,
    publish: {
      status: 'NONE',
      targetRunId: null,
      shareToFeed: true,
      igUserId: null,
      igUsername: null,
      igCreationId: null,
      igMediaId: null,
      igPermalink: null,
      startedAt: null,
      publishedAt: null,
      error: null,
    },
    createdAt: now,
    updatedAt: now,
  });

  await storage.putJsonConditional(storageKeys.projectDoc(projectId), projectDoc, {
    ifNoneMatchStar: true,
  });

  const url = new URL(request.url);
  const autoStart = url.searchParams.get('autoStart') !== 'false';

  if (!autoStart) {
    await upsertProjectIndexSummary(storage, {
      id: projectId,
      topic: lesson.topic,
      kicker: 'TOPIC BRIEF',
      duration: lesson.duration,
      theme: lesson.theme,
      status: 'draft_ready',
      publishStatus: 'NONE',
      activeRunId: null,
      updatedAt: now,
    });

    return NextResponse.json({projectId, project: projectDoc}, {status: 201});
  }

  const {run} = await claimPendingRun({
    storage,
    projectId,
    mode: 'generate',
    input: lesson,
  });
  scheduleBackgroundStudioRun(storage, projectId, run.id);

  return NextResponse.json(
    {
      projectId,
      runId: run.id,
      stage: run.stage,
    },
    {status: 202},
  );
}
