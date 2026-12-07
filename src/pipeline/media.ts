import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, renameSync, rmSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import type {Timeline} from './lesson';

const binary = (name: string) => resolve('node_modules/@remotion/compositor-win32-x64-msvc', name + '.exe');

function probe(file: string) {
  return JSON.parse(
    execFileSync(binary('ffprobe'), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      encoding: 'utf8',
    }),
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
    format: {duration: string};
  };
}

export const audioSeconds = (path: string) => Number(probe(path).format.duration);

function verifySound(file: string) {
  const samples = execFileSync(
    binary('ffmpeg'),
    ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1'],
    {maxBuffer: 3000000},
  );
  const start = samples.indexOf('data') + 8;
  let peak = 0;
  for (let i = start; i + 1 < samples.length; i += 2) peak = Math.max(peak, Math.abs(samples.readInt16LE(i)));
  if (samples.length < 4000 || peak < 80) throw Error('Decoded narration is silent or missing.');
}

export async function renderRun(dir: string, timeline: Timeline, quality: 'draft' | 'final', publish = true) {
  const publicDir = join(dir, 'media');
  mkdirSync(publicDir, {recursive: true});
  copyFileSync(join(dir, 'voiceover.mp3'), join(publicDir, 'voiceover.mp3'));
  const serveUrl = await bundle({entryPoint: resolve('src/index.ts'), publicDir});
  const inputProps = {timeline, hasAudio: true};
  const tmp = join(dir, quality + '.partial.mp4');
  try {
    const composition = await selectComposition({serveUrl, id: 'ExplainerVideo', inputProps});
    await renderMedia({
      composition,
      inputProps,
      serveUrl,
      codec: 'h264',
      audioCodec: 'aac',
      concurrency: 4,
      scale: quality === 'draft' ? 0.5 : 1,
      outputLocation: tmp,
      overwrite: true,
    });
    const streams = probe(tmp).streams;
    const v = streams.find(s => s.codec_type === 'video');
    const a = streams.find(s => s.codec_type === 'audio');
    const scale = quality === 'draft' ? 0.5 : 1;
    if (
      v?.codec_name !== 'h264' ||
      a?.codec_name !== 'aac' ||
      v.width !== 1080 * scale ||
      v.height !== 1920 * scale ||
      Number(v.nb_frames) !== timeline.frames ||
      v.r_frame_rate !== '30/1' ||
      Number(a.duration) + 0.04 < audioSeconds(join(dir, 'voiceover.mp3'))
    ) {
      throw Error('Output streams failed duration, size, frame count or codec verification.');
    }
    verifySound(tmp);
    execFileSync(binary('ffmpeg'), ['-v', 'error', '-xerror', '-i', tmp, '-an', '-f', 'null', '-c:v', 'rawvideo', '-']);
    const file = join(dir, quality + '.mp4');
    renameSync(tmp, file);
    if (publish) {
      mkdirSync('out', {recursive: true});
      const staged = resolve('out', randomUUID() + '.partial.mp4');
      const shared = resolve('out', 'generated-' + quality + '.mp4');
      try {
        copyFileSync(file, staged);
        try {
          renameSync(staged, shared);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (process.platform !== 'win32' || !existsSync(shared) || (code !== 'EPERM' && code !== 'EBUSY')) throw error;
          console.warn('Windows could not replace the shared preview. The verified video is available at ' + file);
        }
      } finally {
        rmSync(staged, {force: true});
      }
    }
    return file;
  } finally {
    rmSync(tmp, {force: true});
  }
}
