# FinMotion

Turn a finance, economics, business, or data topic into a narrated 9:16 vertical motion-graphics explainer MP4 (1080×1920 @ 30 fps) backed by Google Search grounding, ElevenLabs word-level speech alignment, and Remotion infographics.

## Quick Start

Copy `.env.example` to `.env` and set your Gemini and ElevenLabs credentials:

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash
GEMINI_RESEARCH_MODEL=
ELEVENLABS_API_KEY=
ELEVENLABS_MODEL_ID=eleven_flash_v2_5
ELEVENLABS_MALE_VOICE_ID=
ELEVENLABS_FEMALE_VOICE_ID=
```

If using the bundled local Node toolchain in PowerShell:

```powershell
$env:Path = (Resolve-Path '.tools/node-v26.14.0-win-x64').Path + ';' + $env:Path
```

## CLI Usage

```sh
# Generate a grounded 25s vertical explainer (default duration 25s; accepts 10–60s)
npm run generate -- --topic "How Costco makes almost all its profit from memberships" --voice male

# Custom duration (e.g. 40s), light editorial paper theme, and 1080x1920 final quality
npm run generate -- --topic "Why hyperinflation destroyed the Zimbabwean dollar" --duration 40 --theme light --quality final

# Plan-only mode (runs Google Search grounding + script + storyboard, zero ElevenLabs credits)
npm run generate -- --topic "Why Silicon Valley Bank collapsed in 48 hours" --plan-only

# Skip the 4–5s stick-figure opener or skip live web search grounding
npm run generate -- --topic "How compound interest works" --no-skit --no-research --plan-only

# Resume an interrupted run or re-render offline at full 1080x1920 quality
npm run resume -- --run run-<id>
npm run render -- --run run-<id> --quality final

# Open Remotion Studio with the built-in 6-scene finance showcase
npm run dev
```

## Scene Catalog (4–5s Stickman Cold Open + 6 Infographic Archetypes)

By default, Scene 1 (`s1`, ~4–5s) opens with a relatable two-character vector skit (`skit_hook`, disable with `--no-skit`), and Scenes `s2..sN` cut to 6 deterministic financial infographic archetypes:

0. `skit_hook` — Two-character vector stick-figure cold open with cue-synced punchline speech bubble, expressions, and mini-prop (`s1` only)
1. `headline_hook` — Category badge, kinetic display headline, and cue-synced keyword highlight
2. `stat_callout` — Animated tabular-numeral counter (`$4.8B`, `+142%`) with delta pill and context card
3. `bar_chart` — Staggered horizontal bars comparing 2–5 companies, sectors, or benchmarks
4. `line_trend` — Progressive SVG time-series trend line with gradient fill and cue-pinned callout badge
5. `comparison` — Two-sided business/economic comparison cards with winning edge highlight
6. `process_flow` — 2–4 connected step cards illustrating causal economic or business mechanisms

## Run Artifacts

Each run writes deterministic checkpoints under `runs/run-<uuid>/`:
- `input.json` — Validated CLI configuration
- `research.json` & `sources.json` — Grounded factual brief and deduplicated web citations (`title`, `uri`)
- `narration.txt` & `segments.json` — Spoken script and locked character-offset word boundaries
- `storyboard.json` — Validated infographic scene plan
- `voiceover.mp3`, `alignment.json`, `words.json`, `timeline.json` — Timed narration and 30fps frame cues
- `draft.mp4` / `final.mp4` & `report.json` — Verified H.264 + AAC output and call telemetry
