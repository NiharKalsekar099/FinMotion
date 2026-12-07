# FinMotion — System Design Document

**Status:** Approved Architecture · **Version:** 2.0 · **Date:** December 6, 2026  
**Stack:** Next.js App Router (Monorepo Root) · Vercel + Vercel Sandbox (`@remotion/vercel`) · Cloudflare R2 (Media + JSON State + TTS Cache) · Instagram Graph API (OAuth + Reels Publishing)

---

## 1. Executive Summary & Finalized Decisions

FinMotion’s CLI pipeline (`src/pipeline/`) already converts a single finance, economics, or business prompt into a fact-checked, character-synced `1080×1920` (`30 fps`, H.264 + AAC) vertical MP4.

This System Design wraps that engine in a **cloud-ready personal creator studio** with **\$0 fixed monthly server/database overhead**:

| Design Area | Finalized Decision | Why This Wins |
| --- | --- | --- |
| **1. Repo Layout** | **Single Repo Root:** Next.js App Router (`app/`) sits directly alongside `src/` | Shares `package.json` and imports Zod schemas (`inputSchema`, `Timeline`) directly from `src/pipeline/lesson.ts` with zero type drift. |
| **2. Hosting & Video Compute** | **Local Dev First → Vercel + Vercel Sandbox (`@remotion/vercel`)** | Runs locally via `@remotion/renderer` during development, and renders in ephemeral cloud Linux microVMs (`createSandbox` + `renderMediaOnVercel`) on Vercel Hobby with zero idle server bills and no AWS IAM setup. |
| **3. Storage & State (Zero-DB)** | **Single Private Cloudflare R2 Bucket** | Stores MP4s, `cover.jpg`, `.speech/` TTS cache, encrypted Instagram token, and project/run JSON manifests in one private S3-compatible bucket (**\$0 egress**, zero external SQL database to manage). |
| **4. Studio Access Control** | **Master Passcode (`STUDIO_PASSWORD`)** | Single passcode login issues a 30-day `HttpOnly` signed session cookie, protecting AI/TTS credits and Instagram publishing on public `.vercel.app` URLs without third-party auth bloat. |
| **5. Default Render & Iteration** | **Fast `540×960` Draft + Free `1080p` Upgrade & Zero-TTS Visual Re-rolls** | Previews render ~2.5× faster in `draft`; auto-upgrades to `1080×1920` `final` at **0 AI/TTS cost** when publishing or downloading HD. Includes **Re-roll Visuals** and **Switch Theme (`Dark` ↔ `Light`)** reusing cached ElevenLabs audio (**0 TTS credits**). |
| **6. Instagram Integration** | **Full "Connect Instagram" OAuth + Idempotent Reels Publisher** | Uses **Instagram API with Instagram Login** (`Creator` / `Business` account), encrypts 60-day tokens with `AES-256-GCM`, feeds 1-hour presigned R2 URLs to Meta, and prevents duplicate Reels on network timeouts. |

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Creator Browser (Desktop / Phone)"]
        Login["Passcode Gate (STUDIO_PASSWORD)"]
        UI["Next.js Studio UI (app/)<br/>Configure · Stepper · 9:16 Player · Re-roll · Publish"]
    end

    subgraph VercelApp["Next.js Server (localhost:3000 in Dev -> Vercel in Cloud)"]
        API["Route Handlers (app/api/*)<br/>Session · Orchestrator · Presigned URLs · IG OAuth & Publish"]
        Core["Shared Pipeline Logic (src/pipeline/)<br/>research -> script -> storyboard -> speech -> compile"]
    end

    subgraph Compute[" Dual-Mode Remotion Renderer (RENDER_BACKEND) "]
        LocalR["Local Mode: @remotion/renderer<br/>Headless Chromium + FFmpeg on PC"]
        SandboxR["Cloud Mode: @remotion/vercel<br/>Ephemeral Vercel Sandbox VM<br/>renderMediaOnVercel + renderStillOnVercel"]
    end

    subgraph R2Bucket["Cloudflare R2 (Single Private Bucket: finmotion-media)"]
        State[("JSON State & Cache<br/>state/projects.json (ETag)<br/>projects/<id>/project.json<br/>state/instagram.enc.json<br/>cache/speech/<sha256>.json")]
        Media[("Private Media Assets<br/>video-draft.mp4 (540x960)<br/>video-final.mp4 (1080x1920)<br/>cover.jpg (1080x1920)")]
    end

    subgraph Providers["External APIs"]
        Gem["Google Gemini API<br/>Search · Script · Storyboard · IG Caption"]
        TTS["ElevenLabs API<br/>/with-timestamps MP3"]
        IG["Instagram Graph API (v21+)<br/>OAuth · /media · /media_publish"]
    end

    Login --> UI
    UI <-->|"HTTPS + Progress Polling/SSE"| API
    API --> Core
    Core <--> Gem
    Core <--> TTS
    Core <-->|"Read/Write JSON & TTS Cache"| State

    API -->|"Dev"| LocalR
    API -->|"Prod (Presigned PUT URL)"| SandboxR
    LocalR -->|"PutObject"| Media
    SandboxR -->|"Direct HTTPS PUT (No Vercel Blob needed)"| Media

    Media -.->|"1h Presigned GET URL"| UI
    API -->|"1. POST /{igUserId}/media (Presigned R2 URL)"| IG
    Media -.->|"2. Meta Fetches MP4 & Cover ($0 Egress)"| IG
    API -->|"3. Poll FINISHED -> POST /media_publish"| IG
```

---

## 3. Repository Structure (Unified Root)

Adding Next.js directly in the root keeps `src/` untouched for CLI usage (`npm run generate` continues working offline/CLI-first) while `app/` powers the Web UI and API:

```text
StickAnimationAI/
├── app/                              # Next.js App Router (Web UI + Backend Routes)
│   ├── layout.tsx
│   ├── page.tsx                      # Main 3-column Studio Workspace
│   ├── login/page.tsx                # STUDIO_PASSWORD gate
│   └── api/
│       ├── auth/route.ts             # Login / logout signed HttpOnly cookie
│       ├── projects/route.ts         # List & create projects
│       ├── projects/[id]/
│       │   ├── route.ts              # Get project (with fresh 1h R2 presigned URLs) / Delete project
│       │   ├── generate/route.ts     # Full generate / Regenerate All
│       │   ├── reroll/route.ts       # Re-roll Visuals or Switch Theme (0 TTS credits!)
│       │   ├── upgrade/route.ts      # Upgrade Draft 540p -> Final 1080p (0 AI & 0 TTS credits!)
│       │   ├── post-package/route.ts # Edit IG caption / hashtags
│       │   └── publish/route.ts      # Idempotent Instagram Reels publish / status poll
│       └── instagram/
│           ├── connect/route.ts      # Redirects to Instagram OAuth authorize URL
│           ├── callback/route.ts     # Exchanges code -> 60-day token -> AES-256-GCM -> R2
│           └── disconnect/route.ts   # Removes stored IG credentials
├── src/
│   ├── cli.ts                        # Existing CLI entry point (preserved)
│   ├── index.ts                      # Remotion entry point
│   ├── Root.tsx                      # ExplainerVideo 1080x1920 @ 30fps composition
│   ├── ExplainerVideo.tsx            # 9:16 layout shell
│   ├── scenes/                       # SkitScene.tsx, Charts.tsx, Layouts.tsx, theme.ts
│   ├── pipeline/
│   │   ├── lesson.ts                 # Shared Zod contracts, tokenizer, storyboard validator, compiler
│   │   ├── providers.ts              # Gemini (research, script, storyboard, postPackage) & ElevenLabs
│   │   ├── run.ts                    # Existing CLI orchestrator
│   │   └── media.ts                  # Local Remotion + FFmpeg verifier
│   └── cloud/                        # New cloud adapters used by app/api/*
│       ├── r2.ts                     # S3 client: JSON ETag store, TTS cache, presigned GET/PUT URLs
│       ├── renderer.ts               # Dual-mode adapter: local (@remotion/renderer) vs @remotion/vercel
│       ├── crypto.ts                 # AES-256-GCM token encryption + HMAC session cookies
│       └── instagram.ts              # Instagram OAuth + Reels container state machine
└── next.config.ts
```

---

## 4. Detailed Subsystem Design

### 4.1 Cloudflare R2 Zero-DB Layout & Concurrency Safety

Using one **private** Cloudflare R2 bucket (`finmotion-media`) eliminates provisioning a separate SQL database while staying well inside Cloudflare’s permanent free tier (`10 GB` storage, `1M` writes/mo, `10M` reads/mo, **\$0 egress**):

```text
finmotion-media (Private Bucket)
├── state/
│   ├── projects-index.json           # Lightweight array of project summaries (updated with If-Match ETag)
│   └── instagram.enc.json            # AES-256-GCM encrypted 60-day IG access token + @username + expiry
├── cache/
│   └── speech/
│       └── <sha256>.json             # Cloud equivalent of runs/.speech/ (audio_base64 + char timestamps)
└── projects/
    └── <projectId>/
        ├── project.json              # Canonical project state, settings, activeRunId, publish history
        └── runs/
            └── <runId>/
                ├── artifacts.json    # { input, research, sources, narration, segments, storyboard, timeline, postPackage }
                ├── voiceover.mp3     # Cached narration MP3 (served via presigned GET to Sandbox during render)
                ├── video-draft.mp4   # 540x960 fast preview
                ├── video-final.mp4   # 1080x1920 broadcast master (created on demand / publish)
                └── cover.jpg         # 1080x1920 JPEG Reel cover frame
```

**Optimistic Locking & Single-Winner Cleanup:**
- Updates to `state/projects-index.json` and `project.json` use S3 `If-Match: <ETag>` headers (retrying once on conflict) so concurrent tabs never silently overwrite state.
- **Safe Replacement (`R08` & `R09`):** `project.json` keeps `activeRunId` pointing to the previous working run while a new `run-<uuid>` executes. Only after the new video finishes rendering and uploading to R2 does `activeRunId` flip—immediately followed by `DeleteObjectsCommand` removing superseded `runs/<oldRunId>/*` media files.

---

### 4.2 Dual-Mode Rendering (`local` vs. `Vercel Sandbox`)

`src/cloud/renderer.ts` exposes a single interface (`renderVideoAndCover(run, quality)`) backed by `RENDER_BACKEND=local | vercel`:

1. **Local Mode (`RENDER_BACKEND=local`, default on `localhost`):**
   - Uses existing `@remotion/bundler` + `@remotion/renderer` + `ffprobe`/`ffmpeg` verification in `src/pipeline/media.ts`, renders `cover.jpg` via `renderStill()`, and uploads both files to R2 via `PutObjectCommand`.
2. **Vercel Sandbox Mode (`RENDER_BACKEND=vercel`, used in production on Vercel):**
   - Spawns an ephemeral Linux microVM via `@remotion/vercel` (`createSandbox()`), pre-equipped with Headless Chrome and FFmpeg.
   - Passes `timeline` + a presigned R2 `GET` URL for `voiceover.mp3` in `inputProps` (updating `ExplainerVideo.tsx` so `<Html5Audio src={audioUrl ?? staticFile('voiceover.mp3')} />` works seamlessly with both local files and HTTPS presigned audio!).
   - Calls `renderMediaOnVercel({ detached: true, scale: quality === 'draft' ? 0.5 : 1 })` and `renderStillOnVercel()` (at frame `scenes[0].cue + 15` so the hook graphic is fully popped on the cover).
   - **Direct Sandbox → R2 Upload (Skipping Paid Vercel Blob):** Generates two 15-minute **Presigned R2 `PUT` URLs** (`video-<quality>.mp4` and `cover.jpg`) and uploads the rendered files straight from the Sandbox VM to Cloudflare R2 over HTTPS before the Sandbox shuts down.

---

### 4.3 Smart Iteration Modes (Zero Wasted Credits)

Because FinMotion decouples `script`, `storyboard`, `speech`, and `render`, the Studio UI unlocks four distinct iteration actions with clear cost badges:

| UI Action | Gemini Calls | ElevenLabs Calls | Render Cost | What Happens Under the Hood |
| --- | --- | --- | --- | --- |
| **Generate / Regenerate All** | `2–3` | `1` *(0 if same text)* | `540p` Draft | Runs full pipeline (`research` → `script` → `storyboard` → `speech` → `compile` → `draft.mp4` + `postPackage`). |
| **Re-roll Visuals Only** | `1` | **`0`** | `540p` Draft | Keeps locked `narration.txt` + cached `voiceover.mp3` & `alignment`, asks Gemini for a fresh `storyboard.json`, recompiles `timeline.json`, and renders a new `draft.mp4`. |
| **Switch Theme (`Dark` ↔ `Light`)** | **`0`** | **`0`** | `540p` Draft | Flips `timeline.theme` on existing `timeline.json` and re-renders `draft.mp4` with zero AI or voice calls. |
| **Upgrade to 1080p HD** *(or click Publish)* | **`0`** | **`0`** | `1080p` Final | Re-renders existing `timeline.json` at `scale: 1` (`1080×1920`) + `cover.jpg` and uploads `video-final.mp4` to R2. |

---

### 4.4 Web Studio UI Layout

A clean, responsive 3-pane workspace (`app/page.tsx`):

1. **Sidebar — Projects & Instagram Connection:**
   - Top pill showing Instagram connection status (`Connected: @yourhandle` with token expiry indicator, or **Connect Instagram** button).
   - List of saved projects with status chips (`Draft`, `1080p Ready`, `Published`, `Failed`) + **New Video** and **Delete** actions.
2. **Center Pane — Prompt, Controls & Live Stage Progress:**
   - Topic prompt box + compact controls (`Duration` 10–60s default 25s, `Voice` Male/Female, `Theme` Dark/Light, `Stick Skit Opener` on/off, `Google Search` on/off).
   - Live 7-stage progress bar showing current stage (`Researching sources...` → `Writing narration...` → `Directing visuals...` → `Synthesizing voice...` → `Rendering MP4...`). If Search hits free-tier rate limits, displays a 1-click **"Continue Without Search"** fallback.
   - Collapsible **Script & Sources Inspector** showing the spoken script alongside clickable citation links from `sources.json`.
3. **Right Pane — `9:16` Phone Player & Reels Publisher:**
   - Crisp `9:16` player with **Reels Safe-Zone Guide** overlay toggle, **Re-roll Visuals (0 Voice Credits)**, **Flip Theme**, and **Download MP4 (Draft / 1080p HD)**.
   - **Instagram Post Package Card:**
     - Editable `Caption` + `Hashtags` box (auto-drafted by Gemini right after storyboard generation, with character & hashtag counters).
     - `Cover Frame` preview (`cover.jpg`) with a frame-timestamp scrubber if you want to pick a different cover moment.
     - **Publish to Instagram Reels** button with explicit confirmation modal showing target `@username`, video resolution (`auto-upgrades to 1080p if currently Draft`), cover, and caption.

---

### 4.5 Instagram OAuth & Duplicate-Proof Reels Publishing

#### 1. Meta Developer App Setup (One-Time, Free)
1. Ensure your Instagram account is switched to **Creator** or **Business** in the Instagram mobile app.
2. At `developers.facebook.com`, create an app → add the **Instagram** product (**API setup with Instagram login**).
3. Add scopes: `instagram_business_basic` and `instagram_business_content_publish`.
4. Add OAuth Redirect URIs:
   - Local dev (via Cloudflare Quick Tunnel / ngrok, or HTTPS localhost): `https://<dev-tunnel>/api/instagram/callback`
   - Production: `https://<your-app>.vercel.app/api/instagram/callback`

#### 2. Token Lifecycle (`state/instagram.enc.json` in R2)
- `/api/instagram/callback` exchanges the OAuth `code` for a short-lived token, upgrades it via `GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token` to a **60-day long-lived token**, encrypts it with **`AES-256-GCM`** (`TOKEN_ENCRYPTION_KEY`), and saves it to R2.
- Whenever `< 14 days` remain before expiry, `/api/projects` silently refreshes the token via `ig_refresh_token` for another 60 days.

#### 3. Idempotent Reels Publish State Machine (`src/cloud/instagram.ts`)

```mermaid
stateDiagram-v2
    [*] --> ENSURE_FINAL: User confirms Publish
    ENSURE_FINAL --> CONTAINER_CREATED: 1080p MP4 ready -> POST /{igUserId}/media (video_url & cover_url = 1h R2 Presigned GET)
    CONTAINER_CREATED --> PROCESSING: Persist creation_id in project.json -> Poll GET /{creation_id}?fields=status_code
    PROCESSING --> PROCESSING: status_code == IN_PROGRESS (poll every 5s)
    PROCESSING --> CONTAINER_READY: status_code == FINISHED
    PROCESSING --> FAILED: status_code == ERROR or EXPIRED
    CONTAINER_READY --> PUBLISHED: POST /{igUserId}/media_publish -> Fetch & save permalink
    CONTAINER_READY --> UNCERTAIN: Network drop / 5xx during media_publish
    UNCERTAIN --> PUBLISHED: Reconcile GET /{creation_id} sees status_code == PUBLISHED
    UNCERTAIN --> CONTAINER_READY: Reconcile sees status_code == FINISHED (safe single retry)
```

**Anti-Duplicate Guarantee:** Because `ig_creation_id` is saved to `project.json` in R2 *immediately* upon container creation, repeated clicks, page refreshes, or network timeouts never create a second container while one is `IN_PROGRESS` or `UNCERTAIN`.

---

## 5. Environment Variables Contract (`.env` & Vercel Settings)

```dotenv
# Studio Security (32+ byte secrets)
STUDIO_PASSWORD=
SESSION_SECRET=
TOKEN_ENCRYPTION_KEY=

# AI & Voice Providers (Existing)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
GEMINI_RESEARCH_MODEL=
ELEVENLABS_API_KEY=
ELEVENLABS_MODEL_ID=eleven_flash_v2_5
ELEVENLABS_MALE_VOICE_ID=
ELEVENLABS_FEMALE_VOICE_ID=

# Cloudflare R2 (Private Bucket)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=finmotion-media

# Render Mode ('local' on PC, 'vercel' on Vercel Deployment)
RENDER_BACKEND=local

# Instagram API with Instagram Login
INSTAGRAM_APP_ID=
INSTAGRAM_APP_SECRET=
INSTAGRAM_REDIRECT_URI=
```

---

## 6. Phased Implementation Plan & Verification Gates

### Milestone 1 — Cloudflare R2 Layer & Dual-Source Audio Support
- Build `src/cloud/r2.ts` (JSON ETag read/write, `.speech/` R2 cache sync, 1-hour presigned `GET`/`PUT` URLs, single-winner cleanup).
- Update `src/ExplainerVideo.tsx` to accept optional `audioUrl` prop alongside `staticFile('voiceover.mp3')`, and add `postPackage` (`title`, `caption`, `hashtags`) to `src/pipeline/providers.ts`.
- **Verification:** Offline unit tests for ETag conflict handling, R2 key cleanup, and existing `npm test` + `npm run typecheck` green.

### Milestone 2 — Local Next.js Studio UI & Zero-TTS Iteration Controls
- Add Next.js App Router (`app/`) + `STUDIO_PASSWORD` auth middleware (`src/cloud/crypto.ts`).
- Build the 3-pane Studio UI (`New Video`, live stage progress, `9:16` player with Reels safe-zone guide, `Sources` drawer, **Re-roll Visuals**, **Switch Theme**, **Upgrade to 1080p**, and **Regenerate All**).
- **Verification:** Generate a `540p` draft from the browser on `localhost:3000`, re-roll visuals with `0` ElevenLabs calls, upgrade to `1080p`, and stream playback from private R2 via presigned URL.

### Milestone 3 — Instagram OAuth & Direct Reels Publishing
- Build `src/cloud/instagram.ts` + `/api/instagram/*` and `/api/projects/[id]/publish` routes with `AES-256-GCM` token storage and the idempotent container state machine.
- **Verification:** Connect your Creator/Business Instagram account via UI, publish one `1080×1920` Reel + `cover.jpg` + edited caption to Instagram Reels, confirm the live Reel permalink, and test timeout/double-click protection.

### Milestone 4 — Vercel + Vercel Sandbox (`@remotion/vercel`) Cloud Deployment
- Wire `RENDER_BACKEND=vercel` in `src/cloud/renderer.ts` using `createSandbox()`, `renderMediaOnVercel()`, `renderStillOnVercel()`, and direct Sandbox → R2 presigned `PUT` uploads.
- Deploy to Vercel Hobby, configure environment variables + production Instagram OAuth callback URL, and enable Vercel Spend/Hobby cap alerts.
- **Verification:** Open the deployed `.vercel.app` Studio from phone/browser, generate a video end-to-end in Vercel Sandbox → R2, and publish to Instagram Reels with your local PC turned off.
