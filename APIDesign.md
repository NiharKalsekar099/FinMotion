# FinMotion — API Design Document

**Status:** Draft for Review · **Version:** 1.0 · **Date:** December 6, 2026  
**Framework:** Next.js App Router Route Handlers (`app/api/*`) · **Validation:** Shared Zod Schemas (`src/pipeline/lesson.ts`)

---

## 1. API Principles & Conventions

1. **Same-Origin JSON REST API:** All endpoints live under `/api/*` inside the Next.js App Router, sharing TypeScript types and Zod validators directly with the UI and `src/pipeline/`.
2. **Fail-Fast Validation:** Every request body is validated with `z.strictObject()` before touching R2, Gemini, ElevenLabs, Vercel Sandbox, or Instagram—preserving the exact fail-fast invariant of `src/cli.ts`.
3. **Async-First for Long Jobs (Serverless Safe):** Video generation and rendering take `15s–55s`. Mutation endpoints (`POST .../generate`, `/reroll`, `/upgrade`, `/publish`) validate input, atomically claim `pendingRunId` in R2 (`409` if busy), kick off background execution (via Next.js `after()` + detached Vercel Sandbox where applicable), and return **`202 Accepted`** immediately. The UI polls lightweight status endpoints every `2s`.
4. **Zero Permanent Public Media URLs:** Media fields (`videoDraftUrl`, `videoFinalUrl`, `coverUrl`) returned by `GET /api/projects/[id]` are freshly signed **1-hour Cloudflare R2 Presigned `GET` URLs** (`expiresIn: 3600`). Presigning uses local HMAC-SHA256 math and adds `0 ms` of network latency.

---

## 2. Authentication & Security Middleware

All `/api/*` routes (except `POST /api/auth/login` and `GET /api/auth/session`) require a valid `finmotion_session` cookie.

- **Cookie Format:** `<issuedAtMs>.<expiresAtMs>.<hmacSha256Signature>` signed with `SESSION_SECRET`.
- **Cookie Flags:** `HttpOnly; Path=/; Max-Age=2592000 (30 days); SameSite=Lax` (plus `Secure` in production on Vercel).
- **Password Comparison:** Uses `crypto.timingSafeEqual()` against `STUDIO_PASSWORD` to prevent timing attacks, plus basic IP rate-limiting on failed attempts.

### Standard Error Envelope

Every `4xx` / `5xx` response returns a predictable structure so the UI can render clear recovery buttons:

```json
{
  "error": {
    "code": "SEARCH_GROUNDING_QUOTA",
    "message": "Google Search grounding quota reached on current Gemini tier.",
    "retryable": true,
    "recoveryAction": "CONTINUE_WITHOUT_RESEARCH"
  }
}
```

---

## 3. Endpoint Summary Matrix

| Domain | Method | Path | Success | Purpose |
| --- | --- | --- | --- | --- |
| **Auth** | `POST` | `/api/auth/login` | `200` | Verify `STUDIO_PASSWORD` & set 30-day `HttpOnly` cookie |
| **Auth** | `POST` | `/api/auth/logout` | `200` | Clear `finmotion_session` cookie |
| **Auth** | `GET` | `/api/auth/session` | `200` | Check whether current browser is authenticated |
| **Projects** | `GET` | `/api/projects` | `200` | List project summaries (`projects-index.json`) + IG connection state |
| **Projects** | `POST` | `/api/projects` | `202` | Create project & start initial `540p` draft generation |
| **Projects** | `GET` | `/api/projects/[id]` | `200` | Load project, active run artifacts & fresh 1h R2 presigned URLs |
| **Projects** | `DELETE` | `/api/projects/[id]` | `200` | Delete project & purge all `projects/<id>/*` objects from R2 |
| **Iteration** | `POST` | `/api/projects/[id]/generate` | `202` | **Regenerate All** (or retry without Search grounding) |
| **Iteration** | `POST` | `/api/projects/[id]/reroll` | `202` | **Re-roll Visuals** (`0` TTS credits) or **Switch Theme** (`0` AI/TTS credits) |
| **Iteration** | `POST` | `/api/projects/[id]/upgrade` | `202` | **Upgrade Draft → 1080p Final** (`0` AI & `0` TTS credits) |
| **Progress** | `GET` | `/api/projects/[id]/runs/[runId]` | `200` | Poll live stage, render % progress & error details of an active run |
| **Post Pkg** | `PATCH` | `/api/projects/[id]/post-package` | `200` | Update Instagram `caption`, `hashtags`, `title`, or `coverFrame` |
| **Instagram** | `GET` | `/api/instagram/connect` | `302` | Set CSRF `state` cookie & redirect to Instagram OAuth |
| **Instagram** | `GET` | `/api/instagram/callback` | `302` | Exchange code → 60-day token, encrypt (`AES-256-GCM`) to R2, redirect to `/` |
| **Instagram** | `POST` | `/api/instagram/disconnect` | `200` | Delete `state/instagram.enc.json` without affecting saved videos |
| **Publish** | `POST` | `/api/projects/[id]/publish` | `202` | Start or resume idempotent Instagram Reels publish (auto-upgrades to `1080p` if needed) |
| **Publish** | `GET` | `/api/projects/[id]/publish` | `200` | Advance & inspect the Reels container (`PROCESSING` → `PUBLISHED` / `UNCERTAIN`) |

---

## 4. Detailed Endpoint Specifications

### 4.1 Authentication

#### `POST /api/auth/login`
Validates the studio passcode and sets `finmotion_session`.

- **Request Body:**
  ```json
  { "password": "your-studio-passcode" }
  ```
- **Responses:**
  - `200 OK`: `{ "authenticated": true, "expiresAt": "2027-01-05T22:00:00.000Z" }` + `Set-Cookie: finmotion_session=...`
  - `401 Unauthorized`: `{ "error": { "code": "INVALID_PASSWORD", "message": "Incorrect studio passcode.", "retryable": true } }`

#### `POST /api/auth/logout`
- **Response (`200 OK`):** `{ "authenticated": false }` (clears cookie).

#### `GET /api/auth/session`
- **Response (`200 OK`):** `{ "authenticated": true }` or `{ "authenticated": false }`.

---

### 4.2 Projects & Media Delivery

#### `GET /api/projects`
Loads the sidebar project list and Instagram connection badge in **2 parallel R2 reads** (`state/projects-index.json` + `state/instagram.enc.json` metadata—without decrypting the token).

- **Response (`200 OK`):**
  ```json
  {
    "instagram": {
      "connected": true,
      "username": "finmotion.explained",
      "igUserId": "17841405822304914",
      "tokenExpiresAt": "2027-02-04T22:00:00.000Z",
      "needsReconnect": false
    },
    "projects": [
      {
        "id": "proj_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
        "topic": "How Costco makes most of its profit from memberships",
        "kicker": "RETAIL ECONOMICS",
        "duration": 25,
        "theme": "dark",
        "status": "draft_ready",
        "publishStatus": "NONE",
        "activeRunId": "run-6ebe7115-878a-4b33-8b18-ef8471c6268b",
        "updatedAt": "2026-12-06T22:14:58.000Z"
      }
    ]
  }
  ```
  *(Side effect: if `instagram.connected` is true and `< 14 days` remain before `tokenExpiresAt`, triggers a non-blocking background `ig_refresh_token` rotation.)*

---

#### `POST /api/projects`
Creates a new project and immediately launches its first generation run (`quality: 'draft'` by default unless `'final'` is explicitly requested).

- **Request Schema (extends `inputSchema` in [`src/pipeline/lesson.ts`](./src/pipeline/lesson.ts)):**
  ```json
  {
    "topic": "Why Silicon Valley Bank collapsed in 48 hours",
    "duration": 25,
    "voice": "male",
    "theme": "dark",
    "quality": "draft",
    "skit": true,
    "research": true
  }
  ```
- **Responses:**
  - `202 Accepted`:
    ```json
    {
      "projectId": "proj_4f21c8...",
      "runId": "run-9a81b2...",
      "stage": "queued"
    }
    ```
  - `400 Bad Request` (`INVALID_INPUT`): Zod validation error details before any API credits are spent.

---

#### `GET /api/projects/[id]`
Returns full project state, the active verified run’s script/sources/postPackage, any `pendingRunId` currently running, and freshly signed **1-hour R2 presigned `GET` URLs** for the player and Download buttons.

- **Response (`200 OK`):**
  ```json
  {
    "project": {
      "id": "proj_9b1deb4d...",
      "topic": "How Costco makes most of its profit from memberships",
      "settings": { "duration": 25, "voice": "male", "theme": "dark", "skit": true, "research": true },
      "activeRunId": "run-6ebe7115...",
      "pendingRunId": null,
      "publish": {
        "status": "NONE",
        "igPermalink": null,
        "error": null
      }
    },
    "activeRun": {
      "id": "run-6ebe7115...",
      "stage": "verified",
      "kicker": "RETAIL ECONOMICS",
      "narration": "Did you know Costco barely makes any profit selling groceries? ...",
      "sources": [
        { "title": "investor.costco.com", "uri": "https://investor.costco.com/..." }
      ],
      "postPackage": {
        "title": "Costco's $4.8B Membership Secret",
        "caption": "Costco caps store markups at 14%...",
        "hashtags": ["#costco", "#uniteconomics", "#investing"]
      },
      "media": {
        "hasDraft": true,
        "hasFinal": false,
        "videoDraftUrl": "https://<account>.r2.cloudflarestorage.com/finmotion-media/projects/.../video-draft.mp4?X-Amz-Expires=3600&...",
        "videoFinalUrl": null,
        "coverUrl": "https://<account>.r2.cloudflarestorage.com/finmotion-media/projects/.../cover.jpg?X-Amz-Expires=3600&...",
        "urlExpiresAt": "2026-12-06T23:20:00.000Z",
        "durationSec": 25.0,
        "frames": 750,
        "coverFrame": 99
      },
      "metrics": { "geminiCalls": 4, "elevenLabsCalls": 1, "speechCacheHit": false }
    }
  }
  ```

---

#### `DELETE /api/projects/[id]`
Deletes all objects under `projects/<id>/*` in Cloudflare R2 and removes `<id>` from `state/projects-index.json`. Rejects with `409 RUN_ALREADY_ACTIVE` if a run or publish is currently mid-flight.

- **Response (`200 OK`):** `{ "deleted": true, "projectId": "proj_9b1deb4d..." }`

---

### 4.3 Generation & Zero-TTS Iteration Endpoints

All three iteration endpoints enforce an atomic check on `project.pendingRunId` via R2 `If-Match`. If `pendingRunId !== null`, they immediately return **`409 Conflict` (`RUN_ALREADY_ACTIVE`)** so double-clicks can never trigger duplicate AI/TTS charges.

#### `POST /api/projects/[id]/generate` — *Regenerate All*
Generates a complete fresh replacement from current (or updated) settings. Preserves `project.activeRunId` untouched until the new run finishes verification (`R08`). Also handles the **"Continue Without Research"** fallback (`research: false`) if Google Search failed on the prior attempt (`R02`).

- **Request Body (all fields optional; defaults to `project.settings`):**
  ```json
  {
    "topic": "How Costco makes most of its profit from memberships",
    "duration": 25,
    "voice": "female",
    "theme": "dark",
    "skit": true,
    "research": false,
    "quality": "draft"
  }
  ```
- **Response (`202 Accepted`):** `{ "runId": "run-c4102f...", "mode": "generate", "stage": "queued" }`

---

#### `POST /api/projects/[id]/reroll` — *Zero-TTS Visual Iteration*
Reuses the active run’s locked `narration`, `segments`, `voiceover.mp3`, and character `alignment` from R2 (**guaranteed `0` ElevenLabs TTS credits**):

1. **`action: "storyboard"` (`1` Gemini call, `0` TTS calls):** Calls Gemini `storyboard()` for fresh charts/scenes (optionally toggling `skit` or `theme`), recompiles `timeline.json`, and renders a new `draft` MP4 + `cover.jpg`.
2. **`action: "theme"` (`0` Gemini calls, `0` TTS calls):** Flips `timeline.theme` (`'dark'` ↔ `'light'`) on the existing `timeline` and re-renders `draft` MP4 + `cover.jpg`.

- **Request Body:**
  ```json
  {
    "action": "storyboard",
    "theme": "light",
    "skit": true
  }
  ```
- **Response (`202 Accepted`):**
  ```json
  {
    "runId": "run-77d19a...",
    "mode": "reroll_storyboard",
    "estimatedCredits": { "geminiCalls": 1, "elevenLabsCalls": 0 },
    "stage": "storyboard"
  }
  ```

---

#### `POST /api/projects/[id]/upgrade` — *Free `540p` Draft → `1080p` Final Upgrade*
Renders `video-final.mp4` (`1080×1920`, `scale: 1`) from the active run’s already-compiled `timeline` (**`0` Gemini calls, `0` ElevenLabs calls**).

- **Request Body:** `{}`
- **Response (`202 Accepted`):** `{ "runId": "run-6ebe7115...", "mode": "upgrade_final", "stage": "render" }` *(or `200 OK` immediately if `hasFinal` is already `true`)*.

---

#### `GET /api/projects/[id]/runs/[runId]` — *Live Run Progress Polling*
Polled every `2s` by the UI progress stepper while `pendingRunId` is active. When `RENDER_BACKEND=vercel` and `stage === "render"`, this route also queries `@remotion/vercel` `getRenderProgress()` to report exact frame rendering percentage (`0.0` to `1.0`).

- **Response (`200 OK`):**
  ```json
  {
    "runId": "run-9a81b2...",
    "mode": "generate",
    "stage": "render",
    "renderProgress": 0.64,
    "geminiCalls": 4,
    "elevenLabsCalls": 1,
    "speechCacheHit": false,
    "error": null
  }
  ```

---

#### `PATCH /api/projects/[id]/post-package` — *Edit Caption, Hashtags, or Cover Frame*
Saves creator edits to the active run’s Instagram Post Package (and optionally re-extracts `cover.jpg` via `renderStill` / `renderStillOnVercel` if `coverFrame` was scrubbed in the UI).

- **Request Body:**
  ```json
  {
    "title": "Costco's $4.8B Membership Flywheel",
    "caption": "Costco caps retail markups at 14% because groceries aren't the profit engine...",
    "hashtags": ["#costco", "#businessstrategy", "#investing"],
    "coverFrame": 105
  }
  ```
- **Validation Rules:** `caption` `<= 2000` chars, `hashtags` `0..30` valid `#tag` tokens (combined caption + hashtags `<= 2200` chars per Meta Graph API limit), `0 <= coverFrame < timeline.frames`.
- **Response (`200 OK`):** Updated `postPackage` + fresh presigned `coverUrl`.

---

### 4.4 Instagram OAuth & Reels Publishing Endpoints

#### `GET /api/instagram/connect`
Generates a 32-byte random `state` nonce, stores it in a 10-minute `HttpOnly` cookie (`ig_oauth_state`), and `302` redirects the browser to:
```text
https://www.instagram.com/oauth/authorize
  ?client_id=<INSTAGRAM_APP_ID>
  &redirect_uri=<INSTAGRAM_REDIRECT_URI>
  &response_type=code
  &scope=instagram_business_basic,instagram_business_content_publish
  &state=<nonce>
```

#### `GET /api/instagram/callback`
1. Verifies `query.state === cookie.ig_oauth_state` (`400 CSRF_MISMATCH` otherwise).
2. `POST https://api.instagram.com/oauth/access_token` → exchanges `code` for short-lived token + `user_id`.
3. `GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=...&access_token=...` → upgrades to **60-day long-lived token**.
4. `GET https://graph.instagram.com/v21.0/me?fields=user_id,username,account_type` → verifies `account_type` is `CREATOR` or `BUSINESS`.
5. Encrypts token with `AES-256-GCM` (`TOKEN_ENCRYPTION_KEY`), writes `state/instagram.enc.json` to R2, and `302` redirects to `/?ig=connected`.

#### `POST /api/instagram/disconnect`
Deletes `state/instagram.enc.json` from R2. Existing projects, videos, and already-published Instagram Reels remain untouched.
- **Response (`200 OK`):** `{ "connected": false }`

---

#### `POST /api/projects/[id]/publish` — *Start or Resume Idempotent Reels Publish*
Requires explicit user confirmation in the UI. Executes safely even if clicked multiple times or retried after a network timeout:

- **Request Body:**
  ```json
  {
    "runId": "run-6ebe7115...",
    "shareToFeed": true
  }
  ```
- **Server Execution Logic:**
  1. **Verify Guardrails:** Asserts `runId === project.activeRunId` and loads + decrypts `state/instagram.enc.json` (`401 IG_NOT_CONNECTED` or `IG_TOKEN_EXPIRED` if invalid).
  2. **Idempotency Check:**
     - If `project.publish.status === 'PUBLISHED'` and `targetRunId === runId`, returns `200` with existing `igPermalink` (never double-posts!).
     - If `project.publish.status` is `'CONTAINER_CREATED'`, `'PROCESSING'`, `'CONTAINER_READY'`, or `'UNCERTAIN'` for this `runId`, resumes polling/reconciling the **existing** `igCreationId` instead of creating a duplicate container!
  3. **Auto-Upgrade Gate:** If `activeRun.media.finalVideoKey` is `null` (currently only `540p draft`), sets `publish.status = 'UPGRADING_FINAL'`, renders `1080×1920 video-final.mp4` (`0` AI/TTS credits), and then immediately creates the Instagram container.
  4. **Create Meta Container:** Mints 1-hour R2 presigned `GET` URLs for `video-final.mp4` and `cover.jpg`, calls:
     ```http
     POST https://graph.instagram.com/v21.0/{igUserId}/media
     Content-Type: application/json

     {
       "media_type": "REELS",
       "video_url": "<1h-r2-presigned-video-final-url>",
       "cover_url": "<1h-r2-presigned-cover-url>",
       "caption": "<caption + \n\n + hashtags>",
       "share_to_feed": true
     }
     ```
  5. Immediately saves `igCreationId` + `status: 'PROCESSING'` to `project.json` in R2 and returns **`202 Accepted`**.

---

#### `GET /api/projects/[id]/publish` — *Advance & Reconcile Reels Publish State Machine*
Polled every `4s` by the UI while publishing is in progress:

1. If `status === 'UPGRADING_FINAL'`: returns current `1080p` render progress.
2. If `status === 'PROCESSING'` or `'CONTAINER_CREATED'`: calls `GET https://graph.instagram.com/v21.0/{igCreationId}?fields=status_code,status`:
   - `IN_PROGRESS` → stays `'PROCESSING'`.
   - `ERROR` / `EXPIRED` → sets `'FAILED'` with Meta’s diagnostic message (clears `igCreationId` so user Retry starts a fresh container).
   - `FINISHED` → transitions to `'CONTAINER_READY'` and immediately calls `POST /{igUserId}/media_publish` (`creation_id={igCreationId}`):
     - On `200 OK` (`{ id: igMediaId }`): queries `GET /{igMediaId}?fields=permalink`, saves `status = 'PUBLISHED'` + `igPermalink` to `project.json`, and returns `200`.
     - On network timeout / `5xx`: saves `status = 'UNCERTAIN'` (retaining `igCreationId`!).
3. If `status === 'UNCERTAIN'`: queries `GET /{igCreationId}?fields=status_code`:
   - `PUBLISHED` → reconciles `status = 'PUBLISHED'` without re-calling `media_publish`!
   - `FINISHED` → safely retries `POST /{igUserId}/media_publish` once with the single-use `igCreationId`.

- **Response (`200 OK`):**
  ```json
  {
    "status": "PUBLISHED",
    "igUsername": "finmotion.explained",
    "igCreationId": "1798234918234",
    "igMediaId": "1801928374912",
    "igPermalink": "https://www.instagram.com/reel/DDp8x92R1aK/",
    "error": null
  }
  ```

---

## 5. End-to-End API Sequence Diagram

```mermaid
sequenceDiagram
    participant UI as Studio Browser UI
    participant API as Next.js Route Handlers
    participant R2 as Cloudflare R2
    participant Sbx as Renderer (Local / Vercel Sandbox)
    participant IG as Instagram Graph API

    UI->>API: POST /api/projects { topic, duration: 25 }
    API->>R2: PutObject project.json + artifacts.json (pendingRunId = run-1)
    API-->>UI: 202 Accepted { projectId, runId: run-1 }

    par Background Pipeline + Poll
        API->>Sbx: Gemini -> ElevenLabs -> Render 540p draft.mp4 + cover.jpg
        Sbx->>R2: PUT video-draft.mp4 & cover.jpg
        API->>R2: Promote activeRunId = run-1, clear pendingRunId
    and UI Polling every 2s
        UI->>API: GET /api/projects/[id]/runs/run-1
        API-->>UI: { stage: "verified", renderProgress: 1 }
    end

    UI->>API: GET /api/projects/[id]
    API-->>UI: 200 { activeRun, 1h presigned videoDraftUrl & coverUrl }

    opt Zero-TTS Visual Tweak
        UI->>API: POST /api/projects/[id]/reroll { action: "storyboard" }
        Note over API,R2: Reuses cached voiceover.mp3 (0 ElevenLabs calls!) -> run-2 replaces run-1
    end

    UI->>API: POST /api/projects/[id]/publish { runId: run-2 }
    Note over API,Sbx: Auto-renders 1080x1920 video-final.mp4 (0 AI/TTS calls) -> R2
    API->>IG: POST /{igUserId}/media (1h presigned R2 video_url & cover_url)
    IG-->>API: { id: igCreationId }
    API->>R2: Save publish.status = "PROCESSING", igCreationId
    API-->>UI: 202 Accepted { status: "PROCESSING" }

    loop Every 4s until PUBLISHED
        UI->>API: GET /api/projects/[id]/publish
        API->>IG: GET /{igCreationId}?fields=status_code
        IG-->>API: { status_code: "FINISHED" }
        API->>IG: POST /{igUserId}/media_publish { creation_id }
        IG-->>API: { id: igMediaId }
        API->>IG: GET /{igMediaId}?fields=permalink
        API->>R2: Save status = "PUBLISHED", igPermalink
        API-->>UI: 200 { status: "PUBLISHED", igPermalink }
    end
```

---

## 6. Standardized Error Code Catalog

| Error Code | HTTP | Retryable | UI Handling |
| --- | --- | --- | --- |
| `UNAUTHORIZED` | `401` | No | Redirect to `/login` (`STUDIO_PASSWORD` prompt). |
| `INVALID_INPUT` | `400` | No | Highlight invalid form field message from Zod. |
| `RUN_ALREADY_ACTIVE` | `409` | No | Disable Generate button & attach to active `pendingRunId` progress bar. |
| `SEARCH_GROUNDING_QUOTA` | `429` | Yes | Show **"Retry"** and **"Continue Without Google Search"** buttons (`R02`). |
| `GEMINI_VALIDATION_EXHAUSTED` | `422` | Yes | Script/storyboard failed 3 validation retries; offer 1-click retry (`0` TTS spent). |
| `ELEVENLABS_QUOTA_EXCEEDED` | `402` / `429` | No | Halt cleanly before render; display remaining ElevenLabs character quota notice. |
| `SANDBOX_LIMIT_REACHED` | `429` | No | Vercel Hobby Sandbox monthly quota reached; offer local CLI render fallback. |
| `IG_NOT_CONNECTED` | `400` | No | Open **Connect Instagram** OAuth prompt. |
| `IG_TOKEN_EXPIRED` | `401` | No | Preserve video & caption; show **Reconnect Instagram** button (`R13`). |
| `IG_PUBLISH_UNCERTAIN` | `504` | Auto | UI continues polling `GET .../publish` to reconcile before allowing new container (`R13`). |
