import {NextResponse} from 'next/server';
import {
  apiError,
  PROJECT_ID_RE,
  projectDocumentSchema,
  runArtifactsSchema,
  storageKeys,
} from '../../../../src/cloud/contracts';
import {getStudioStorage, removeProjectFromIndex} from '../../../../src/cloud/storage';

const IN_FLIGHT_PUBLISH_STATES = new Set([
  'UPGRADING_FINAL',
  'CONTAINER_CREATED',
  'PROCESSING',
  'CONTAINER_READY',
  'UNCERTAIN',
]);

export async function GET(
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

  let activeRunResponse = null;
  if (project.activeRunId) {
    const runEntry = await storage.getJsonWithEtag(
      storageKeys.runArtifacts(project.id, project.activeRunId),
    );
    if (runEntry) {
      const run = runArtifactsSchema.parse(runEntry.data);
      const [videoDraftUrl, videoFinalUrl, coverUrl] = await Promise.all([
        run.media.draftVideoKey ? storage.getMediaReadUrl(run.media.draftVideoKey, 3600) : Promise.resolve(null),
        run.media.finalVideoKey ? storage.getMediaReadUrl(run.media.finalVideoKey, 3600) : Promise.resolve(null),
        run.media.coverKey ? storage.getMediaReadUrl(run.media.coverKey, 3600) : Promise.resolve(null),
      ]);

      activeRunResponse = {
        id: run.id,
        mode: run.mode,
        stage: run.stage,
        kicker: run.storyboard?.kicker ?? run.timeline?.kicker ?? 'FINANCE EXPLAINER',
        narration: run.narration,
        sources: run.sources,
        storyboard: run.storyboard,
        timeline: run.timeline,
        postPackage: run.postPackage,
        media: {
          hasDraft: Boolean(run.media.draftVideoKey),
          hasFinal: Boolean(run.media.finalVideoKey),
          videoDraftUrl,
          videoFinalUrl,
          coverUrl,
          urlExpiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
          durationSec: run.media.audioDurationSec ?? project.settings.duration,
          frames: run.timeline?.frames ?? project.settings.duration * 30,
          coverFrame: run.media.coverFrame,
        },
        metrics: run.metrics,
      };
    }
  }

  let pendingRunResponse = null;
  if (project.pendingRunId) {
    const pendingEntry = await storage.getJsonWithEtag(
      storageKeys.runArtifacts(project.id, project.pendingRunId),
    );
    if (pendingEntry) {
      const pr = runArtifactsSchema.parse(pendingEntry.data);
      pendingRunResponse = {
        id: pr.id,
        mode: pr.mode,
        stage: pr.stage,
        renderProgress: pr.sandbox.progress,
        error: pr.error,
      };
    }
  }

  return NextResponse.json({
    project,
    activeRun: activeRunResponse,
    pendingRun: pendingRunResponse,
  });
}

export async function DELETE(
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
  if (project.pendingRunId || IN_FLIGHT_PUBLISH_STATES.has(project.publish.status)) {
    return apiError(
      409,
      'RUN_ALREADY_ACTIVE',
      'Cannot delete a project while video generation or Instagram publishing is in progress.',
    );
  }

  await storage.deletePrefix(storageKeys.projectPrefix(id));
  await removeProjectFromIndex(storage, id);

  return NextResponse.json({deleted: true, projectId: id});
}
