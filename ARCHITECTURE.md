# FinMotion — Engineering Architecture & Pipeline Guide

FinMotion turns a short-form finance, economics, business, or data prompt into a verified `1080×1920` (`30 fps`, H.264 + AAC) vertical explainer MP4. This document explains the end-to-end data flow, component boundaries, persisted run artifacts, and key engineering invariants.

---

## 1. Core Design Principles

1. **Audio Is the Master Clock:** LLMs are poor at guessing exact spoken durations. Instead of forcing speech into fixed scene timers, FinMotion synthesizes the locked script first, measures actual character-level speech timestamps from ElevenLabs, and compiles every Remotion cut (`frame`) and visual highlight pop (`cue`) from the real audio clock.
2. **Decoupled, Validated AI Stages:** Rather than asking one prompt to research facts, write prose, and emit code, Gemini runs in three focused stages (`research` → `script` → `storyboard`). Every stage is validated locally in TypeScript/Zod before advancing—guaranteeing zero ElevenLabs TTS credits are spent on a malformed script or monotonous storyboard.
3. **Checkpoint Idempotency & Content-Addressed Caching:** Every stage writes an atomic JSON/text checkpoint inside `runs/run-<uuid>/`, and ElevenLabs responses are cached by `SHA-256([text, voice, model, format])` under `runs/.speech/`. Re-rendering at higher resolution (`--quality final`) or resuming after an interruption costs zero duplicate API calls.
4. **Pure Functional Rendering:** The Remotion bundle contains zero network or provider SDK code. Every frame `0..N-1` is a pure deterministic function of `(timeline, currentFrame)`, allowing headless Chromium workers to render frames in parallel without drift.

---

## 2. End-to-End Pipeline Flowchart

```mermaid
flowchart TD
    A["CLI Input (src/cli.ts)<br/>--topic, --duration, --theme, --quality, --no-research"] --> B["Stage 1: Init & PID Lock (src/pipeline/run.ts)<br/>Validate inputSchema -> claimRun(.active)"]
    B --> C{"--no-research?"}
    C -- "No (Default)" --> D["Stage 2a: Gemini + Google Search<br/>providers.ts :: research()"]
    C -- "Yes" --> E["Stage 2b: Offline Fallback Brief"]
    D --> F["Save research.json + sources.json"]
    E --> F
    F --> G["Stage 3: Gemini Scriptwriter<br/>Calibrated wordBudgetForDuration() -> narration.txt"]
    G --> H["Abbreviation-Safe Tokenizer<br/>lesson.ts :: segmentScript() -> segments.json"]
    H --> I["Stage 4: Gemini Infographic Director<br/>Structured JSON Schema -> validateStoryboard()"]
    I --> J{"--plan-only?"}
    J -- "Yes" --> K["Exit cleanly (0 TTS credits spent)"]
    J -- "No" --> L{"SHA-256 Cache Hit in runs/.speech/?"}
    L -- "Miss" --> M["Stage 5: ElevenLabs /with-timestamps<br/>providers.ts :: timedSpeech()"]
    L -- "Hit" --> N["Load Cached Audio + Alignment"]
    M --> N
    N --> O["Save voiceover.mp3 + alignment.json"]
    O --> P["Stage 6: Audio-to-Frame Compiler<br/>lesson.ts :: compile() -> words.json + timeline.json"]
    P --> Q["Stage 7: Remotion Bundle & Parallel Render<br/>media.ts :: renderRun() -> ExplainerVideo.tsx"]
    Q --> R["Stream & PCM Audio Verification<br/>ffprobe + ffmpeg rawvideo/PCM checks"]
    R --> S["Atomic Promotion<br/>runs/run-<id>/final.mp4 + out/generated-final.mp4"]
```

### Runtime Sequence Across Services

```mermaid
sequenceDiagram
    participant CLI as src/cli.ts
    participant Run as src/pipeline/run.ts
    participant Gem as Gemini API (@google/genai)
    participant Zod as src/pipeline/lesson.ts (Zod)
    participant TTS as ElevenLabs API
    participant Rem as Remotion + FFmpeg (media.ts)

    CLI->>Zod: inputSchema.parse(flags)
    CLI->>Run: run(lessonInput)
    Run->>Run: claimRun(.active) + write input.json
    opt research === true
        Run->>Gem: generateContent(tools: [googleSearch])
        Gem-->>Run: brief + groundingChunks
        Run->>Zod: extractSources() -> research.json, sources.json
    end
    loop Up to 3 attempts
        Run->>Gem: script(topic, wordBudget)
        Gem-->>Run: plain spoken prose
        Run->>Zod: check word count & segmentScript()
    end
    Run->>Run: Lock narration.txt + segments.json (SHA-256)
    loop Up to 3 repair attempts
        Run->>Gem: storyboard(segments, responseJsonSchema)
        Gem-->>Run: structured JSON scenes
        Run->>Zod: validateStoryboard(coverage, bounds, >=3 scene types)
    end
    Run->>TTS: POST /v1/text-to-speech/{voice}/with-timestamps
    TTS-->>Run: audio_base64 + character timestamps
    Run->>Zod: compile(text, segments, board, alignment, mp3Seconds)
    Zod-->>Run: timeline.json (30fps frames & cues)
    Run->>Rem: renderRun(dir, timeline, quality)
    Rem->>Rem: Bundle React -> Render H.264/AAC -> ffprobe + PCM check
    Rem-->>Run: Verified final.mp4 / draft.mp4
```

---

## 3. Repository Component Map

```text
StickAnimationAI/
├── src/
│   ├── cli.ts                   # CLI entry point: parses generate / resume / render flags
│   ├── index.ts                 # Remotion entry point: registers Root composition
│   ├── Root.tsx                 # Declares 1080x1920 @ 30fps ExplainerVideo composition
│   ├── ExplainerVideo.tsx       # 9:16 layout shell (progress header, scene router, word captions, showcase fixture)
│   ├── pipeline/
│   │   ├── lesson.ts            # Zod contracts, word-budget math, sentence tokenizer, storyboard validator, frame compiler
│   │   ├── providers.ts         # Gemini (research, script, storyboard + schema slimmer) & ElevenLabs timed TTS client
│   │   ├── run.ts               # Stateful checkpoint orchestrator, PID lock recovery, and .speech/ cache manager
│   │   └── media.ts             # Remotion bundler/renderer wrapper + ffprobe/ffmpeg stream & audio verification
│   └── scenes/
│       ├── theme.ts             # Editorial color tokens (dark terminal & light paper palettes) and font stacks
│       ├── Charts.tsx           # Data scenes: StatCalloutScene, BarChartScene, LineTrendScene
│       └── Layouts.tsx          # Structural scenes: HeadlineHookScene, ComparisonScene, ProcessFlowScene
└── tests/
    └── lesson.test.ts           # Offline unit & crash-recovery test suite (zero live API calls)
```

---

## 4. Detailed Stage-by-Stage Execution Walkthrough

### Stage 01 · CLI Validation & PID Run Lock (`src/cli.ts` → `src/pipeline/run.ts :: claimRun()`)
1. **Parse CLI Flags:** `node:util` `parseArgs` reads `--topic` (or `--idea` alias), `--duration`, `--voice`, `--theme`, `--quality`, `--no-research`, and `--plan-only`. If invoked in an interactive TTY with no `--topic`, prompts via `readline`.
2. **Fail-Fast Schema Validation:** `inputSchema.parse()` coerces `--duration` (`10..60`, default `25`), trims `topic` (`3..2000` chars), and rejects unknown flags before reading `.env` or making network requests.
3. **Crash-Safe PID Locking:** `claimRun()` writes `runs/run-<uuid>/.active` with `{ flag: 'wx' }`. On `EEXIST`, it acquires a `.active.recovering` mutex and probes `process.kill(ownerPid, 0)`—aborting if the owner is alive, or reclaiming the lock if `ESRCH` indicates a dead crashed process.
4. **Atomic State Persistence:** Writes `input.json` and initializes `manifest.json` using temp-file write + `renameSync` (`save()`).

### Stage 02 · Google Search Grounding & Citations (`src/pipeline/providers.ts :: gemini().research()`)
1. **Idempotency Check:** Skips immediately if `research.json` already exists in the run folder.
2. **Isolated Search Call:** Calls Gemini with `config: { tools: [{ googleSearch: {} }] }` in its own request (decoupled from `responseJsonSchema` mode so tool execution never conflicts with constrained JSON decoding).
3. **Citation Deduplication:** `extractSources()` inspects `candidates[0].groundingMetadata.groundingChunks`, validates HTTP(S) URLs, deduplicates by URI, falls back to hostname when titles are missing, and writes `research.json` + `sources.json`.
4. **Offline Mode:** When `--no-research` is set, writes an explicit ungrounded brief and empty `sources: []` without calling Search.

### Stage 03 · Calibrated Scriptwriting & Character-Offset Locking (`src/pipeline/lesson.ts`)
1. **Empirical Word-Budget Math:** `wordBudgetForDuration(25)` computes `{ min: 54, max: 77 }` words (prompting Gemini toward `~66` words for `~24.5s` of `eleven_flash_v2_5` speech + `0.5s` end hold ≈ `25.0s`).
2. **Spoken-Prose Generation:** Prompts Gemini for a counterintuitive hook → concrete mechanism → punchy takeaway, writing numbers/symbols as spoken English (`"fifteen percent"`, `"US Treasury"`) with up to 3 word-count feedback retries.
3. **Abbreviation-Safe Tokenization:** `segmentScript(text)` scans `\S+` tokens, records exact `[start, end]` character indices (`text.slice(w.start, w.end) === w.text`), and splits sentences without false breaks on `U.S.`, `vs.`, `Inc.`, single initials, or decimals (`4.8`).
4. **Immutability Hash:** Saves `narration.txt` + `segments.json` and records `SHA-256(text)` as `manifest.narrationHash`.

### Stage 04 · DFA-Slimmed Storyboarding & Diversity Validation (`providers.ts` + `lesson.ts`)
1. **Grammar State Slimming:** Converts `storyboardSchema` via `z.toJSONSchema()` and strips `minLength`/`maxLength`/`minimum`/`maximum`/`minItems`/`maxItems` via `geminiJsonSchema()` so 6-branch union schemas never exceed Gemini's constrained-decoding DFA state limit (`HTTP 400`).
2. **Structured Scene Assignment:** Gemini maps every segment `s1..sN` in order to one of `headline_hook`, `stat_callout`, `bar_chart`, `line_trend`, `comparison`, or `process_flow`, plus a zero-based `wordIndex` trigger cue.
3. **Strict Local Zod Repair Loop:** `validateStoryboard()` enforces 1:1 segment ordering, valid `wordIndex`, valid `highlightIndex`/`calloutIndex`/`activeStep`, string length caps, `>= 3` distinct scene types (when `>= 4` segments), and `< 3` consecutive identical scene types—feeding validation errors back to Gemini up to 3 times.
4. **Plan-Only Exit:** If `--plan-only` was passed, records `stage: "planned"` and exits cleanly with `0` ElevenLabs calls.

### Stage 05 · ElevenLabs Character-Aligned Speech (`providers.ts :: timedSpeech()`)
1. **Content-Addressed Cache Lookup:** Checks `runs/.speech/<sha256([text, voiceId, modelId, 'mp3_44100_128'])>/timed.json`. Cache hits bypass ElevenLabs completely (`manifest.speechCacheHit = true`).
2. **Double-Charge Protection:** Creates an exclusive `pending` marker file before calling `/v1/text-to-speech/{voice_id}/with-timestamps`. Auto-clears `pending` on HTTP `4xx`, but retains it on network timeouts/`5xx` so usage is checked before retrying.
3. **Media Materialization:** Saves `alignment.json` and decodes `audio_base64` to `voiceover.mp3`.

### Stage 06 · Audio-Master-Clock to 30fps Frame Compiler (`lesson.ts :: compile()`)
1. **Duration & Monotonicity Checks:** Measures actual decoded MP3 duration via `ffprobe` (`0 < seconds <= 60`) and validates monotonic character start/end arrays.
2. **Character-to-Word Mapping:** Maps each locked word's `[start, end]` character span onto character timestamps in $O(1)$ when `characters.join('') === text`, or reconciles expanded numbers/acronyms via `normalizeToken()` when normalized alignment is used.
3. **Drift-Free Frame Conversion:** Computes `frame = i === 0 ? 0 : Math.round(firstWord.start * 30)`, `cue = Math.round(cueWord.start * 30)`, and `frames = Math.min(1800, Math.ceil(seconds * 30) + 15)`, writing `words.json` + `timeline.json`.

### Stage 07 · Remotion Parallel Render & FFmpeg Quality Gate (`media.ts :: renderRun()`)
1. **Sandboxed Media Staging:** Copies only `voiceover.mp3` into `runs/run-<id>/media/` (`publicDir`), keeping `.env` and project source out of static asset serving.
2. **Parallel Chromium Render:** Bundles `src/index.ts`, resolves dynamic `durationInFrames: timeline.frames`, and renders H.264 + AAC into `<quality>.partial.mp4` (`540×960` draft at `scale: 0.5`, `1080×1920` final at `scale: 1`).
3. **4-Way Integrity Verification:** Asserts codecs/dimensions/frame count via `ffprobe`, decodes 8 kHz mono 16-bit PCM (`peak >= 80`) via `verifySound()`, and decodes full rawvideo (`ffmpeg -xerror`) to catch corrupt frames.
4. **Atomic Promotion:** Renames `.partial.mp4` to `draft.mp4`/`final.mp4`, copies to `out/generated-<quality>.mp4`, and writes `report.json`.

---

## 5. Run Folder Checkpoints (`runs/run-<uuid>/`)

Every run produces inspectable, deterministic files on disk:

| File | Created In Stage | Purpose |
| --- | --- | --- |
| `.active` | Lock acquisition | Stores current Node `process.pid` (`wx` exclusive create). Automatically cleaned in `finally`; dead PIDs (`ESRCH`) are safely reclaimed on `resume`. |
| `manifest.json` | Every stage | Live progress tracker (`stage`, `geminiCalls`, `elevenLabsCalls`, `sourceCount`, `narrationHash`, `elapsedMs`, `error`). Written via atomic `.tmp` + `renameSync`. |
| `input.json` | `input` | Normalized CLI parameters (`topic`, `duration` default `25`, `voice`, `theme`, `quality`, `research`). |
| `research.json` | `research` | Factual brief + search queries + source list returned by Gemini Search grounding (or offline fallback). |
| `sources.json` | `research` | Deduplicated `{ title, uri }[]` citations extracted from `groundingMetadata.groundingChunks`. |
| `narration.txt` | `script` | Canonical spoken prose written in TTS-friendly words (e.g., `"fifteen percent"` rather than `"15%"`). |
| `segments.json` | `script` | Deterministic sentence & word array with exact `[start, end]` character indices into `narration.txt`. |
| `storyboard.json` | `storyboard` | Validated `kicker` + `scenes[]` plan mapping each `s1..sN` segment and zero-based `wordIndex` cue to 1 of 6 infographic layouts. |
| `voiceover.mp3` | `speech` | Decoded 44.1 kHz 128 kbps MP3 narration track from ElevenLabs. |
| `alignment.json` | `speech` | Raw `characters[]`, `character_start_times_seconds[]`, and `character_end_times_seconds[]` from ElevenLabs. |
| `words.json` | `timing` | Word-level start/end timestamps resolved against `segments.json`. |
| `timeline.json` | `timing` | Complete render payload (`kicker`, `theme`, `frames`, `words[]`, and `scenes[]` with 30fps `frame` & `cue` integers). |
| `draft.mp4` / `final.mp4` | `render` | Verified MP4 (`540×960` for `draft`, `1080×1920` for `final`), also copied atomically to `out/generated-<quality>.mp4`. |
| `report.json` | `verified` | Final run summary including frame count and total elapsed milliseconds. |

---

## 6. Key Engineering Mechanics

### 6.1 Word-Budget Calibration (`wordBudgetForDuration`)
Empirical measurements of `eleven_flash_v2_5` show a natural speaking rate of **~2.7–2.85 words/sec**. For a target `seconds` (`10..60`, default `25`):
- `speechSeconds = Math.max(8, seconds - 0.5)` (reserving `0.5s` / `15` frames for the ending visual hold).
- `wordBudgetForDuration(25)` sets an acceptance band of **`54–77` words** (aiming at `~66` words in the system prompt), which lands spoken audio right around `24.5s` + `0.5s` hold = **`~25.0s`** (`~750` frames) while capping `60s` runs at `150` words so audio never exceeds the `60.0s` (`1800`-frame) ceiling.

### 6.2 Constrained Decoding Schema Slimming (`geminiJsonSchema`)
`storyboardSchema` is a 6-branch union (`headline_hook`, `stat_callout`, `bar_chart`, `line_trend`, `comparison`, `process_flow`). Passing dozens of nested `minLength`/`maxLength`/`minimum`/`maximum` constraints into Gemini's grammar compiler causes DFA state explosion (`HTTP 400: too many states for serving`).
- `geminiJsonSchema()` in `src/pipeline/providers.ts` strips numeric/length bounds from the JSON Schema sent to Gemini while keeping exact object shapes, `enum` discriminators, and `additionalProperties: false`.
- Full bounds (`bars.length` `2..5`, `highlightIndex` range, label character caps, and `>= 3` distinct scene types) are enforced immediately afterward in Node via `validateStoryboard()`, feeding any error message back into Gemini (up to 3 attempts).

### 6.3 Character-to-Word Alignment (`compile`)
ElevenLabs returns timestamps per character (`alignment.characters`).
- When `characters.join('') === narrationText`, `compile()` indexes `starts[units[word.start]]` and `ends[units[word.end - 1]]` directly in $O(N)$ time with zero drift.
- If ElevenLabs falls back to `normalized_alignment` (expanding `"14%"` → `"fourteen percent"`, `"2024"` → `"twenty twenty four"`, or `"GDP"` → `"G D P"`), `normalizeToken()` reconciles multi-token expansions against each locked word without shifting subsequent cues.

### 6.4 9:16 Safe Zones & Cue-Synced Motion Graphics (`ExplainerVideo.tsx`)
On a `1080×1920` vertical phone canvas, UI elements are partitioned into non-overlapping horizontal bands:
- **Top Header (`y = 68..155px`):** Progress bar + uppercase topic kicker + `01 / 05` scene counter.
- **Infographic Stage (`y = 175..1360px`):** Active scene component receives `sceneAge = frame - scene.frame` (driving entrance `spring()` and chart/counter reveals) and `cueAge = frame - scene.cue` (triggering secondary emphasis pops—such as delta badges, winning card borders, highlighted bars, or trend callout pins—on the exact spoken word).
- **Caption Band (`y = 1410..1660px`):** 4-word rolling phrase chunks with the currently spoken word highlighted in `palette.highlight`, positioned above Reels/Shorts bottom chrome.

### 6.5 Post-Render Stream & Audio Verification (`media.ts`)
Before promoting `.partial.mp4`, `renderRun()` verifies:
1. `ffprobe` confirms `h264` video + `aac` audio, exact target width/height, `30/1` frame rate, `nb_frames === timeline.frames`, and audio duration matching `voiceover.mp3`.
2. `verifySound()` decodes audio to mono 8 kHz 16-bit PCM via `ffmpeg` and asserts peak amplitude `>= 80` so silent/corrupt renders never overwrite a working video.
3. Full rawvideo decode (`ffmpeg -xerror -f null`) confirms zero corrupt H.264 frames.

---

## 7. How to Add a New Infographic Scene Type

To add a 7th scene archetype (for example, `donut_chart` or `quote_callout`):

1. **Define the Zod schema** in `src/pipeline/lesson.ts` (with `...cueFields` and `type: z.enum(['donut_chart'])`), add it to `sceneSchema`, and add any index-bound checks in `validateStoryboard()`.
2. **Describe when to pick it** in the `storyboard` system prompt inside `src/pipeline/providers.ts`.
3. **Build the React component** in `src/scenes/Charts.tsx` or `src/scenes/Layouts.tsx` using `(scene, sceneAge, cueAge, fps, palette)` and pure Remotion `spring()` / `interpolate()` helpers.
4. **Add the `case` branch** in `RenderScene` inside `src/ExplainerVideo.tsx`.
5. **Run checks:** `npm run typecheck && npm test && npm run render:smoke`.
