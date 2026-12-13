# 06 — Implementation Plan and Roadmap

## 1. Delivery Strategy

Build a vertical slice first and expand in controlled milestones. Do not build all screens before connecting persistence and a working render path.

**Recommended order:** local foundation → project/library → content planning → scene workflow → static render/import → editor → publishing package → optional AI integrations.

### Scope assumptions

- One developer/solo operator supported by Claude coding assistance.
- Local-first, single-user MVP.
- Free-first. No paid API by default.
- AI video generation through external manual import initially.
- Timeline editor lite, not a full NLE.
- Manual social publishing.

Effort estimates below are planning ranges, not delivery promises. Actual effort depends on development experience, editor complexity and test coverage.

## 2. Roadmap at a Glance

| Milestone | Goal | Core deliverable | Exit gate |
|---|---|---|---|
| M0 | Foundation | Repo, local runtime, DB, storage, FFmpeg check | App runs locally and persists data |
| M1 | Project & Library | Projects, channels, character, product, assets | Can configure Mia project and upload references |
| M2 | Content Planning | Ideas, scripts, storyboard, scene board | Can turn idea into editable scenes |
| M3 | Asset Workflow | Prompt pack, external import, asset validation | Can assign external generated clips to scenes |
| M4 | Static Video Pipeline | Static motion, timeline model, FFmpeg render | Can render 60–90s vertical MP4 at zero AI API cost |
| M5 | Editor Lite | Preview, trim, split, reorder, text/audio edits | Can edit timeline and render a new version |
| M6 | Publishing Package | Captions, hashtags, platform exports | Can export a complete manual publishing bundle |
| M7 | AI Assistant & BYOK | LLM/video provider adapters, cost controls, AI edit proposals | Paid calls gated and auditable |
| M8 | Hardening | Backup/export, recovery, performance, polish | Stable personal-use release |

## 3. Detailed Milestones

### M0 — Foundation

Tasks:

- Initialize Next.js + TypeScript project.
- Configure lint/format/test scripts.
- Create app shell and navigation.
- Add Drizzle + SQLite migrations.
- Add local data directory configuration.
- Add storage service abstraction.
- Add FFmpeg/ffprobe availability check screen/CLI command.
- Add structured logger and shared error response.
- Add health endpoint.

Deliverables:

- App starts locally.
- DB migration and seed run.
- User can create/read a test record.
- App reports missing FFmpeg clearly.

DoD:

- Fresh clone setup documented.
- No secret in repository.
- Unit test for DB and storage path validation.
- `npm run lint`, `npm run typecheck`, `npm test` pass.

### M1 — Project, Character, Product and Asset Library

Tasks:

- Workspace seed and project CRUD.
- Channel CRUD and project-channel mapping.
- Brand guideline editor.
- Character Bible CRUD and reference image upload.
- Product library CRUD and attributes.
- Asset upload, metadata extraction and thumbnail generation.
- Provenance badges and asset association.

DoD:

- Create “Mia Daily Style” project.
- Add TikTok/Facebook/YouTube channel targets.
- Add Mia identity lock and at least five reference roles.
- Add one sample product with real-reference and AI-illustration labels.
- Upload/list/preview/delete an asset safely.

### M2 — Idea, Script and Storyboard

Tasks:

- Idea board/list and statuses.
- Manual idea CRUD.
- Prompt templates for idea/script generation.
- Manual prompt pack export/import.
- Optional LLM provider interface with mock adapter only at first.
- Script editor and version history.
- Convert script outline into scene records.
- Scene board and per-scene prompt fields.

DoD:

- Create one idea.
- Produce/edit one script version.
- Generate at least five scene records from manual/imported outline.
- Reorder/edit/delete scene without losing other scenes.
- Save and reload versions.

### M3 — Asset Production Workflow

Tasks:

- Scene reference picker.
- Prompt compiler using project/character/product constraints.
- Downloadable prompt/reference pack.
- Scene asset upload/import flow.
- ffprobe metadata validation.
- Asset replacement history.
- Job status and error handling.

DoD:

- Export prompts and references for each scene.
- Import an externally generated MP4 into one scene.
- Validate and preview it.
- Failed import does not alter existing selected scene asset.
- Scene-specific retry/replacement works.

### M4 — Static Motion and Rendering

Tasks:

- Timeline JSON schema and validator.
- Auto-assembly from approved scenes.
- Still-image motion presets via FFmpeg.
- Video normalization/transcode.
- Text overlay rendering.
- Voiceover/music mix and subtitle burn-in or sidecar SRT.
- Render job worker.
- Render manifest and output validation.

DoD:

- A test project with 5 scenes renders to MP4.
- Output is 1080×1920, 30 fps, H.264/AAC (or explicitly selected profile).
- 60–90 second output can be produced with static images/audio/text, without paid AI API.
- Re-render from a saved timeline version is possible.
- A failed render leaves project/timeline intact.

### M5 — Timeline Editor Lite

Tasks:

- Editor layout and preview player.
- Track/ruler/playhead.
- Clip selection and properties panel.
- Reorder, trim, split, delete.
- Text overlays and subtitle timing.
- Voice/music asset placement and volume.
- Undo/redo command stack.
- Save timeline version.
- Render selected version.

DoD:

- User can edit an existing render source timeline.
- Changes persist after refresh.
- Revert to previous timeline version works.
- Render output reflects approved timeline changes.
- Editor does not mutate an in-progress render snapshot.

### M6 — Publishing Package

Tasks:

- Platform-specific package schemas.
- Manual caption/hashtag editing.
- Prompt-based caption generation workflow (manual or mock initially).
- Cover/thumbnail selection.
- SRT and metadata export.
- Folder/ZIP export.

DoD:

- TikTok, Facebook Reels and YouTube Shorts package can each be edited separately.
- Download package contains video, cover, caption files and manifest.
- Caption can be copied independently from hashtags.
- Manual publish instructions are visible.

### M7 — AI Assistant and BYOK

Tasks:

- Provider settings UI and safe credential handling.
- Start with one LLM provider adapter selected by owner after model/pricing review.
- AI idea/script/caption calls with schema validation.
- AI edit assistant that returns typed edit proposals only.
- Video provider adapter only after free-trial/manual benchmark.
- Cost estimator, budget approval and ledger.
- Async provider task polling/webhook handling.

DoD:

- App remains usable with provider disabled.
- No paid call is sent without explicit confirmation.
- Estimate/unknown price is shown before call.
- Each attempt is logged.
- AI edit proposal cannot execute arbitrary code/FFmpeg.
- Failed scene generation can be retried independently.

### M8 — Hardening and Personal Release

Tasks:

- Backup/export/restore project.
- Storage cleanup and orphan asset scan.
- App settings and diagnostics.
- Performance profiling.
- Accessibility and keyboard interactions.
- Error recovery tests.
- Documentation and setup guide.

DoD:

- A new local install can import a project archive.
- Backup restore passes smoke test.
- No unhandled worker crash in expected failure cases.
- All P0 acceptance criteria pass.

## 4. Dependency Graph

```mermaid
flowchart TD
    M0[M0 Foundation] --> M1[M1 Project & Library]
    M1 --> M2[M2 Content Planning]
    M2 --> M3[M3 Asset Workflow]
    M3 --> M4[M4 Static Render]
    M4 --> M5[M5 Editor Lite]
    M2 --> M6[M6 Publishing Package]
    M5 --> M6
    M3 --> M7[M7 AI / BYOK]
    M4 --> M7
    M5 --> M7
    M6 --> M8[M8 Hardening]
    M7 --> M8
```

M6 can proceed in parallel with M5 once basic video metadata exists, but final package export depends on a valid rendered file.

## 5. Suggested Development Sprints

For a solo developer, use milestone gates rather than fixed calendar commitments.

| Sprint | Focus | Outcome |
|---|---|---|
| Sprint 0 | M0 | Local app foundation |
| Sprint 1 | M1 | Project and reusable libraries |
| Sprint 2 | M2 | Ideas, scripts and storyboard |
| Sprint 3 | M3 | Scene assets and manual provider import |
| Sprint 4 | M4 | Static video assembly and rendering |
| Sprint 5 | M5 | Timeline editor lite |
| Sprint 6 | M6 | Publishing package/export |
| Sprint 7 | M7 | BYOK/AI assistant after benchmark |
| Sprint 8 | M8 | Hardening and release |

Indicative overall effort: approximately 6–10 focused development weeks for a constrained personal MVP, potentially longer if a custom timeline editor or multi-provider integration is expanded. Do not use this range as a delivery promise.

## 6. Recommended Implementation Order Inside Each Feature

1. Domain types and Zod schemas.
2. Database migration/repository.
3. Domain service and unit tests.
4. API route and integration tests.
5. UI states (loading/empty/error/success).
6. E2E happy path.
7. Update docs and ADR.

Avoid building polished UI on top of mocked data before the domain and persistence work.

## 7. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Timeline editor scope expands | High | Enforce MVP interaction list; no advanced NLE |
| Provider pricing changes | Medium | Price registry with source/date; no hard-coded cost |
| Paid generation wastes credits | High | Manual import first; approval gates; no auto-retry |
| Character consistency poor | High | Reference pack, prompt versioning, compare models before API integration |
| FFmpeg filter complexity | Medium | Support small allowlist of effects first |
| Local disk fills | Medium | Storage usage display and cleanup tool |
| Worker interrupted | Medium | Persist jobs, leases, recover abandoned jobs |
| Product claims hallucinated | High | Verified fields and allowed/disallowed claims |
| Platform API review rejected | Medium | Manual publishing in MVP |

## 8. Scope Change Rules

A request is not automatically MVP if it sounds useful. For each proposed feature, record:

- User problem solved.
- Whether it blocks the vertical slice.
- Cost/complexity.
- Data model impact.
- Security/policy impact.
- Which milestone it belongs to.

If it does not block the core path, move it to P1/P2 rather than delaying MVP.
