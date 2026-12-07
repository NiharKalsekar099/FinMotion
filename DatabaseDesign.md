# FinMotion — Database & Storage Design Document

**Status:** Draft for Review · **Version:** 1.0 · **Date:** December 6, 2026  
**Storage Engine:** Cloudflare R2 (Private S3-Compatible Object & Document Store with ETag Optimistic Locking)

---

## 1. Storage Architecture Overview

FinMotion is a **single-creator personal studio**. Rather than provisioning, securing, and maintaining a separate cloud SQL database alongside object storage, FinMotion uses **one private Cloudflare R2 bucket (`finmotion-media`)** as both:

1. **Document Store (JSON State):** Stores the project index, per-project metadata, run checkpoints (`research`, `narration`, `storyboard`, `timeline`, `postPackage`), and encrypted Instagram OAuth credentials using S3 **Optimistic Concurrency Control (`ETag` / `If-Match`)**.
2. **Binary Media & Cache Store:** Stores content-addressed ElevenLabs TTS responses (`cache/speech/`), rendered preview/master videos (`video-draft.mp4`, `video-final.mp4`), and Reel cover images (`cover.jpg`), served to the browser and Instagram’s servers via short-lived **Presigned HTTPS URLs** with **\$0 egress fees**.

### Why R2 Document Storage Fits FinMotion
- **1:1 Parity with Existing CLI:** Mirrors the exact `runs/run-<uuid>/*.json` checkpoint model already proven in `src/pipeline/run.ts`.
- **Zero Extra Cloud Accounts or Cold Starts:** No database connection pools, ORM migrations, or paused free-tier SQL instances after inactivity.
- **Strong Conditional Write Safety:** Cloudflare R2 natively supports `If-Match: "<etag>"` and `If-None-Match: "*"` on `PutObject`, providing atomic compare-and-swap semantics and distributed mutex locks.

---

## 2. Bucket Key Hierarchy (`finmotion-media`)

The entire bucket has **Public Access Disabled**. Every key follows a deterministic path:

```text
finmotion-media/
├── state/
│   ├── projects-index.json                 # Global sidebar index (1 read loads the dashboard)
│   └── instagram.enc.json                  # Singleton AES-256-GCM encrypted IG Creator/Business token
│
├── cache/
│   └── speech/
│       ├── <sha256>.json                   # Cached ElevenLabs audio_base64 + character alignments
│       └── <sha256>.lock.json              # Ephemeral mutex preventing duplicate TTS billing (If-None-Match: "*")
│
└── projects/
    └── <projectId>/                        # e.g. proj_01939d8a...
        ├── project.json                    # Canonical project state, activeRunId, pendingRunId, IG publish state
        └── runs/
            └── <runId>/                    # e.g. run-8f3a1c2e-...
                ├── artifacts.json          # Full JSON checkpoints (research, script, storyboard, timeline, postPackage)
                ├── voiceover.mp3           # 44.1 kHz 128 kbps MP3 (read by Remotion / Vercel Sandbox)
                ├── video-draft.mp4         # 540×960 @ 30fps H.264/AAC fast preview
                ├── video-final.mp4         # 1080×1920 @ 30fps H.264/AAC Reels master (created on upgrade/publish)
                └── cover.jpg               # 1080×1920 JPEG Reel cover frame
```

### Entity-Relationship Diagram

```mermaid
erDiagram
    PROJECTS_INDEX ||--o{ PROJECT : "summarizes (1:N)"
    PROJECT ||--o| RUN_ARTIFACTS : "activeRunId points to verified winner"
    PROJECT ||--o| RUN_ARTIFACTS : "pendingRunId tracks in-flight job"
    RUN_ARTIFACTS ||--|| SPEECH_CACHE : "references via narrationHash + voice + model"
    PROJECT }o--o| INSTAGRAM_ACCOUNT : "publishes Reel via"

    PROJECTS_INDEX {
        int schemaVersion
        string updatedAt
        ProjectSummary[] items
    }

    PROJECT {
        string id PK "proj_<uuid>"
        string topic
        LessonSettings settings
        string activeRunId FK "Latest verified run (nullable on first run)"
        string pendingRunId FK "In-flight run lock (nullable)"
        PublishRecord publish "IG Reels state machine"
        string createdAt
        string updatedAt
    }

    RUN_ARTIFACTS {
        string id PK "run-<uuid>"
        string projectId FK
        string mode "generate | reroll_storyboard | reroll_theme | upgrade_final"
        string stage "queued..verified | failed"
        boolean hasDraftVideo
        boolean hasFinalVideo
        boolean hasCover
        ResearchRecord research
        string narration
        string narrationHash "SHA-256"
        Segment[] segments
        Storyboard storyboard
        Timeline timeline
        PostPackage postPackage
        RunMetrics metrics
    }

    INSTAGRAM_ACCOUNT {
        string igUserId PK
        string username
        EncryptedPayload token "AES-256-GCM"
        string tokenExpiresAt
        string refreshedAt
    }

    SPEECH_CACHE {
        string cacheKey PK "SHA-256([text, voiceId, modelId, format])"
        string audio_base64
        Alignment alignment
        Alignment normalized_alignment
        string createdAt
    }
```

---

## 3. Document Schemas & Zod Contracts

All JSON documents carry `schemaVersion: 1` so future schema additions can be migrated cleanly on read.

### 3.1 `state/projects-index.json` (`ProjectsIndexDocument`)

Loaded by `GET /api/projects` so rendering the left sidebar requires **1 R2 `GetObject` call** regardless of how many projects exist.

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-06T22:15:00.000Z",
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

- **`status` enum:** `'generating' | 'draft_ready' | 'final_ready' | 'published' | 'failed'`
- **`projects` ordering:** Sorted descending by `updatedAt` (capped at 500 entries; ~90 KB JSON).

---

### 3.2 `projects/<projectId>/project.json` (`ProjectDocument`)

The authoritative record for a single project, its current winning run (`activeRunId`), any in-flight regeneration (`pendingRunId`), and its Instagram Reels publishing state.

```json
{
  "schemaVersion": 1,
  "id": "proj_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "topic": "How Costco makes most of its profit from memberships",
  "settings": {
    "duration": 25,
    "voice": "male",
    "theme": "dark",
    "skit": true,
    "research": true
  },
  "activeRunId": "run-6ebe7115-878a-4b33-8b18-ef8471c6268b",
  "pendingRunId": null,
  "lastError": null,
  "publish": {
    "status": "NONE",
    "targetRunId": null,
    "igUserId": null,
    "igUsername": null,
    "igCreationId": null,
    "igMediaId": null,
    "igPermalink": null,
    "startedAt": null,
    "publishedAt": null,
    "error": null
  },
  "createdAt": "2026-12-06T22:10:00.000Z",
  "updatedAt": "2026-12-06T22:14:58.000Z"
}
```

#### Key Field Invariants
- **`activeRunId` vs. `pendingRunId` (Safe Replacement Guarantee):**
  - On first creation, `activeRunId = null` and `pendingRunId = "run-..."`.
  - During a **Regenerate All**, **Re-roll Visuals**, or **Upgrade to 1080p**, `activeRunId` continues pointing to the previous verified run (so the existing video stays playable in the UI), while `pendingRunId` holds the new run ID and blocks concurrent duplicate runs on the same project.
  - Only when `pendingRunId` reaches `stage: "verified"` and its MP4 is confirmed in R2 does a single atomic `PutObject` (`If-Match`) set `activeRunId = pendingRunId`, `pendingRunId = null`.
- **`publish.status` enum:**
  - `'NONE'` — Not yet published (or regenerated since last publish).
  - `'UPGRADING_FINAL'` — Auto-rendering `1080×1920` `video-final.mp4` before creating the Meta container.
  - `'CONTAINER_CREATED'` — `POST /{igUserId}/media` succeeded; `igCreationId` persisted.
  - `'PROCESSING'` — Meta is ingesting `video-final.mp4` (`status_code === "IN_PROGRESS"`).
  - `'CONTAINER_READY'` — Meta returned `status_code === "FINISHED"`, ready for `media_publish`.
  - `'UNCERTAIN'` — Network timeout / HTTP `5xx` during `media_publish`; requires reconciliation check before retry.
  - `'PUBLISHED'` — Live on Instagram Reels (`igMediaId` & `igPermalink` populated).
  - `'FAILED'` — Container error/expired; safe to create a fresh container on user retry.

---

### 3.3 `projects/<projectId>/runs/<runId>/artifacts.json` (`RunArtifactsDocument`)

Consolidates all JSON checkpoints of a single generation/re-roll run into one cohesive document (reducing R2 Class A/B operations by 7× compared to writing 8 separate small JSON files per run). All inner types reuse the exact Zod schemas from [`src/pipeline/lesson.ts`](./src/pipeline/lesson.ts):

```json
{
  "schemaVersion": 1,
  "id": "run-6ebe7115-878a-4b33-8b18-ef8471c6268b",
  "projectId": "proj_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "mode": "generate",
  "stage": "verified",
  "sandbox": {
    "sandboxId": null,
    "renderId": null,
    "progress": 1
  },
  "media": {
    "voiceoverKey": "projects/proj_.../runs/run-.../voiceover.mp3",
    "draftVideoKey": "projects/proj_.../runs/run-.../video-draft.mp4",
    "finalVideoKey": null,
    "coverKey": "projects/proj_.../runs/run-.../cover.jpg",
    "audioDurationSec": 24.48,
    "coverFrame": 99
  },
  "input": {
    "topic": "How Costco makes most of its profit from memberships",
    "duration": 25,
    "voice": "male",
    "theme": "dark",
    "quality": "draft",
    "skit": true,
    "research": true
  },
  "research": {
    "brief": "...",
    "queries": ["Costco membership fee revenue operating income"],
    "sources": [
      { "title": "investor.costco.com", "uri": "https://investor.costco.com/..." }
    ]
  },
  "narration": "Did you know Costco barely makes any profit selling groceries? ...",
  "narrationHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "speechCacheKey": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "segments": [
    { "id": "s1", "start": 0, "end": 62, "text": "...", "words": [] }
  ],
  "storyboard": {
    "kicker": "RETAIL ECONOMICS",
    "scenes": []
  },
  "timeline": {
    "kicker": "RETAIL ECONOMICS",
    "theme": "dark",
    "frames": 750,
    "words": [],
    "scenes": []
  },
  "postPackage": {
    "title": "Costco's $4.8B Membership Secret",
    "caption": "Costco caps store markups at 14%—because groceries aren't how they make money. Annual membership fees bring in $4.8B of nearly pure profit, funding rock-bottom prices that keep renewals above 92%.\n\nSave this breakdown for later.",
    "hashtags": ["#costco", "#uniteconomics", "#businessmodel", "#investing", "#finance"]
  },
  "metrics": {
    "geminiModel": "gemini-2.5-flash",
    "voiceModel": "eleven_flash_v2_5",
    "geminiCalls": 4,
    "elevenLabsCalls": 1,
    "speechCacheHit": false,
    "elapsedMs": 28410
  },
  "error": null,
  "createdAt": "2026-12-06T22:14:29.000Z",
  "updatedAt": "2026-12-06T22:14:58.000Z"
}
```

- **`stage` progression:** `'queued' → 'research' → 'script' → 'storyboard' → 'post_package' → 'speech' → 'timing' → 'render' → 'verified'` (or `'failed'` with `error: { code, message, failedStage }`).

---

### 3.4 `state/instagram.enc.json` (`EncryptedInstagramAccountDocument`)

Stores the connected Instagram Creator/Business account credentials. The OAuth access token is **never** stored in plaintext—it is encrypted with `AES-256-GCM` using the server-only 32-byte `TOKEN_ENCRYPTION_KEY`.

```json
{
  "schemaVersion": 1,
  "igUserId": "17841405822304914",
  "username": "finmotion.explained",
  "accountType": "CREATOR",
  "encryptedToken": {
    "alg": "AES-256-GCM",
    "iv": "b8c4f1d92e0a4c71...",
    "authTag": "91e0a34b8c7d21f0...",
    "ciphertext": "7f9a2c8d1e4b603a..."
  },
  "tokenExpiresAt": "2027-02-04T22:00:00.000Z",
  "connectedAt": "2026-12-06T22:00:00.000Z",
  "refreshedAt": "2026-12-06T22:00:00.000Z"
}
```

---

### 3.5 `cache/speech/<sha256>.json` (`SpeechCacheDocument`)

Cloud-shared equivalent of `runs/.speech/<sha256>/timed.json`.
- **Deterministic Key Formula (matches [`src/pipeline/run.ts`](./src/pipeline/run.ts)):**
  ```ts
  const speechCacheKey = sha256(JSON.stringify([narrationText, voiceId, modelId, 'mp3_44100_128']));
  ```
- **Why this matters:** Re-rolling visuals (`reroll_storyboard`), flipping themes (`reroll_theme`), upgrading to `1080p` (`upgrade_final`), or resuming a failed render hits `cache/speech/<sha256>.json` in R2 with **0 ElevenLabs API calls**.

---

## 4. Concurrency Control, Locking & Garbage Collection

### 4.1 Optimistic Concurrency Control (`readModifyWriteJson`)

Because Cloudflare R2 returns an `ETag` on every `GetObject` and enforces `If-Match` / `If-None-Match` on `PutObject`, concurrent requests (e.g., editing a caption while a background token refresh or status update runs) are serialized safely without a database server:

```ts
async function updateJsonAtomic<T>(key: string, mutator: (current: T | null) => T): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const existing = await getJsonWithEtag<T>(key); // null if 404 NoSuchKey
    const next = mutator(existing?.data ?? null);
    try {
      await s3.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: key,
        Body: JSON.stringify(next, null, 2),
        ContentType: 'application/json',
        ...(existing ? { IfMatch: existing.etag } : { IfNoneMatch: '*' }),
      }));
      return next;
    } catch (err) {
      if ((err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 412) {
        await sleep(40 * (attempt + 1)); // Retry on ETag precondition conflict
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Concurrent modification conflict on ${key}`);
}
```

### 4.2 Distributed Double-Charge TTS Lock (`cache/speech/<sha256>.lock.json`)

Before calling ElevenLabs on a cache miss:
1. Write `{ runId, createdAt }` to `cache/speech/<sha256>.lock.json` with `IfNoneMatch: '*'`.
2. If `412 PreconditionFailed` is returned and `createdAt` is `< 180s` old, another request is already synthesizing the exact same speech—poll `cache/speech/<sha256>.json` instead of calling ElevenLabs twice.
3. Delete `.lock.json` once `<sha256>.json` is written (or on HTTP `4xx` client error).

### 4.3 Two-Phase Run Promotion & Superseded Media Cleanup (`R08` / `R09`)

```mermaid
sequenceDiagram
    participant Worker as Pipeline / Render Adapter
    participant R2 as Cloudflare R2

    Note over Worker,R2: Project currently has activeRunId = "run-OLD", pendingRunId = "run-NEW"
    Worker->>R2: 1. PUT projects/<p>/runs/run-NEW/video-draft.mp4
    Worker->>R2: 2. PUT projects/<p>/runs/run-NEW/cover.jpg
    Worker->>R2: 3. PUT projects/<p>/runs/run-NEW/artifacts.json (stage = "verified")
    Worker->>R2: 4. Conditional PUT project.json (If-Match): activeRunId = "run-NEW", pendingRunId = null
    Worker->>R2: 5. Conditional PUT state/projects-index.json (If-Match): update summary
    Worker->>R2: 6. DeleteObjects: projects/<p>/runs/run-OLD/* (free superseded storage)
```

> [!NOTE]
> **In-Place Upgrade Exception:** When upgrading the *same* `activeRunId` from `draft` (`540p`) to `final` (`1080p`), Step 6 is skipped—`video-final.mp4` is simply added alongside `video-draft.mp4` inside the active run folder, and `artifacts.media.finalVideoKey` is set.

---

## 5. Bucket Configuration (CORS & Lifecycle Rules)

### 5.1 Required R2 CORS Policy
To allow (a) HTML5 `<video>` byte-range seeking in the Studio UI via presigned `GET` URLs and (b) direct `PUT` uploads from Vercel Sandbox VMs via presigned `PUT` URLs:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://*.vercel.app"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "Range"],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 3600
  }
]
```
*(Note: Server-to-server reads by Instagram’s ingestion crawlers do not use browser CORS and work automatically on any valid presigned `GET` URL.)*

### 5.2 R2 Lifecycle Cleanup Rules
1. **Abort Incomplete Multipart Uploads:** After `1 day`.
2. **Expire Stale Speech Locks:** Prefix `cache/speech/` matching `*.lock.json` (or application-level TTL check `> 3 minutes`).

---

## 6. Access Patterns & Free-Tier Capacity Math

### 6.1 R2 Operations Per Workflow

| User Action | Class A Ops (`PUT`/`DELETE`, 1M/mo free) | Class B Ops (`GET`/`HEAD`, 10M/mo free) |
| --- | --- | --- |
| Open Studio Dashboard (`GET /api/projects`) | `0` | `2` (`projects-index.json` + `instagram.enc.json`) |
| Open a Project (`GET /api/projects/[id]`) | `0` *(presigning is local CPU math!)* | `2` (`project.json` + `artifacts.json`) |
| Full Video Generation (`generate`) | `~12` (stage checkpoints + MP3 + MP4 + cover + index) | `~4` |
| Re-roll Visuals (`reroll_storyboard`) | `~8` + `1` batch `DeleteObjects` | `~4` (hits `cache/speech/`) |
| Publish to Instagram Reels | `~5` (`project.json` state transitions) | `~4` (Meta pulls MP4 + cover) |

### 6.2 Storage Footprint Per Project
- `artifacts.json` + `project.json`: `~35 KB`
- `voiceover.mp3` (`25s` @ 128 kbps): `~400 KB`
- `cover.jpg` (`1080×1920`): `~180 KB`
- `video-draft.mp4` (`540×960`): `~2.2 MB`
- `video-final.mp4` (`1080×1920`): `~6.5 MB`
- **Total per completed HD project:** **`~9.3 MB`** → Cloudflare R2’s **10 GB free tier holds ~1,000+ completed HD projects** before costing a cent.
