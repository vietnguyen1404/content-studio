# 02 — High-Level Design (HLD)

## 1. Architecture Summary

**Architecture style:** Modular Monolith + Local Background Worker.

**Deployment:** Local-first Node.js application. Một codebase, các module phân tách theo domain. Background worker chạy cùng máy với database và media storage. Không cần Redis, cloud storage hoặc serverless platform trong MVP.

### Recommended stack

| Layer | Choice | Reason | Alternative / migration path |
|---|---|---|---|
| Web app | Next.js App Router + React + TypeScript | UI và server route trong một repo | Vite SPA + separate API nếu cần |
| UI kit | Tailwind CSS + shadcn/ui | Tạo UI nhanh, component source kiểm soát được | CSS modules |
| Form/schema validation | Zod + React Hook Form | Share validation giữa UI/API | Valibot |
| ORM | Drizzle ORM | Type-safe, SQLite/Postgres support | Prisma |
| MVP database | SQLite | Zero service cost, file-based local DB | PostgreSQL khi SaaS/multi-host |
| Job queue | SQLite-backed jobs table | Tránh Redis trong local MVP | BullMQ/Redis khi cần scale |
| Media storage | Local filesystem | Không phát sinh cloud storage cost | S3-compatible/object storage |
| Renderer | FFmpeg CLI + ffprobe | Deterministic rendering, local processing | Remotion/managed render nếu cần |
| Preview | HTML video + React overlay renderer | Đơn giản, interactive | Remotion Player nếu có lý do rõ |
| Worker | Node.js process | Không block request/render UI | Separate worker container |
| Logging | Pino or structured console logger | Structured logs | OpenTelemetry later |
| Testing | Vitest + Testing Library + Playwright | Unit/integration/E2E | — |

Pin dependency versions in lockfile. Do not rely on unpinned `latest` in CI or scripts.

## 2. System Context

```mermaid
flowchart LR
    USER[Creator] --> APP[AI Content Studio]
    APP --> LOCALDB[(Local SQLite DB)]
    APP --> MEDIA[(Local Media Library)]
    APP --> FFMPEG[FFmpeg Renderer]
    APP -. optional BYOK .-> LLM[LLM Provider]
    APP -. optional BYOK .-> IMAGE[Image Provider]
    APP -. optional BYOK .-> VIDEO[Video Provider]
    APP -. optional BYOK .-> TTS[TTS Provider]
    USER -. manual create/import .-> EXT[Flow / Kling / Runway / Other Tools]
    EXT -. export file .-> APP
    APP -. future only .-> SOCIAL[Social Platform APIs]
```

External providers are optional dependencies. The product must remain usable when all provider integrations are disabled.

## 3. Component Architecture

```mermaid
flowchart TB
    subgraph Client[Browser UI]
        SHELL[App Shell / Navigation]
        PROJECTUI[Project & Channel UI]
        CONTENTUI[Ideas / Script / Storyboard UI]
        LIBRARYUI[Character / Product / Asset Library]
        EDITOR[Timeline Editor Lite]
        PUBLISH[Publishing Package UI]
    end

    subgraph Server[Next.js Server / Domain Layer]
        API[Route Handlers]
        PROJECTS[Project Domain]
        CONTENT[Content Domain]
        ASSETS[Asset Domain]
        TIMELINE[Timeline Domain]
        PUBLISHDOMAIN[Publishing Domain]
        PROVIDERS[Provider Registry]
        COST[Cost & Budget Service]
        JOBS[Job Service]
    end

    subgraph LocalRuntime[Local Runtime]
        DB[(SQLite)]
        FS[(Filesystem Storage)]
        WORKER[Background Worker]
        RENDER[Render Service / FFmpeg]
    end

    SHELL --> API
    PROJECTUI --> API
    CONTENTUI --> API
    LIBRARYUI --> API
    EDITOR --> API
    PUBLISH --> API
    API --> PROJECTS
    API --> CONTENT
    API --> ASSETS
    API --> TIMELINE
    API --> PUBLISHDOMAIN
    API --> PROVIDERS
    PROVIDERS --> COST
    CONTENT --> JOBS
    ASSETS --> JOBS
    TIMELINE --> JOBS
    JOBS --> DB
    WORKER --> DB
    WORKER --> PROVIDERS
    WORKER --> RENDER
    RENDER --> FS
    PROJECTS --> DB
    CONTENT --> DB
    ASSETS --> DB
    ASSETS --> FS
    TIMELINE --> DB
    PUBLISHDOMAIN --> DB
```

## 4. Module Boundaries

| Module | Owns | Must not own |
|---|---|---|
| Workspace/Project | Project, channel, brand settings, project lifecycle | Video rendering details |
| Character | Character Bible, identity prompt, reference roles | Provider credentials |
| Product | Product metadata, validated claims, affiliate URL | Generated video timeline |
| Asset Library | File metadata, source/provenance, storage path, derived previews | Content strategy |
| Content Planning | Ideas, scripts, hooks, CTA, content pillars | FFmpeg filters |
| Storyboard | Scenes, shot instructions, prompt composition | Provider-specific API payload |
| Provider Gateway | LLM/image/video/TTS provider adapters | Product/business rules |
| Workflow Orchestrator | Jobs, dependencies, retries, workflow state | UI rendering |
| Cost & Budget | Price estimate, user budget approval, ledger | Provider execution |
| Timeline Editor | Tracks, clips, effects, edit operations, versions | Provider billing |
| Render Engine | Convert validated timeline to media output | LLM decisions |
| Publishing | Caption/hashtags/platform metadata/export package | Direct social publishing in MVP |

## 5. Application Structure

Suggested folder layout:

```text
ai-content-studio/
├─ app/
│  ├─ (studio)/
│  │  ├─ dashboard/
│  │  ├─ projects/[projectId]/
│  │  ├─ library/
│  │  ├─ settings/
│  │  └─ layout.tsx
│  └─ api/v1/...
├─ components/
│  ├─ ui/
│  ├─ layout/
│  └─ media/
├─ features/
│  ├─ projects/
│  ├─ channels/
│  ├─ characters/
│  ├─ products/
│  ├─ assets/
│  ├─ ideas/
│  ├─ scripts/
│  ├─ storyboard/
│  ├─ generation/
│  ├─ editor/
│  ├─ rendering/
│  └─ publishing/
├─ server/
│  ├─ db/
│  ├─ domain/
│  ├─ repositories/
│  ├─ providers/
│  ├─ workflows/
│  ├─ cost/
│  ├─ storage/
│  └─ security/
├─ worker/
│  ├─ index.ts
│  └─ handlers/
├─ shared/
│  ├─ schemas/
│  ├─ types/
│  └─ constants/
├─ migrations/
├─ scripts/
├─ tests/
├─ data/                 # gitignored local app data
├─ docs/
├─ .env.example
└─ package.json
```

Keep domain logic out of React components and Route Handlers. Route Handlers should validate input, call domain services, and map errors to HTTP responses.

## 6. Runtime and Deployment

### MVP runtime

- Local Node.js server for UI/API.
- Separate worker process on the same host.
- SQLite database under an app data directory.
- Project assets and renders under local media root.
- FFmpeg and ffprobe installed on the host and discoverable on PATH.
- No mandatory Docker, Redis, cloud database, or cloud storage.

Example local data root:

```text
{APP_DATA_DIR}/
├─ database/studio.sqlite
├─ media/projects/{projectId}/assets/{assetId}/original.ext
├─ media/projects/{projectId}/assets/{assetId}/preview.jpg
├─ media/projects/{projectId}/renders/{videoId}/{renderId}.mp4
├─ exports/{videoId}/{packageId}/
├─ temp/jobs/{jobId}/
└─ logs/
```

### Why SQLite + DB-backed queue

A single-user local studio does not need distributed infrastructure. A jobs table with atomic claim/lease is sufficient initially. Use SQLite WAL mode, a busy timeout and low worker concurrency. All processes using the WAL database must operate on the same host; do not put the SQLite WAL database on a network filesystem. Migrate to PostgreSQL + Redis only when there is a real multi-user/multi-host requirement.

### Deployment future path

| Concern | MVP | Later SaaS |
|---|---|---|
| Auth | Single local profile / optional local PIN | Auth provider + RBAC |
| DB | SQLite | PostgreSQL |
| Queue | DB jobs | Redis/BullMQ or managed queue |
| Storage | Local filesystem | S3-compatible object storage |
| Rendering | Local worker | Dedicated worker machines |
| Secrets | Local encrypted config | Managed secrets/KMS |
| Scaling | One machine | Horizontally scaled API/workers |

## 7. Job Processing Design

Job records are persisted before execution. The worker claims one job with a lease, transitions it to `processing`, writes progress, and commits output metadata.

Job rules:

- Use `idempotency_key` for generation/render tasks.
- Retry only transient failures; do not auto-retry quota/billing/policy errors.
- Max attempts default: 2 for local render, 1 for paid generation unless user explicitly retries.
- Persist provider task ID and request metadata without secrets.
- Cancellation must stop local FFmpeg child process where possible.
- Never delete original assets when a job is canceled.
- One failed scene must not invalidate completed scenes.
- A job lease timeout makes abandoned `processing` jobs recoverable.

## 8. Provider Gateway

Define interfaces in domain terms:

- `TextGenerationProvider`
- `ImageGenerationProvider`
- `VideoGenerationProvider`
- `TextToSpeechProvider`

All provider adapters must return normalized outputs and map provider-specific errors to a shared error model. Provider-specific payloads must remain inside adapter files.

Provider registry stores:

- provider ID and display name;
- capability flags;
- supported input types and output formats;
- max duration/resolution/aspect ratio where known;
- pricing model and price source timestamp;
- enabled/disabled state;
- credential reference, never raw key in client state.

Price/capability information can change. Treat provider pricing as configuration with `lastVerifiedAt`, not compile-time truth.

## 9. Security and Privacy

- Localhost-only binding by default; do not expose to LAN without explicit setting.
- Validate file extension, MIME, magic bytes, size and media metadata.
- Sanitize filenames; generate server-side asset IDs.
- Prevent path traversal; resolve all storage paths under configured data root.
- Invoke FFmpeg with `spawn(binary, args)`; never interpolate user strings into shell commands.
- Do not fetch arbitrary product URLs server-side in MVP (SSRF risk); store URL as text only.
- API keys must never be returned from API endpoints or logged.
- Store credentials encrypted at rest using an application encryption key supplied locally; document key backup/recovery. If secure encryption is not implemented, do not persist keys; request them per session/process.
- Do not accept provider callback URLs that point to arbitrary local addresses.
- Use CSRF/origin checks for state-changing requests.
- Keep uploaded files private by default.
- Include user-visible delete/export controls for project data.

## 10. Observability

Every workflow/job should have:

- `jobId`, `workflowId`, `projectId`, `videoId`, `sceneId` where applicable;
- current state and progress;
- start/end timestamps;
- error code and safe message;
- provider/model identifier;
- cost estimate and actual cost when available;
- correlation ID for logs.

Do not log prompts containing private data unnecessarily, and never log credentials.

## 11. Architecture references

These references inform implementation; confirm the current docs before adding platform-specific integrations:

- Next.js App Router: https://nextjs.org/docs/app
- Next.js Route Handlers: https://nextjs.org/docs/app/getting-started/route-handlers
- Next.js deployment options: https://nextjs.org/docs/app/getting-started/deploying
- SQLite WAL: https://www.sqlite.org/wal.html
- FFmpeg filters: https://ffmpeg.org/ffmpeg-filters.html
- FFmpeg documentation: https://ffmpeg.org/documentation.html
- Kling image-to-video API (example of provider async task contract): https://kling.ai/document-api/apiReference/model/imageToVideo
- TikTok Content Posting API (future phase only): https://developers.tiktok.com/products/content-posting-api/
