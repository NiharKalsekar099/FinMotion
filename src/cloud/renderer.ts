import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {postPackageSchema, storageKeys, type PostPackage} from './contracts';
import type {StudioStorage} from './storage';
import type {Timeline} from '../pipeline/lesson';
import {audioSeconds} from '../pipeline/media';

const compositorBin = (name: string) =>
  resolve('node_modules/@remotion/compositor-win32-x64-msvc', name + '.exe');

export function pickCoverFrame(timeline: Timeline): number {
  const firstCue = timeline.scenes[0]?.cue ?? 15;
  return Math.max(0, Math.min(Math.max(0, timeline.frames - 1), firstCue + 15));
}

export function normalizePostPackage(raw: unknown, fallbackTopic: string): PostPackage {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawTitle = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : fallbackTopic.trim();
  const title = rawTitle.slice(0, 80);

  const rawCaption =
    typeof obj.caption === 'string' && obj.caption.trim()
      ? obj.caption.trim()
      : `${fallbackTopic.trim()} — broken down with verified numbers.`;
  const caption = rawCaption.slice(0, 1800);

  const rawTags = Array.isArray(obj.hashtags) ? obj.hashtags : ['#finance', '#economics', '#investing'];
  const seen = new Set<string>();
  const hashtags: string[] = [];
  for (const item of rawTags) {
    if (typeof item !== 'string') continue;
    const cleaned = ('#' + item.trim().replace(/^#+/, '').replace(/[^A-Za-z0-9_]/g, '')).slice(0, 41);
    if (/^#[A-Za-z0-9_]{1,40}$/.test(cleaned) && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      hashtags.push(cleaned);
    }
    if (hashtags.length >= 10) break;
  }

  return postPackageSchema.parse({
    title,
    caption,
    hashtags,
    shareToFeed: typeof obj.shareToFeed === 'boolean' ? obj.shareToFeed : true,
  });
}

export function measureAudioBufferSeconds(audioBytes: Buffer): number {
  const dir = mkdtempSync(join(tmpdir(), 'finmotion-probe-'));
  const file = join(dir, 'voiceover.mp3');
  try {
    writeFileSync(file, audioBytes);
    return audioSeconds(file);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

function verifyRenderedMp4(
  mp4Path: string,
  expectedAudioSeconds: number,
  expectedFrames: number,
  scale: 0.5 | 1,
) {
  const probeJson = JSON.parse(
    execFileSync(
      compositorBin('ffprobe'),
      ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', mp4Path],
      {encoding: 'utf8'},
    ),
  ) as {
    streams: {
      codec_name: string;
      codec_type: string;
      width: number;
      height: number;
      duration: string;
      nb_frames: string;
      r_frame_rate: string;
    }[];
  };

  const v = probeJson.streams.find(s => s.codec_type === 'video');
  const a = probeJson.streams.find(s => s.codec_type === 'audio');
  if (
    v?.codec_name !== 'h264' ||
    a?.codec_name !== 'aac' ||
    v.width !== 1080 * scale ||
    v.height !== 1920 * scale ||
    Number(v.nb_frames) !== expectedFrames ||
    v.r_frame_rate !== '30/1' ||
    Number(a.duration) + 0.05 < expectedAudioSeconds
  ) {
    throw new Error('Rendered MP4 failed stream, frame count, duration, or resolution verification.');
  }

  // PCM audio peak check (>= 80)
  const samples = execFileSync(
    compositorBin('ffmpeg'),
    ['-v', 'error', '-i', mp4Path, '-vn', '-ac', '1', '-ar', '8000', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1'],
    {maxBuffer: 3_000_000},
  );
  const start = samples.indexOf('data') + 8;
  let peak = 0;
  for (let i = start; i + 1 < samples.length; i += 2) {
    peak = Math.max(peak, Math.abs(samples.readInt16LE(i)));
  }
  if (samples.length < 4000 || peak < 80) {
    throw new Error('Decoded narration track in MP4 is silent or missing.');
  }

  // Rawvideo corruption decode check
  execFileSync(compositorBin('ffmpeg'), [
    '-v',
    'error',
    '-xerror',
    '-i',
    mp4Path,
    '-an',
    '-f',
    'null',
    '-c:v',
    'rawvideo',
    '-',
  ]);
}

export interface RenderStudioMediaOptions {
  projectId: string;
  runId: string;
  timeline: Timeline;
  audioBytes: Buffer;
  audioDurationSec: number;
  quality: 'draft' | 'final';
  renderCover: boolean;
  coverFrame?: number;
  storage: StudioStorage;
  onProgress?: (progress: number) => void | Promise<void>;
}

export interface RenderStudioMediaResult {
  videoKey: string;
  coverKey: string | null;
  coverFrame: number;
}

export async function renderStudioMedia(
  opts: RenderStudioMediaOptions,
): Promise<RenderStudioMediaResult> {
  const {
    projectId,
    runId,
    timeline,
    audioBytes,
    audioDurationSec,
    quality,
    renderCover,
    storage,
    onProgress,
  } = opts;

  const coverFrame = opts.coverFrame ?? pickCoverFrame(timeline);
  const videoFilename = quality === 'final' ? 'video-final.mp4' : 'video-draft.mp4';
  const videoKey = storageKeys.runMedia(projectId, runId, videoFilename);
  const coverKey = renderCover ? storageKeys.runMedia(projectId, runId, 'cover.jpg') : null;

  const workDir = mkdtempSync(join(tmpdir(), 'finmotion-studio-render-'));
  const publicDir = join(workDir, 'media');
  try {
    const {mkdirSync} = await import('node:fs');
    mkdirSync(publicDir, {recursive: true});
    writeFileSync(join(publicDir, 'voiceover.mp3'), audioBytes);

    const serveUrl = await bundle({
      entryPoint: resolve('src/index.ts'),
      publicDir,
    });

    const inputProps = {timeline, hasAudio: true};
    const composition = await selectComposition({
      serveUrl,
      id: 'ExplainerVideo',
      inputProps,
    });

    const mp4Out = join(workDir, videoFilename);
    const scale: 0.5 | 1 = quality === 'draft' ? 0.5 : 1;

    let lastReported = -1;
    let progressChain = Promise.resolve();
    await renderMedia({
      composition,
      inputProps,
      serveUrl,
      codec: 'h264',
      audioCodec: 'aac',
      concurrency: 4,
      scale,
      outputLocation: mp4Out,
      overwrite: true,
      onProgress: ({progress}) => {
        const rounded = Math.round(progress * 20) / 20;
        if (onProgress && rounded !== lastReported) {
          lastReported = rounded;
          progressChain = progressChain.then(() => onProgress(progress)).catch(() => {});
        }
      },
    });
    await progressChain;

    verifyRenderedMp4(mp4Out, audioDurationSec, timeline.frames, scale);
    await storage.putBinary(videoKey, readFileSync(mp4Out), 'video/mp4');

    if (renderCover && coverKey) {
      const coverOut = join(workDir, 'cover.jpg');
      await renderStill({
        composition,
        serveUrl,
        inputProps: {timeline, hasAudio: false},
        frame: Math.max(0, Math.min(timeline.frames - 1, coverFrame)),
        imageFormat: 'jpeg',
        jpegQuality: 88,
        output: coverOut,
        overwrite: true,
      });
      await storage.putBinary(coverKey, readFileSync(coverOut), 'image/jpeg');
    }

    return {videoKey, coverKey, coverFrame};
  } finally {
    rmSync(workDir, {recursive: true, force: true});
  }
}

export async function renderCoverStillOnly(opts: {
  projectId: string;
  runId: string;
  timeline: Timeline;
  coverFrame: number;
  storage: StudioStorage;
}): Promise<string> {
  const {projectId, runId, timeline, coverFrame, storage} = opts;
  const coverKey = storageKeys.runMedia(projectId, runId, 'cover.jpg');
  const workDir = mkdtempSync(join(tmpdir(), 'finmotion-still-'));
  try {
    const serveUrl = await bundle({entryPoint: resolve('src/index.ts')});
    const inputProps = {timeline, hasAudio: false};
    const composition = await selectComposition({serveUrl, id: 'ExplainerVideo', inputProps});
    const coverOut = join(workDir, 'cover.jpg');
    await renderStill({
      composition,
      serveUrl,
      inputProps,
      frame: Math.max(0, Math.min(timeline.frames - 1, coverFrame)),
      imageFormat: 'jpeg',
      jpegQuality: 88,
      output: coverOut,
      overwrite: true,
    });
    await storage.putBinary(coverKey, readFileSync(coverOut), 'image/jpeg');
    return coverKey;
  } finally {
    rmSync(workDir, {recursive: true, force: true});
  }
}
