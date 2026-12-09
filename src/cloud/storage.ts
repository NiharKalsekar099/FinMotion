import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {createHash, randomUUID} from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import {dirname, join, normalize, resolve, sep} from 'node:path';
import {
  projectsIndexSchema,
  storageKeys,
  type ProjectDocument,
  type ProjectsIndexDocument,
  type ProjectStatus,
  type ProjectSummary,
  type RunArtifactsDocument,
} from './contracts';

export class PreconditionFailedError extends Error {
  readonly statusCode = 412;
  constructor(key: string) {
    super(`ETag precondition failed for key "${key}".`);
    this.name = 'PreconditionFailedError';
  }
}

export interface StudioStorage {
  readonly backend: 'local' | 'r2';
  getJsonWithEtag<T>(key: string): Promise<{data: T; etag: string} | null>;
  putJsonConditional<T>(
    key: string,
    data: T,
    options?: {ifMatch?: string; ifNoneMatchStar?: boolean},
  ): Promise<string>;
  updateJsonAtomic<T>(key: string, mutator: (current: T | null) => T): Promise<T>;
  putBinary(key: string, bytes: Buffer | Uint8Array, contentType: string): Promise<void>;
  getBinary(
    key: string,
    range?: {start: number; end?: number},
  ): Promise<{bytes: Buffer; totalLength: number; contentType: string} | null>;
  headObject(key: string): Promise<{size: number; contentType: string} | null>;
  deleteKey(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<number>;
  getMediaReadUrl(key: string, expiresInSec?: number): Promise<string>;
  getMediaWriteUrl(key: string, contentType: string, expiresInSec?: number): Promise<string | null>;
}

const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));
const sha256Hex = (buf: Buffer | string) => createHash('sha256').update(buf).digest('hex');

function inferContentType(key: string): string {
  if (key.endsWith('.mp4')) return 'video/mp4';
  if (key.endsWith('.mp3')) return 'audio/mpeg';
  if (key.endsWith('.jpg') || key.endsWith('.jpeg')) return 'image/jpeg';
  if (key.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

async function runUpdateJsonAtomic<T>(
  storage: StudioStorage,
  key: string,
  mutator: (current: T | null) => T,
): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await storage.getJsonWithEtag<T>(key);
    const next = mutator(existing ? existing.data : null);
    try {
      await storage.putJsonConditional(
        key,
        next,
        existing ? {ifMatch: existing.etag} : {ifNoneMatchStar: true},
      );
      return next;
    } catch (err) {
      if (err instanceof PreconditionFailedError) {
        await sleep(25 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Exceeded optimistic locking retries on "${key}".`);
}

export class LocalDiskStudioStorage implements StudioStorage {
  readonly backend = 'local' as const;
  private readonly rootDir: string;
  private readonly keyLocks = new Map<string, Promise<void>>();

  constructor(rootDir = join(process.cwd(), '.studio-data')) {
    this.rootDir = resolve(/* turbopackIgnore: true */ rootDir);
    mkdirSync(this.rootDir, {recursive: true});
  }

  private resolveSafePath(key: string): string {
    const clean = key.replace(/^\/+/, '');
    if (!clean || clean.includes('..') || clean.includes('\\')) {
      throw new Error(`Unsafe storage key: "${key}"`);
    }
    const full = resolve(/* turbopackIgnore: true */ this.rootDir, normalize(clean));
    const rootWithSep = this.rootDir.endsWith(sep) ? this.rootDir : this.rootDir + sep;
    if (full !== this.rootDir && !full.startsWith(rootWithSep)) {
      throw new Error(`Path escapes storage root: "${key}"`);
    }
    return full;
  }

  private async withLocalMutex<R>(key: string, fn: () => R | Promise<R>): Promise<R> {
    const prev = this.keyLocks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>(r => {
      release = r;
    });
    this.keyLocks.set(key, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.keyLocks.get(key) === next) {
        this.keyLocks.delete(key);
      }
    }
  }

  async getJsonWithEtag<T>(key: string): Promise<{data: T; etag: string} | null> {
    const file = this.resolveSafePath(key);
    if (!existsSync(file)) return null;
    const raw = readFileSync(file, 'utf8');
    return {
      data: JSON.parse(raw) as T,
      etag: `"${sha256Hex(raw)}"`,
    };
  }

  async putJsonConditional<T>(
    key: string,
    data: T,
    options?: {ifMatch?: string; ifNoneMatchStar?: boolean},
  ): Promise<string> {
    return this.withLocalMutex(key, () => {
      const file = this.resolveSafePath(key);
      const exists = existsSync(file);
      if (options?.ifNoneMatchStar && exists) {
        throw new PreconditionFailedError(key);
      }
      if (options?.ifMatch !== undefined) {
        if (!exists) throw new PreconditionFailedError(key);
        const currentRaw = readFileSync(file, 'utf8');
        const currentEtag = `"${sha256Hex(currentRaw)}"`;
        if (currentEtag !== options.ifMatch) {
          throw new PreconditionFailedError(key);
        }
      }

      mkdirSync(dirname(file), {recursive: true});
      const serialized = JSON.stringify(data, null, 2);
      const tmp = `${file}.${randomUUID()}.tmp`;
      writeFileSync(tmp, serialized, 'utf8');
      renameSync(tmp, file);
      return `"${sha256Hex(serialized)}"`;
    });
  }

  async updateJsonAtomic<T>(key: string, mutator: (current: T | null) => T): Promise<T> {
    return runUpdateJsonAtomic(this, key, mutator);
  }

  async putBinary(key: string, bytes: Buffer | Uint8Array, _contentType: string): Promise<void> {
    const file = this.resolveSafePath(key);
    mkdirSync(dirname(file), {recursive: true});
    const tmp = `${file}.${randomUUID()}.tmp`;
    writeFileSync(tmp, bytes);
    renameSync(tmp, file);
  }

  async getBinary(
    key: string,
    range?: {start: number; end?: number},
  ): Promise<{bytes: Buffer; totalLength: number; contentType: string} | null> {
    const file = this.resolveSafePath(key);
    if (!existsSync(file)) return null;
    const full = readFileSync(file);
    const totalLength = full.length;
    const contentType = inferContentType(key);
    if (!range) {
      return {bytes: full, totalLength, contentType};
    }
    const start = Math.max(0, Math.min(range.start, totalLength));
    const endExclusive = range.end !== undefined ? Math.min(range.end + 1, totalLength) : totalLength;
    return {
      bytes: full.subarray(start, Math.max(start, endExclusive)),
      totalLength,
      contentType,
    };
  }

  async headObject(key: string): Promise<{size: number; contentType: string} | null> {
    const file = this.resolveSafePath(key);
    if (!existsSync(file)) return null;
    const st = statSync(file);
    if (!st.isFile()) return null;
    return {size: st.size, contentType: inferContentType(key)};
  }

  async deleteKey(key: string): Promise<void> {
    const file = this.resolveSafePath(key);
    rmSync(file, {force: true});
  }

  async deletePrefix(prefix: string): Promise<number> {
    const target = this.resolveSafePath(prefix);
    if (!existsSync(target)) return 0;
    const countFiles = (dir: string): number => {
      const st = statSync(dir);
      if (st.isFile()) return 1;
      return readdirSync(dir).reduce((acc, entry) => acc + countFiles(join(dir, entry)), 0);
    };
    const count = countFiles(target);
    rmSync(target, {recursive: true, force: true});
    return count;
  }

  async getMediaReadUrl(key: string): Promise<string> {
    const clean = key.replace(/^\/+/, '');
    return `/api/media/${clean}`;
  }

  async getMediaWriteUrl(): Promise<string | null> {
    return null;
  }
}

export class R2StudioStorage implements StudioStorage {
  readonly backend = 'r2' as const;
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(config: {
    accountId: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucketName: string;
  }) {
    this.bucket = config.bucketName;
    this.s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  private isStatus(err: unknown, code: number): boolean {
    const meta = (err as {$metadata?: {httpStatusCode?: number}; name?: string})?.$metadata;
    if (meta?.httpStatusCode === code) return true;
    if (code === 404 && (err as {name?: string})?.name === 'NoSuchKey') return true;
    if (code === 404 && (err as {name?: string})?.name === 'NotFound') return true;
    if (code === 412 && (err as {name?: string})?.name === 'PreconditionFailed') return true;
    return false;
  }

  async getJsonWithEtag<T>(key: string): Promise<{data: T; etag: string} | null> {
    try {
      const res = await this.s3.send(new GetObjectCommand({Bucket: this.bucket, Key: key}));
      const raw = (await res.Body?.transformToString('utf8')) ?? '';
      return {
        data: JSON.parse(raw) as T,
        etag: res.ETag ?? `"${sha256Hex(raw)}"`,
      };
    } catch (err) {
      if (this.isStatus(err, 404)) return null;
      throw err;
    }
  }

  async putJsonConditional<T>(
    key: string,
    data: T,
    options?: {ifMatch?: string; ifNoneMatchStar?: boolean},
  ): Promise<string> {
    const body = JSON.stringify(data, null, 2);
    try {
      const res = await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: 'application/json',
          ...(options?.ifMatch ? {IfMatch: options.ifMatch} : {}),
          ...(options?.ifNoneMatchStar ? {IfNoneMatch: '*'} : {}),
        }),
      );
      return res.ETag ?? `"${sha256Hex(body)}"`;
    } catch (err) {
      if (this.isStatus(err, 412)) {
        throw new PreconditionFailedError(key);
      }
      throw err;
    }
  }

  async updateJsonAtomic<T>(key: string, mutator: (current: T | null) => T): Promise<T> {
    return runUpdateJsonAtomic(this, key, mutator);
  }

  async putBinary(key: string, bytes: Buffer | Uint8Array, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: bytes,
        ContentType: contentType,
      }),
    );
  }

  async getBinary(
    key: string,
    range?: {start: number; end?: number},
  ): Promise<{bytes: Buffer; totalLength: number; contentType: string} | null> {
    try {
      const rangeHeader =
        range !== undefined
          ? `bytes=${range.start}-${range.end !== undefined ? range.end : ''}`
          : undefined;
      const res = await this.s3.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          ...(rangeHeader ? {Range: rangeHeader} : {}),
        }),
      );
      const arr = await res.Body?.transformToByteArray();
      const bytes = Buffer.from(arr ?? new Uint8Array());
      let totalLength = res.ContentLength ?? bytes.length;
      if (res.ContentRange) {
        const m = res.ContentRange.match(/\/(\d+)$/);
        if (m) totalLength = Number(m[1]);
      }
      return {
        bytes,
        totalLength,
        contentType: res.ContentType ?? inferContentType(key),
      };
    } catch (err) {
      if (this.isStatus(err, 404)) return null;
      throw err;
    }
  }

  async headObject(key: string): Promise<{size: number; contentType: string} | null> {
    try {
      const res = await this.s3.send(new HeadObjectCommand({Bucket: this.bucket, Key: key}));
      return {
        size: res.ContentLength ?? 0,
        contentType: res.ContentType ?? inferContentType(key),
      };
    } catch (err) {
      if (this.isStatus(err, 404)) return null;
      throw err;
    }
  }

  async deleteKey(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({Bucket: this.bucket, Key: key}));
  }

  async deletePrefix(prefix: string): Promise<number> {
    let deleted = 0;
    let continuationToken: string | undefined;

    do {
      const listed = await this.s3.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      const keys = (listed.Contents ?? [])
        .map(obj => obj.Key)
        .filter((k): k is string => Boolean(k));

      if (keys.length > 0) {
        await this.s3.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: {Objects: keys.map(Key => ({Key})), Quiet: true},
          }),
        );
        deleted += keys.length;
      }
      continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);

    return deleted;
  }

  async getMediaReadUrl(key: string, expiresInSec = 3600): Promise<string> {
    return getSignedUrl(this.s3, new GetObjectCommand({Bucket: this.bucket, Key: key}), {
      expiresIn: expiresInSec,
    });
  }

  async getMediaWriteUrl(key: string, contentType: string, expiresInSec = 900): Promise<string> {
    return getSignedUrl(
      this.s3,
      new PutObjectCommand({Bucket: this.bucket, Key: key, ContentType: contentType}),
      {expiresIn: expiresInSec},
    );
  }
}

let cachedDefaultStorage: StudioStorage | null = null;

export function getStudioStorage(env: NodeJS.ProcessEnv = process.env): StudioStorage {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = env.R2_BUCKET_NAME?.trim();

  if (accountId && accessKeyId && secretAccessKey && bucketName) {
    if (!cachedDefaultStorage || cachedDefaultStorage.backend !== 'r2') {
      cachedDefaultStorage = new R2StudioStorage({
        accountId,
        accessKeyId,
        secretAccessKey,
        bucketName,
      });
    }
    return cachedDefaultStorage;
  }

  const customDir = env.STUDIO_LOCAL_DATA_DIR?.trim();
  if (customDir) {
    return new LocalDiskStudioStorage(resolve(/* turbopackIgnore: true */ customDir));
  }
  if (!cachedDefaultStorage || cachedDefaultStorage.backend !== 'local') {
    cachedDefaultStorage = new LocalDiskStudioStorage();
  }
  return cachedDefaultStorage;
}

export async function upsertProjectIndexSummary(
  storage: StudioStorage,
  summary: ProjectSummary,
): Promise<ProjectsIndexDocument> {
  return storage.updateJsonAtomic<ProjectsIndexDocument>(storageKeys.projectsIndex(), current => {
    const existing = current ? projectsIndexSchema.parse(current).projects : [];
    const filtered = existing.filter(p => p.id !== summary.id);
    const nextList = [summary, ...filtered]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 500);
    return {
      schemaVersion: 1,
      updatedAt: summary.updatedAt,
      projects: nextList,
    };
  });
}

export async function removeProjectFromIndex(
  storage: StudioStorage,
  projectId: string,
): Promise<void> {
  await storage.updateJsonAtomic<ProjectsIndexDocument>(storageKeys.projectsIndex(), current => {
    const now = new Date().toISOString();
    const existing = current ? projectsIndexSchema.parse(current).projects : [];
    return {
      schemaVersion: 1,
      updatedAt: now,
      projects: existing.filter(p => p.id !== projectId),
    };
  });
}

/**
 * Two-phase atomic run promotion (R08 / R09):
 * 1. Saves verified RunArtifactsDocument.
 * 2. Flips project.activeRunId = run.id and clears pendingRunId atomically.
 * 3. Updates projects-index.json summary.
 * 4. Deletes superseded oldRunId/* media assets ONLY when a new runId replaces an older one.
 */
export async function promoteVerifiedRun(
  storage: StudioStorage,
  projectId: string,
  verifiedRun: RunArtifactsDocument,
): Promise<{project: ProjectDocument; deletedOldAssets: number}> {
  const now = new Date().toISOString();
  const finalReady = Boolean(verifiedRun.media.finalVideoKey);
  const nextStatus: ProjectStatus = finalReady ? 'final_ready' : 'draft_ready';

  await storage.updateJsonAtomic<RunArtifactsDocument>(
    storageKeys.runArtifacts(projectId, verifiedRun.id),
    () => ({...verifiedRun, stage: 'verified', error: null, updatedAt: now}),
  );

  let supersededRunId: string | null = null;
  const updatedProject = await storage.updateJsonAtomic<ProjectDocument>(
    storageKeys.projectDoc(projectId),
    current => {
      if (!current) throw new Error(`Project "${projectId}" not found during run promotion.`);
      supersededRunId =
        current.activeRunId && current.activeRunId !== verifiedRun.id ? current.activeRunId : null;
      const isReplacement = current.activeRunId !== verifiedRun.id;
      return {
        ...current,
        topic: verifiedRun.input.topic,
        settings: {
          duration: verifiedRun.input.duration,
          voice: verifiedRun.input.voice,
          theme: verifiedRun.timeline?.theme ?? verifiedRun.input.theme,
          skit: verifiedRun.input.skit,
          research: verifiedRun.input.research,
        },
        activeRunId: verifiedRun.id,
        pendingRunId: current.pendingRunId === verifiedRun.id ? null : current.pendingRunId,
        lastError: null,
        // If a brand-new replacement video replaced a previously published one, reset publish record
        publish: isReplacement
          ? {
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
            }
          : current.publish,
        updatedAt: now,
      };
    },
  );

  await upsertProjectIndexSummary(storage, {
    id: updatedProject.id,
    topic: updatedProject.topic,
    kicker: verifiedRun.storyboard?.kicker ?? verifiedRun.timeline?.kicker ?? 'FINANCE EXPLAINER',
    duration: updatedProject.settings.duration,
    theme: updatedProject.settings.theme,
    status: updatedProject.publish.status === 'PUBLISHED' ? 'published' : nextStatus,
    publishStatus: updatedProject.publish.status,
    activeRunId: updatedProject.activeRunId,
    updatedAt: now,
  });

  let deletedOldAssets = 0;
  if (supersededRunId) {
    deletedOldAssets = await storage.deletePrefix(storageKeys.runPrefix(projectId, supersededRunId));
  }

  return {project: updatedProject, deletedOldAssets};
}
