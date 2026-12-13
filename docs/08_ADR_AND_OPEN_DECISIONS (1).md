# 08 — Architecture Decision Records and Open Decisions

## 1. Confirmed Defaults for MVP

| ID | Decision | Rationale | Status |
|---|---|---|---|
| D-001 | Personal Studio, single owner | Focus on creator workflow, avoid SaaS/auth complexity | Default accepted for planning |
| D-002 | Local-first deployment | Avoid recurring infrastructure cost and simplify media processing | Default accepted for planning |
| D-003 | Free-first generation | User must be able to validate app without paying AI API | Confirmed direction |
| D-004 | Manual import before API integration | Free trials on websites may not expose free API quota | Confirmed direction |
| D-005 | Static Motion as default video path | No paid AI video API required | Confirmed direction |
| D-006 | Timeline JSON is source of truth | Preserve editability and support AI/manual editing together | Confirmed direction |
| D-007 | Scene is regeneration unit | Avoid regenerating full video | Confirmed direction |
| D-008 | Hybrid editor lite | Support direct editing and constrained AI edits | Product direction |
| D-009 | Manual publishing in MVP | Avoid API review/OAuth scope early | Confirmed direction |
| D-010 | Do not use Claude Pro login/session as app API | Keep account security and provider integration separate | Confirmed direction |
| D-011 | No n8n in MVP | Keep core workflow inside the app | Confirmed direction |

## 2. Architecture Decision Records

### ADR-001 — Modular Monolith over Microservices

**Decision:** Use one Next.js/Node application with clear domain modules and a separate local worker process.

**Reason:** Solo/personal project, faster iteration, simpler debugging. Split only when scale or deployment boundaries demand it.

### ADR-002 — SQLite + Local Filesystem for MVP

**Decision:** SQLite database and local filesystem storage.

**Reason:** No recurring managed service cost, easy local backup, enough for a single-user studio. Use WAL and same-host processes. Migrate to Postgres/object storage when multi-host concurrency is required.

### ADR-003 — Database-backed Job Queue

**Decision:** Persist jobs in SQLite and process from a local worker.

**Reason:** Avoid introducing Redis before there is a distributed queue requirement. Use job leases, retries, idempotency keys and progress tracking.

### ADR-004 — FFmpeg is the MVP Renderer

**Decision:** Use FFmpeg CLI for compositing, motion effects, audio, captions and MP4 encoding.

**Reason:** Local and deterministic. Keep timeline schema provider-independent. Evaluate Remotion/other editors only if a concrete limitation appears.

### ADR-005 — Manual Import before Video API

**Decision:** Initial workflow creates prompt/reference packages and imports outputs generated in external tools.

**Reason:** Website free credits do not imply free API access; avoids premature paid API cost and vendor lock-in.

### ADR-006 — Timeline JSON as Canonical Edit State

**Decision:** Store timeline versions as structured JSON referencing normalized asset records.

**Reason:** Both manual editor and AI editing assistant operate on the same representation. Rendered MP4 is an output, not the editable source.

### ADR-007 — Paid Generation Requires Approval

**Decision:** No paid generation unless estimate/unknown price, provider/model and output settings are shown and user confirms.

**Reason:** Protects the creator from unpredictable generation charges and repeated retries.

## 3. Open Decisions (do not block M0)

| Topic | Default for MVP | When to decide |
|---|---|---|
| ORM | Drizzle | M0 setup |
| UI component library | shadcn/ui | M0 setup |
| Local secret encryption | APP_ENCRYPTION_KEY or per-session secret | Before BYOK storage |
| LLM provider | Manual prompts first; choose one API adapter later | M7 |
| Image generation provider | Manual upload first | After reference benchmark |
| Video generation provider | Manual import first; no default paid model | After Mia benchmark |
| TTS provider | Manual audio import first; optional BYOK later | M7 |
| Editor preview implementation | HTML video + React overlays | M5 spike |
| Project archive format | ZIP with manifest and assets | M8 |
| Cloud sync | Not in MVP | SaaS decision |
| Social publishing | Manual only | Future API review |

## 4. Guardrails for Future Changes

A new ADR is required when changing:

- database or storage strategy;
- timeline JSON schema;
- render engine;
- paid provider strategy;
- key management/security approach;
- direct publishing behavior;
- single-user/local-first scope into SaaS.

Every ADR should include: context, options, decision, tradeoffs, migration impact, date and status.

## 5. Decisions of 2026-12-08

Approved by the project owner on 2026-12-08. Context, options and tradeoffs are in `10_EXPERT_REVIEW_AND_BUILD_PLAN.md` (section 3 for C1–C9, section 11 for the S0 results). Where these conflict with sections 1–3 above or with docs 01–07, these win.

| ID | Decision | Supersedes |
|---|---|---|
| ADR-008 | Milestone order is S0 → M1 (media to MP4) → M2 (preview, scene list) → M3 (AI content, library) → M4 (ideas, publishing) → M5 (hardening) | Roadmap M0–M8 in `06` |
| ADR-009 | The editor is a scene list, not a multi-track timeline. One autosaved draft per video plus a timeline snapshot per render. Timeline JSON stays the canonical edit state | D-008, `05` section 10 |
| ADR-010 | A video that features a product is expected to contain at least one real product clip. Static Motion stays supported; the app warns before export when the clip is missing | D-005 |
| ADR-011 | MVP data model is 10 tables; a scene holds an ordered list of media; workspace/channel, script versions, generation runs and cost ledger are deferred | `03` section 3 |
| ADR-012 | FFmpeg and ffprobe ship with the app (`ffmpeg-static`, `@ffprobe-installer/ffprobe`); the app never reads them from PATH. Package manager is pnpm. The app runs with `pnpm dev` or `pnpm build && pnpm start`; the double-click launcher built in M1 was removed on 2026-12-11 because the owner is a developer | `02` section 6 |
| ADR-013 | UI is in Vietnamese with plain-language labels and four navigation items; technical terms are hidden | `05` sections 2–4 |
| ADR-014 | Cost ledger, provider registry, credential encryption and the AI edit assistant are deferred until the first paid provider | M7 |
| ADR-015 | Default video length is 20–35 seconds. MVP videos are picture + on-screen text + optional music; no voiceover | 60–90 s default in `00`, `01` |
| ADR-016 | Still-image motion uses the FFmpeg `perspective` filter; on-screen text uses ASS via libass with NFC normalization. Measured in S0 | ADR-004 detail only; FFmpeg stays the renderer |

| ADR-017 | SQLite access uses Node's built-in `node:sqlite` with hand-written SQL and `PRAGMA user_version` migrations; no ORM. Requires Node 22.13+. Decided during M1 (2026-12-11) | Drizzle default in section 3 |
| ADR-018 | Render jobs run one at a time inside the server process; FFmpeg runs as a child process. A separate worker is added only if the server becomes unresponsive during renders. Decided during M1 | Separate worker process in `02` sections 1 and 6 |
| ADR-019 | Background music is optional per video: mixed in the app, or left out so the owner adds it when posting. Owner decision 2026-12-11 | Pending Q7 |
| ADR-020 | Script, scenes, prompts and captions are generated by the Gemini API (`gemini-3.8-flash`, free tier) called from the server with `fetch`; the copy/paste chatbot path stays as the fallback and shares the same prompt and tolerant parser. Image prompts are composed in app code from the scene prompt, the character's fixed description and real-product constraints. Images and clips are made by the owner in Google Flow; the app never drives Flow. Owner decision 2026-12-11 | D-004 for text; `04` §10 |
| ADR-021 | The Gemini API key comes from `GEMINI_API_KEY` in a local `.env` file (owner decision 2026-12-11: plaintext on the owner's machine, git-ignored, template in `.env.example`), or is pasted on the settings page and then held only in server memory. It is never returned to the browser or logged. The settings page tells the owner to use a project without billing, since the API cannot report billing state | `02` §9 rule against persisting unencrypted keys |
| ADR-022 | UI uses shadcn/ui (Radix, "nova" preset) on Tailwind with the bundled Be Vietnam Pro font, and a collapsible left sidebar (channel switcher, per-channel sections, settings) so new features become new sidebar items. Video pages live under their channel: `/channels/{id}/videos/{videoId}`; the last channel visited is remembered in a cookie. Owner request 2026-12-11 | Tailwind-only UI from M1 |
| ADR-023 | Best-selling products come from the AccessTrade Publisher API (TikTok Shop feed v2, `ACCESSTRADE_TOKEN` in `.env`); no scraping. Non-outfit items are filtered by Vietnamese keyword lists, not by an AI call, so the feature costs nothing. "Làm video" re-fetches the product by ID on the server, downloads its main image, creates the affiliate link, adds the product with its source ID (no duplicates) and opens a draft video; Gemini runs only when the owner clicks "Viết kịch bản". Owner constraint 2026-12-11: 0đ cost, stop if anything would cost money | — |
| ADR-024 | A character can be marked "set up in Google Flow" (`character.in_flow`). Then the copied image prompt only names the character, without the fixed description or "attached reference photos", and scenes stop offering the character's reference images; Flow keeps the identity. The description is still sent to Gemini for the script. Owner request 2026-12-11 | — |
| ADR-025 | Videos are made of AI video clips, not still images: each scene has one English `videoPrompt` for Google Flow (lifelike character dancing/moving in TikTok-trend style, wearing the product), 3–5 clips of 5–8 s. A dropped clip sets the scene length (max 15 s). Clip audio is dropped; trend music is added in TikTok when posting. Static Motion stays available for images. Owner request 2026-12-11 | ADR-010, image/motion prompts of ADR-020 |

Deferred by the owner on 2026-12-11: automatic text generation through the Gemini API free tier (direction agreed, implementation later). Character images are made manually in external tools such as Google Flow.

Q6–Q9 in `10` section 8 are now resolved; nothing is pending.
