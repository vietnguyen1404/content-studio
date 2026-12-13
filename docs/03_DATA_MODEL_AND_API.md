# 03 — Data Model and API Contracts

## 1. Data Model Principles

1. IDs are UUIDs generated server-side.
2. Every project-owned record includes `project_id`, except Workspace and Channel as appropriate.
3. File bytes live in filesystem/object storage; database stores metadata and relative storage key.
4. Store timestamps in UTC ISO-8601.
5. Store durations/timeline positions as integer frames or integer milliseconds; avoid floating-point timeline math.
6. Timeline versions are immutable snapshots. Editing creates a new version or updates a draft version with explicit version number.
7. Provider credentials never appear in normal API responses.
8. Keep `provider`, `model`, `provider_task_id`, `price_snapshot` on generation records for auditability.

## 2. Entity Overview

```mermaid
erDiagram
    WORKSPACE ||--o{ CHANNEL : has
    WORKSPACE ||--o{ PROJECT : owns
    PROJECT ||--o{ CHARACTER : defines
    PROJECT ||--o{ PRODUCT : catalogs
    PROJECT ||--o{ ASSET : stores
    PROJECT ||--o{ IDEA : plans
    IDEA ||--o| VIDEO : becomes
    VIDEO ||--o{ SCRIPT_VERSION : has
    VIDEO ||--o{ SCENE : contains
    SCENE }o--o{ ASSET : references
    VIDEO ||--o{ TIMELINE_VERSION : has
    TIMELINE_VERSION ||--o{ RENDER_JOB : renders
    PROJECT ||--o{ WORKFLOW_JOB : queues
    WORKFLOW_JOB ||--o{ GENERATION_RUN : invokes
    GENERATION_RUN ||--o| COST_LEDGER : records
    VIDEO ||--o{ PUBLISHING_PACKAGE : exports
```

## 3. Table Specifications

The fields below are logical schema recommendations. Claude may refine naming/normalization but must preserve relationships and constraints.

### 3.1 `workspace`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| name | text | Default: My Studio |
| created_at / updated_at | timestamp | |

MVP can seed one local workspace automatically.

### 3.2 `channel`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| workspace_id | FK | |
| name | text | User-facing name |
| platform | enum | `tiktok`, `facebook_reels`, `youtube_shorts`, `other` |
| handle | text nullable | Do not require login connection |
| language | text | BCP-47, e.g. `vi-VN` |
| default_format | JSON | Aspect ratio, width, height, fps |
| is_active | boolean | |
| created_at / updated_at | timestamp | |

### 3.3 `project`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| workspace_id | FK | |
| name | text | |
| niche | text nullable | Fashion, lifestyle, etc. |
| description | text nullable | |
| target_audience | JSON | Structured but extensible |
| content_pillars | JSON | Array of pillar definitions |
| brand_guidelines | JSON | Tone, colors, fonts, CTA, style |
| default_language | text | Default `vi-VN` |
| default_video_profile | JSON | Default 9:16/1080×1920/30 fps/60–90 s |
| status | enum | `active`, `archived` |
| created_at / updated_at | timestamp | |

### 3.4 `project_channel`

Join table allowing a project to target multiple channels.

| Field | Type | Notes |
|---|---|---|
| project_id | FK | Composite PK |
| channel_id | FK | Composite PK |
| platform_overrides | JSON | Caption rules/profile overrides |

### 3.5 `character`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| project_id | FK | |
| name | text | |
| description | text | Fictional/persona notes; do not infer protected traits |
| identity_lock_prompt | text | Reusable identity constraints |
| visual_attributes | JSON | Hair, face, wardrobe constraints, etc. |
| default_voice_profile | JSON nullable | TTS preference, not actual voice asset |
| status | enum | `active`, `archived` |
| created_at / updated_at | timestamp | |

### 3.6 `product`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| project_id | FK | |
| name | text | |
| product_url | text nullable | Store only; do not crawl in MVP |
| affiliate_url | text nullable | User-supplied link |
| seller_name | text nullable | User-entered/verified |
| price_text | text nullable | Include last verified date if used |
| verified_description | text nullable | User-verified facts only |
| attributes | JSON | Color, material, size, dimensions, etc. |
| claims_allowed | JSON | Statements user permits |
| claims_disallowed | JSON | Claims that must not be made |
| status | enum | `active`, `archived`, `needs_review` |
| created_at / updated_at | timestamp | |

### 3.7 `asset`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| project_id | FK | |
| owner_type | enum | `project`, `character`, `product`, `video`, `scene` |
| owner_id | UUID nullable | Polymorphic logical relation; validate in domain service |
| asset_type | enum | `image`, `video`, `audio`, `subtitle`, `font`, `other` |
| provenance | enum | `user_upload`, `external_generated`, `app_generated`, `stock_licensed`, `unknown` |
| semantic_role | text | `character_reference`, `product_real`, `product_illustration`, `background`, `scene_video`, etc. |
| file_name | text | Sanitized display name |
| storage_key | text | Relative path, not absolute host path |
| mime_type | text | Verified |
| size_bytes | integer | |
| width / height | integer nullable | Image/video dimensions |
| duration_ms | integer nullable | Video/audio duration |
| checksum_sha256 | text nullable | Deduplication/integrity |
| metadata | JSON | Codec, fps, EXIF-stripped info, tags |
| created_at | timestamp | |

### 3.8 `idea`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| project_id | FK | |
| title | text | |
| hook | text nullable | |
| content_pillar | text nullable | |
| audience_problem | text nullable | |
| main_message | text nullable | |
| product_ids | JSON | Selected products |
| format | text nullable | vlog/tutorial/listicle/etc. |
| target_duration_sec | integer nullable | |
| source | enum | `manual`, `llm`, `imported` |
| status | enum | `draft`, `shortlisted`, `selected`, `in_production`, `completed`, `archived` |
| created_at / updated_at | timestamp | |

### 3.9 `video`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| project_id | FK | |
| idea_id | FK nullable | |
| title | text | |
| status | enum | `draft`, `planning`, `assets`, `editing`, `rendering`, `ready_to_publish`, `published`, `archived`, `failed` |
| target_duration_sec | integer | |
| output_profile | JSON | Resolution, fps, aspect ratio, codecs |
| current_script_version | integer nullable | |
| current_timeline_version | integer nullable | |
| created_at / updated_at | timestamp | |

### 3.10 `script_version`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| video_id | FK | |
| version | integer | Unique within video |
| language | text | |
| hook | text | |
| body | text | |
| cta | text nullable | |
| voiceover_text | text | May be empty for text-only video |
| source | enum | `manual`, `llm`, `imported` |
| model_metadata | JSON nullable | Provider/model, no secrets |
| created_at | timestamp | |

### 3.11 `scene`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| video_id | FK | |
| order_index | integer | |
| title | text | |
| purpose | text nullable | hook, explanation, CTA, etc. |
| duration_target_ms | integer | |
| voiceover_text | text nullable | |
| on_screen_text | JSON | Text blocks/captions |
| visual_description | text | |
| image_prompt | text nullable | Provider-neutral prompt |
| video_prompt | text nullable | Provider-neutral prompt |
| negative_constraints | text nullable | Identity/product preservation requirements |
| character_ids | JSON | Array of character IDs |
| product_ids | JSON | Array of product IDs |
| reference_asset_ids | JSON | Selected source assets |
| selected_asset_id | FK nullable | Current chosen output asset |
| generation_mode | enum | `static_motion`, `manual_import`, `local_model`, `api_video` |
| status | enum | `draft`, `ready`, `generating`, `needs_review`, `approved`, `failed` |
| created_at / updated_at | timestamp | |

### 3.12 `timeline_version`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| video_id | FK | |
| version | integer | Monotonic version |
| timeline_json | JSON | Canonical validated timeline |
| duration_frames | integer | |
| fps | integer | |
| created_by | enum | `user`, `ai_assistant`, `auto_assembly` |
| change_summary | text nullable | |
| created_at | timestamp | |

### 3.13 `workflow_job`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| project_id | FK | |
| video_id | FK nullable | |
| scene_id | FK nullable | |
| job_type | enum | `llm`, `image`, `video`, `tts`, `render`, `thumbnail`, `package_export` |
| status | enum | `queued`, `processing`, `completed`, `failed`, `canceled`, `needs_approval` |
| progress | integer | 0–100 |
| payload | JSON | Validated job input; no secret |
| result | JSON nullable | Output metadata |
| idempotency_key | text | Unique per intended operation |
| attempts / max_attempts | integer | |
| lease_until | timestamp nullable | |
| error_code / error_message | text nullable | Safe error details |
| created_at / started_at / completed_at | timestamp nullable | |

### 3.14 `generation_run`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| job_id | FK | |
| provider_id | text | E.g. `manual`, `kling`, `runway` |
| model_id | text nullable | Exact model ID |
| task_id | text nullable | Provider task ID |
| mode | enum | `mock`, `manual`, `local`, `api` |
| input_summary | JSON | Prompt hash, reference IDs, requested output |
| status | enum | `queued`, `processing`, `completed`, `failed`, `canceled` |
| estimated_cost | decimal nullable | Null when unknown, never silently set to 0 |
| actual_cost | decimal nullable | Provider-reported or user-entered |
| currency | text | Default USD |
| price_snapshot | JSON nullable | Unit rate, units, timestamp/source |
| output_asset_id | FK nullable | |
| created_at / completed_at | timestamp nullable | |

### 3.15 `cost_ledger`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| project_id | FK | |
| video_id | FK nullable | |
| scene_id | FK nullable | |
| generation_run_id | FK nullable | |
| cost_type | enum | `llm`, `image`, `video`, `tts`, `storage`, `other` |
| amount | decimal | Can be 0 only if provider/mode truly has no usage charge |
| currency | text | |
| status | enum | `estimated`, `reserved`, `actual`, `refunded`, `unknown` |
| note | text nullable | |
| occurred_at | timestamp | |

### 3.16 `publishing_package`

| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| video_id | FK | |
| platform | enum | `tiktok`, `facebook_reels`, `youtube_shorts` |
| caption | text | Editable |
| hashtags | JSON | Array of strings |
| title | text nullable | Mainly YouTube |
| description | text nullable | |
| cta | text nullable | |
| disclosure_notes | JSON | AI/commercial disclosure reminders |
| cover_asset_id | FK nullable | |
| export_path | text nullable | Package output path/key |
| created_at / updated_at | timestamp | |

## 4. Timeline JSON Contract (MVP)

### Design decisions

- Time unit: integer frames.
- FPS: project/video output profile, default 30.
- Tracks have stable IDs and order.
- Clips refer to existing assets by `assetId`; no embedded file bytes.
- Clip positions use `startFrame`, `durationFrames`, `sourceInFrame`.
- Effects use a typed allowlist; do not allow arbitrary FFmpeg filter strings from the LLM.
- Timeline version is immutable after commit.
- No overlapping clips on the same primary video track in MVP; overlay tracks may overlap.

### Example

```json
{
  "schemaVersion": 1,
  "videoId": "uuid-video",
  "profile": {
    "width": 1080,
    "height": 1920,
    "fps": 30,
    "aspectRatio": "9:16",
    "videoCodec": "h264",
    "audioCodec": "aac"
  },
  "tracks": [
    {
      "id": "track-video-main",
      "type": "video",
      "name": "Main video",
      "order": 0,
      "clips": [
        {
          "id": "clip-scene-01",
          "assetId": "uuid-asset-01",
          "sceneId": "uuid-scene-01",
          "startFrame": 0,
          "durationFrames": 150,
          "sourceInFrame": 0,
          "effects": [
            { "type": "ken_burns", "preset": "slow_zoom_in", "strength": 0.08 }
          ],
          "transform": { "scale": 1, "positionX": 0.5, "positionY": 0.5 }
        }
      ]
    },
    {
      "id": "track-text",
      "type": "text",
      "name": "Titles",
      "order": 1,
      "clips": [
        {
          "id": "clip-title-01",
          "startFrame": 15,
          "durationFrames": 90,
          "text": "3 cách phối blazer màu be",
          "style": { "fontFamily": "Inter", "fontSize": 64, "color": "#FFFFFF", "positionX": 0.5, "positionY": 0.82 }
        }
      ]
    },
    {
      "id": "track-voice",
      "type": "audio",
      "name": "Voiceover",
      "order": 2,
      "clips": [
        { "id": "clip-voice-01", "assetId": "uuid-voice-01", "startFrame": 0, "durationFrames": 150, "volume": 1.0 }
      ]
    }
  ]
}
```

The example is illustrative. Production validation must enforce valid IDs, duration bounds, asset types, supported effects, non-negative frame positions and maximum output duration.

## 5. API Conventions

- Prefix: `/api/v1`.
- JSON requests/responses unless uploading files.
- Use Zod schemas at the boundary.
- Return `{ data, meta }` for success and `{ error: { code, message, details? } }` for errors.
- Use pagination for library/idea/video lists.
- Use idempotency keys for generation/render endpoints.
- No secrets in response payload.

### Core endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET/POST | `/api/v1/projects` | List/create projects |
| GET/PATCH/DELETE | `/api/v1/projects/:id` | Read/update/archive project |
| GET/POST | `/api/v1/projects/:id/channels` | Project channel targets |
| GET/POST | `/api/v1/projects/:id/characters` | Character profiles |
| GET/POST | `/api/v1/projects/:id/products` | Product library |
| GET/POST | `/api/v1/projects/:id/assets` | Asset list/upload |
| GET/PATCH/DELETE | `/api/v1/assets/:id` | Asset metadata/delete |
| GET/POST | `/api/v1/projects/:id/ideas` | Ideas |
| GET/PATCH | `/api/v1/ideas/:id` | Idea detail/update |
| POST | `/api/v1/ideas/:id/create-video` | Create video draft from idea |
| GET/PATCH | `/api/v1/videos/:id` | Video detail/update |
| GET/POST | `/api/v1/videos/:id/scripts` | Script versions |
| GET/POST | `/api/v1/videos/:id/scenes` | Scenes |
| PATCH | `/api/v1/scenes/:id` | Update scene |
| POST | `/api/v1/scenes/:id/import-asset` | Assign imported asset |
| POST | `/api/v1/scenes/:id/generate-prompt-pack` | Build prompt package |
| GET/POST | `/api/v1/videos/:id/timelines` | Timeline versions |
| POST | `/api/v1/videos/:id/render` | Queue render job |
| GET | `/api/v1/jobs/:id` | Job status/progress |
| POST | `/api/v1/jobs/:id/cancel` | Cancel job where supported |
| GET/POST | `/api/v1/videos/:id/publishing-packages` | Generate/update platform packages |
| POST | `/api/v1/videos/:id/export-package` | Export files and metadata |
| GET | `/api/v1/costs/summary` | Cost ledger summary |
| GET/PATCH | `/api/v1/settings/providers` | Provider config metadata (never return key) |

### Example render request

```json
{
  "timelineVersionId": "uuid-timeline-version",
  "renderProfile": "vertical_1080p_30fps",
  "idempotencyKey": "video-uuid-timeline-v3-render-01"
}
```

### Example job response

```json
{
  "data": {
    "id": "uuid-job",
    "status": "processing",
    "progress": 42,
    "stage": "compositing_audio",
    "error": null
  },
  "meta": { "requestId": "request-uuid" }
}
```

## 6. Database Indexes and Constraints

At minimum:

- `project(workspace_id, status)`
- `channel(workspace_id, platform)`
- `asset(project_id, asset_type, created_at)`
- `asset(checksum_sha256)` where checksum is not null
- `idea(project_id, status, created_at)`
- `video(project_id, status, updated_at)`
- `scene(video_id, order_index)` unique
- `timeline_version(video_id, version)` unique
- `workflow_job(status, created_at)`
- `workflow_job(idempotency_key)` unique
- `generation_run(job_id, created_at)`
- `cost_ledger(project_id, occurred_at)`

Use foreign keys and cascade rules deliberately. Deleting a project should normally archive first; permanent deletion must be an explicit operation with confirmation and filesystem cleanup job.

## 7. Asset Path and Export Structure

Storage keys are relative to `APP_DATA_DIR` and must not contain `..` segments.

```text
media/projects/{projectId}/
  assets/{assetId}/original.{ext}
  assets/{assetId}/preview.{ext}
  assets/{assetId}/thumbnail.jpg
  renders/{videoId}/{renderId}.mp4
  renders/{videoId}/{renderId}.json
exports/{videoId}/{packageId}/
  video.mp4
  thumbnail.jpg
  captions.srt
  tiktok.md
  facebook.md
  youtube.md
  package.json
```

Store a manifest of files and checksums in the publishing package export.
