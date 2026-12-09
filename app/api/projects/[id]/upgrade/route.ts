import {NextResponse} from 'next/server';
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

export async function POST(
  _request: Request,
  context: {params: Promise<{id: string}>},
) {
  const {id} = await context.params;
  if (!PROJECT_ID_RE.test(id)) {
    return apiError(400, 'INVALID_PROJECT_ID', 'Malformed project identifier.');
  }

  const storage = getStudioStorage();
  const projEntry = await storage.getJsonWithEtag(storageKeys.projectDoc(id));
  if (!projEntry) {
    return apiError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  }
  const project = projectDocumentSchema.parse(projEntry.data);
  if (!project.activeRunId) {
    return apiError(400, 'NO_ACTIVE_RUN', 'Generate a draft video before upgrading to 1080p.');
  }

  const activeEntry = await storage.getJsonWithEtag(
    storageKeys.runArtifacts(id, project.activeRunId),
  );
  if (!activeEntry) {
    return apiError(404, 'ACTIVE_RUN_MISSING', 'Active run checkpoints not found.');
  }
  const activeRun = runArtifactsSchema.parse(activeEntry.data);

  if (activeRun.media.finalVideoKey) {
    return NextResponse.json({
      runId: activeRun.id,
      mode: 'upgrade_final',
      alreadyFinal: true,
      stage: 'verified',
    });
  }

  try {
    const {run} = await claimPendingRun({
      storage,
      projectId: id,
      mode: 'upgrade_final',
      input: {...activeRun.input, quality: 'final'},
    });
    scheduleBackgroundStudioRun(storage, id, run.id);

    return NextResponse.json(
      {
        runId: run.id,
        mode: 'upgrade_final',
        estimatedCredits: {geminiCalls: 0, elevenLabsCalls: 0},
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
