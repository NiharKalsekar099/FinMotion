import {createHash, randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync} from 'node:fs';
import {resolve, join, basename} from 'node:path';
import {parseEnv} from 'node:util';
import {
  compile,
  inputSchema,
  researchRecordSchema,
  segmentScript,
  validateStoryboard,
  wordBudgetForDuration,
  type LessonInput,
} from './lesson';
import {gemini, required, timedSpeech} from './providers';
import {audioSeconds, renderRun} from './media';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');

function save(path: string, data: unknown) {
  const tmp = path + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, path);
}

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

export function claimRun(lock: string) {
  const claim = () => writeFileSync(lock, String(process.pid), {flag: 'wx'});
  try {
    claim();
    return;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
  const recovery = lock + '.recovering';
  writeFileSync(recovery, String(process.pid), {flag: 'wx'});
  try {
    if (existsSync(lock)) {
      const pid = Number(readFileSync(lock, 'utf8'));
      if (!Number.isSafeInteger(pid) || pid <= 0) throw Error('Invalid lock owner. Inspect ' + lock);
      try {
        process.kill(pid, 0);
        throw Error('Run is already active (PID ' + pid + ').');
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e;
      }
      rmSync(lock);
    }
    claim();
  } finally {
    rmSync(recovery);
  }
}

export async function run(
  input: LessonInput | undefined,
  runId: string | undefined,
  mode: string,
  planOnly: boolean,
  quality?: LessonInput['quality'],
) {
  const id = runId ?? 'run-' + randomUUID();
  if (!/^run-[\w-]+$/.test(id)) throw Error('Invalid run ID.');
  const dir = resolve('runs', id);
  mkdirSync('runs', {recursive: true});
  if (!runId) mkdirSync(dir);
  const path = (file: string) => join(dir, file);
  const lock = path('.active');
  claimRun(lock);
  const started = Date.now();
  const manifest = existsSync(path('manifest.json'))
    ? json(path('manifest.json'))
    : {
        id,
        stage: 'input',
        geminiCalls: 0,
        elevenLabsCalls: 0,
        sourceCount: 0,
        elapsedMs: 0,
      };
  const record = (stage: string) => {
    manifest.stage = stage;
    save(path('manifest.json'), manifest);
  };
  console.log('Run:', id, 'at', dir);
  try {
    if (input) save(path('input.json'), input);
    const lesson = inputSchema.parse(json(path('input.json')));
    if (mode === 'render') {
      if (!existsSync(path('timeline.json'))) throw Error('No completed timeline. Resume generation first.');
      return console.log(await renderRun(dir, json(path('timeline.json')), quality ?? lesson.quality));
    }

    const env = {...process.env, ...(existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {})};
    const creds = () =>
      gemini(env, () => {
        manifest.geminiCalls++;
        record(manifest.stage);
      });
    manifest.geminiModel = env.GEMINI_MODEL;

    const researchPath = path('research.json');
    const sourcesPath = path('sources.json');
    if (!existsSync(researchPath)) {
      record('research');
      if (lesson.research) {
        const result = await creds().research(lesson.topic);
        save(researchPath, result);
        save(sourcesPath, {queries: result.queries, sources: result.sources});
      } else {
        const fallback = {
          brief: 'Research grounding disabled (--no-research). Use established financial and economic facts.',
          queries: [] as string[],
          sources: [],
        };
        save(researchPath, fallback);
        save(sourcesPath, {queries: [], sources: []});
      }
    }
    const researchData = researchRecordSchema.parse(json(researchPath));
    manifest.sourceCount = researchData.sources.length;
    manifest.searchQueries = researchData.queries;

    const narration = path('narration.txt');
    if (!existsSync(narration)) {
      record('script');
      const {min, max} = wordBudgetForDuration(lesson.duration);
      const writer = creds();
      let feedback = '';
      for (let attempt = 0; attempt < 3; attempt++) {
        const text = await writer.script(lesson, researchData.brief, min, max, feedback);
        const length = text.split(/\s+/).filter(Boolean).length;
        const segCount = segmentScript(text).length;
        if (length >= min && length <= max && segCount >= 2 && !/^```|^#|^\s*[-*]\s/m.test(text)) {
          writeFileSync(narration, text);
          break;
        }
        feedback = `Previous draft had ${length} words across ${segCount} sentences. Stay strictly within ${min}–${max} words and at least 2 plain sentences without bullet lists or markdown.`;
      }
      if (!existsSync(narration)) throw Error('Script outside the target word budget after revisions.');
    }

    const text = readFileSync(narration, 'utf8');
    const segments = segmentScript(text);
    save(path('segments.json'), segments);
    manifest.narrationHash = hash(text);

    const boardPath = path('storyboard.json');
    if (!existsSync(boardPath)) {
      record('storyboard');
      const director = creds();
      let feedback = '';
      for (let attempt = 0; attempt < 3; attempt++) {
        const reply = await director.storyboard(lesson.topic, segments, researchData.brief, lesson.skit, feedback);
        try {
          save(boardPath, validateStoryboard(JSON.parse(reply), segments, lesson.skit));
          break;
        } catch (e) {
          feedback = (e as Error).message.slice(0, 1000);
        }
      }
      if (!existsSync(boardPath)) throw Error('Storyboard validation: ' + feedback);
    }
    const board = validateStoryboard(json(boardPath), segments, lesson.skit);

    if (planOnly) {
      record('planned');
      console.log('Storyboard:', boardPath);
      console.log('Sources (' + researchData.sources.length + '):', sourcesPath);
      return;
    }

    const audio = path('voiceover.mp3');
    if (!existsSync(audio)) {
      record('speech');
      const voice = required(env, 'ELEVENLABS_' + lesson.voice.toUpperCase() + '_VOICE_ID');
      const model = required(env, 'ELEVENLABS_MODEL_ID');
      manifest.voiceModel = model;
      const cache = resolve('runs', '.speech', hash(JSON.stringify([text, voice, model, 'mp3_44100_128'])));
      mkdirSync(cache, {recursive: true});
      const response = join(cache, 'timed.json');
      const pending = join(cache, 'pending');
      if (!existsSync(response)) {
        const key = required(env, 'ELEVENLABS_API_KEY');
        if (existsSync(pending)) {
          throw Error('Speech request already pending or outcome unknown. Check ElevenLabs usage before retrying.');
        }
        writeFileSync(pending, id, {flag: 'wx'});
        manifest.elevenLabsCalls++;
        record('speech');
        try {
          const speech = await timedSpeech(text, voice, model, key);
          save(response, speech);
          rmSync(pending);
        } catch (e) {
          if (/^ElevenLabs HTTP 4\d\d/.test((e as Error).message)) rmSync(pending, {force: true});
          throw e;
        }
      } else {
        manifest.speechCacheHit = true;
      }
      const speech = json(response);
      save(path('alignment.json'), {alignment: speech.alignment, normalized_alignment: speech.normalized_alignment});
      writeFileSync(audio, Buffer.from(speech.audio_base64, 'base64'));
    }

    record('timing');
    const alignment = json(path('alignment.json'));
    const timeline = compile(
      text,
      segments,
      board,
      alignment.alignment ?? alignment.normalized_alignment,
      audioSeconds(audio),
      lesson.theme,
    );
    save(path('words.json'), timeline.words);
    save(path('timeline.json'), timeline);

    record('render');
    const output = await renderRun(dir, timeline, lesson.quality);
    manifest.output = basename(output);
    delete manifest.error;
    record('verified');
    save(path('report.json'), {...manifest, frames: timeline.frames, elapsedMs: manifest.elapsedMs + Date.now() - started});
    console.log('Video:', output);
    if (researchData.sources.length) console.log('Sources:', sourcesPath);
  } catch (e) {
    manifest.error = (e as Error).message;
    throw e;
  } finally {
    manifest.elapsedMs += Date.now() - started;
    save(path('manifest.json'), manifest);
    rmSync(lock, {force: true});
  }
}
