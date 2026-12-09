import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  formatInstagramCaption,
  storageKeys,
  type ProjectDocument,
  type RunArtifactsDocument,
} from '../src/cloud/contracts';
import {
  LocalDiskStudioStorage,
  PreconditionFailedError,
  promoteVerifiedRun,
} from '../src/cloud/storage';

function makeSampleRun(projectId: string, runId: string, hasFinal = false): RunArtifactsDocument {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: runId,
    projectId,
    mode: 'generate',
    stage: 'verified',
    sandbox: {sandboxId: null, renderId: null, progress: 1},
    media: {
      voiceoverKey: storageKeys.runMedia(projectId, runId, 'voiceover.mp3'),
      draftVideoKey: storageKeys.runMedia(projectId, runId, 'video-draft.mp4'),
      finalVideoKey: hasFinal ? storageKeys.runMedia(projectId, runId, 'video-final.mp4') : null,
      coverKey: storageKeys.runMedia(projectId, runId, 'cover.jpg'),
      audioDurationSec: 24.5,
      coverFrame: 45,
    },
    input: {
      topic: 'How Costco makes most of its profit from memberships',
      duration: 25,
      voice: 'male',
      theme: 'dark',
      quality: hasFinal ? 'final' : 'draft',
      skit: true,
      research: true,
    },
    research: null,
    sources: [{title: 'investor.costco.com', uri: 'https://investor.costco.com'}],
    narration: 'Sample narration text.',
    narrationHash: 'a'.repeat(64),
    speechCacheKey: 'b'.repeat(64),
    segments: null,
    storyboard: null,
    timeline: null,
    postPackage: {
      title: 'Costco Membership Engine',
      caption: 'Membership fees drive operating profit.',
      hashtags: ['#costco', '#investing'],
      shareToFeed: true,
    },
    metrics: {
      geminiModel: 'gemini-2.5-flash',
      voiceModel: 'eleven_flash_v2_5',
      geminiCalls: 3,
      elevenLabsCalls: 1,
      speechCacheHit: false,
      elapsedMs: 12000,
    },
    error: null,
    createdAt: now,
    updatedAt: now,
  };
}

test('LocalDiskStudioStorage enforces ETag preconditions and serializes concurrent atomic updates', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finmotion-storage-'));
  try {
    const store = new LocalDiskStudioStorage(dir);
    const key = 'state/counter.json';

    const etag1 = await store.putJsonConditional(key, {count: 1}, {ifNoneMatchStar: true});
    assert.ok(etag1.length > 4);

    // Duplicate create with ifNoneMatchStar must throw 412
    await assert.rejects(
      () => store.putJsonConditional(key, {count: 2}, {ifNoneMatchStar: true}),
      PreconditionFailedError,
    );

    // Stale ETag must throw 412
    await assert.rejects(
      () => store.putJsonConditional(key, {count: 2}, {ifMatch: '"stale-etag"'}),
      PreconditionFailedError,
    );

    // 10 parallel atomic increments must all succeed without lost updates
    await Promise.all(
      Array.from({length: 10}, () =>
        store.updateJsonAtomic<{count: number}>(key, cur => ({count: (cur?.count ?? 0) + 1})),
      ),
    );
    const final = await store.getJsonWithEtag<{count: number}>(key);
    assert.equal(final?.data.count, 11);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('promoteVerifiedRun atomically swaps activeRunId, purges superseded runs, and preserves in-place 1080p upgrades', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finmotion-promote-'));
  try {
    const store = new LocalDiskStudioStorage(dir);
    const projectId = 'proj_costco123';
    const run1 = 'run-first01';
    const run2 = 'run-second02';
    const now = new Date().toISOString();

    const initialProject: ProjectDocument = {
      schemaVersion: 1,
      id: projectId,
      topic: 'How Costco makes most of its profit from memberships',
      settings: {duration: 25, voice: 'male', theme: 'dark', skit: true, research: true},
      activeRunId: null,
      pendingRunId: run1,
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
    };
    await store.putJsonConditional(storageKeys.projectDoc(projectId), initialProject, {
      ifNoneMatchStar: true,
    });

    // Write binary video for run 1 and promote
    const run1VideoKey = storageKeys.runMedia(projectId, run1, 'video-draft.mp4');
    await store.putBinary(run1VideoKey, Buffer.from('fake-mp4-bytes-run1'), 'video/mp4');
    const res1 = await promoteVerifiedRun(store, projectId, makeSampleRun(projectId, run1, false));
    assert.equal(res1.project.activeRunId, run1);
    assert.equal(res1.project.pendingRunId, null);
    assert.equal(res1.deletedOldAssets, 0);

    // Byte-range read check
    const rangeSlice = await store.getBinary(run1VideoKey, {start: 5, end: 7});
    assert.equal(rangeSlice?.bytes.toString('utf8'), 'mp4');
    assert.equal(rangeSlice?.totalLength, 19);

    // In-place upgrade of run 1 to 1080p final MUST NOT delete run 1 assets
    const run1FinalKey = storageKeys.runMedia(projectId, run1, 'video-final.mp4');
    await store.putBinary(run1FinalKey, Buffer.from('fake-final-1080p'), 'video/mp4');
    const resUpgrade = await promoteVerifiedRun(store, projectId, makeSampleRun(projectId, run1, true));
    assert.equal(resUpgrade.deletedOldAssets, 0);
    assert.ok(await store.headObject(run1VideoKey));
    assert.ok(await store.headObject(run1FinalKey));

    // Regenerate into run 2: once run 2 promotes, run 1's superseded media must be deleted
    const run2VideoKey = storageKeys.runMedia(projectId, run2, 'video-draft.mp4');
    await store.putBinary(run2VideoKey, Buffer.from('fake-mp4-bytes-run2'), 'video/mp4');
    const res2 = await promoteVerifiedRun(store, projectId, makeSampleRun(projectId, run2, false));
    assert.equal(res2.project.activeRunId, run2);
    assert.ok(res2.deletedOldAssets >= 3); // artifacts.json + draft + final deleted
    assert.equal(await store.headObject(run1VideoKey), null);
    assert.ok(await store.headObject(run2VideoKey));
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('formatInstagramCaption enforces 2,200 combined character cap', () => {
  const formatted = formatInstagramCaption({
    caption: 'Costco caps markups at 14%.',
    hashtags: ['#costco', '#finance'],
  });
  assert.equal(formatted, 'Costco caps markups at 14%.\n\n#costco #finance');
  assert.throws(() =>
    formatInstagramCaption({
      caption: 'x'.repeat(2195),
      hashtags: ['#toolong'],
    }),
  );
});

test('projects CRUD API creates, lists, loads, and protects active runs on delete', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finmotion-api-proj-'));
  const prevDir = process.env.STUDIO_LOCAL_DATA_DIR;
  process.env.STUDIO_LOCAL_DATA_DIR = dir;
  try {
    const {GET: listProjects, POST: createProject} = await import('../app/api/projects/route');
    const {GET: getProject, DELETE: deleteProject} = await import('../app/api/projects/[id]/route');

    const emptyRes = await listProjects();
    const emptyData = (await emptyRes.json()) as {projects: unknown[]; instagram: {connected: boolean}};
    assert.equal(emptyData.projects.length, 0);
    assert.equal(emptyData.instagram.connected, false);

    const createRes = await createProject(
      new Request('http://localhost:3000/api/projects?autoStart=false', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({topic: 'Why Apple holds 160B in cash', duration: 25}),
      }),
    );
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {projectId: string};
    assert.match(created.projectId, /^proj_/);

    const detailRes = await getProject(new Request('http://localhost:3000'), {
      params: Promise.resolve({id: created.projectId}),
    });
    assert.equal(detailRes.status, 200);

    // Lock pendingRunId and verify DELETE returns 409 RUN_ALREADY_ACTIVE
    const store = new LocalDiskStudioStorage(dir);
    await store.updateJsonAtomic<ProjectDocument>(storageKeys.projectDoc(created.projectId), cur => ({
      ...cur!,
      pendingRunId: 'run-busy123',
    }));
    const blockedDel = await deleteProject(new Request('http://localhost:3000'), {
      params: Promise.resolve({id: created.projectId}),
    });
    assert.equal(blockedDel.status, 409);

    // Clear pendingRunId and verify DELETE purges project and index
    await store.updateJsonAtomic<ProjectDocument>(storageKeys.projectDoc(created.projectId), cur => ({
      ...cur!,
      pendingRunId: null,
    }));
    const okDel = await deleteProject(new Request('http://localhost:3000'), {
      params: Promise.resolve({id: created.projectId}),
    });
    assert.equal(okDel.status, 200);

    const afterList = (await (await listProjects()).json()) as {projects: unknown[]};
    assert.equal(afterList.projects.length, 0);
  } finally {
    if (prevDir === undefined) delete process.env.STUDIO_LOCAL_DATA_DIR;
    else process.env.STUDIO_LOCAL_DATA_DIR = prevDir;
    rmSync(dir, {recursive: true, force: true});
  }
});
