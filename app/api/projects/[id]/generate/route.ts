import {NextResponse} from 'next/server';
import {scheduleBackgroundStudioRun} from '../../../../../src/cloud/background';
import {
  apiError,
  PROJECT_ID_RE,
  projectDocumentSchema,
  storageKeys,
} from '../../../../../src/cloud/contracts';
import {claimPendingRun, RunConflictError} from '../../../../../src/cloud/orchestrator';
import {getStudioStorage} from '../../../../../src/cloud/storage';
import {inputSchema} from '../../../../../src/pipeline/lesson';

export async function POST(
  request: Request,
  context: {params: Promise<{id: string}>},
) {
  const {id} = await context.params;
  if (!PROJECT_ID_RE.test(id)) {
    return apiError(400, 'INVALID_PROJECT_ID', 'Malformed project identifier.');
  }

  let body: Record<string, unknown> = {};
  try {
    body = ((await request.json()) as Record<string, unknown>) ?? {};
  } catch {
    body = {};
  }

  const storage = getStudioStorage();
  const projEntry = await storage.getJsonWithEtag(storageKeys.projectDoc(id));
  if (!projEntry) {
    return apiError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  }
  const project = projectDocumentSchema.parse(projEntry.data);

  const mergedRaw = {
    topic: body.topic ?? project.topic,
    duration: body.duration ?? project.settings.duration,
    voice: body.voice ?? project.settings.voice,
    theme: body.theme ?? project.settings.theme,
    skit: body.skit ?? project.settings.skit,
    research: body.research ?? project.settings.research,
    quality: body.quality ?? 'draft',
  };

  const parsedInput = inputSchema.safeParse(mergedRaw);
  if (!parsedInput.success) {
    return apiError(
      400,
      'INVALID_INPUT',
      parsedInput.error.issues[0]?.message ?? 'Invalid generation parameters.',
    );
  }

  try {
    const {run} = await claimPendingRun({
      storage,
      projectId: id,
      mode: 'generate',
      input: parsedInput.data,
    });
    scheduleBackgroundStudioRun(storage, id, run.id);
    return NextResponse.json(
      {runId: run.id, mode: 'generate', stage: run.stage},
      {status: 202},
    );
  } catch (err) {
    if (err instanceof RunConflictError) {
      return apiError(409, 'RUN_ALREADY_ACTIVE', err.message);
    }
    throw err;
  }
}
