import {NextResponse} from 'next/server';
import {z} from 'zod';
import {scheduleBackgroundStudioRun} from '../../../../../src/cloud/background';
import {
  apiError,
  PROJECT_ID_RE,
  projectDocumentSchema,
  runArtifactsSchema,
  storageKeys,
} from '../../../../../src/cloud/contracts';
import {claimPendingRun, RunConflictError} from '../../../../../src/cloud/orchestrator';
import {getStudioStorage} from '../../../../../src/cloud/storage';

const rerollRequestSchema = z.strictObject({
  action: z.enum(['storyboard', 'theme']),
  theme: z.enum(['dark', 'light']).optional(),
  skit: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: {params: Promise<{id: string}>},
) {
  const {id} = await context.params;
  if (!PROJECT_ID_RE.test(id)) {
    return apiError(400, 'INVALID_PROJECT_ID', 'Malformed project identifier.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'INVALID_INPUT', 'Expected JSON body with action ("storyboard" or "theme").');
  }

  const parsedReq = rerollRequestSchema.safeParse(body);
  if (!parsedReq.success) {
    return apiError(400, 'INVALID_INPUT', 'Specify action as "storyboard" or "theme".');
  }

  const storage = getStudioStorage();
  const projEntry = await storage.getJsonWithEtag(storageKeys.projectDoc(id));
  if (!projEntry) {
    return apiError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  }
  const project = projectDocumentSchema.parse(projEntry.data);
  if (!project.activeRunId) {
    return apiError(400, 'NO_ACTIVE_RUN', 'Generate a draft video before re-rolling visuals or theme.');
  }

  const activeEntry = await storage.getJsonWithEtag(
    storageKeys.runArtifacts(id, project.activeRunId),
  );
  if (!activeEntry) {
    return apiError(404, 'ACTIVE_RUN_MISSING', 'Active run checkpoints not found.');
  }
  const activeRun = runArtifactsSchema.parse(activeEntry.data);

  const currentTheme = activeRun.timeline?.theme ?? project.settings.theme;
  const nextTheme =
    parsedReq.data.theme ??
    (parsedReq.data.action === 'theme' ? (currentTheme === 'dark' ? 'light' : 'dark') : currentTheme);
  const nextSkit = parsedReq.data.skit ?? activeRun.input.skit;
  const mode = parsedReq.data.action === 'theme' ? 'reroll_theme' : 'reroll_storyboard';

  try {
    const {run} = await claimPendingRun({
      storage,
      projectId: id,
      mode,
      input: {
        ...activeRun.input,
        theme: nextTheme,
        skit: nextSkit,
        quality: 'draft',
      },
    });
    scheduleBackgroundStudioRun(storage, id, run.id);

    return NextResponse.json(
      {
        runId: run.id,
        mode,
        estimatedCredits: {
          geminiCalls: mode === 'reroll_storyboard' ? 1 : 0,
          elevenLabsCalls: 0,
        },
        stage: run.stage,
      },
      {status: 202},
    );
  } catch (err) {
    if (err instanceof RunConflictError) {
      return apiError(409, 'RUN_ALREADY_ACTIVE', err.message);
    }
    throw err;
  }
}
