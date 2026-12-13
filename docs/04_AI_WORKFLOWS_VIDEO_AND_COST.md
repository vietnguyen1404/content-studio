# 04 — AI Workflows, Video Production and Cost Control

## 1. Core Principle

**AI models create assets; the app's timeline and render engine create the final video.**

The app must not assume every scene needs generative video. Default to the cheapest adequate production method and make paid generation an explicit opt-in.

## 2. Supported Production Modes

| Mode | Description | API cost | MVP status |
|---|---|---:|---|
| `mock` | Deterministic fixture/sample output for development and tests | $0 | P0 |
| `static_motion` | Still image + motion/effects + text/audio via FFmpeg | No AI video API fee | P0 |
| `manual_import` | User creates video in external site/app then imports output | Depends on external plan/credits | P0 |
| `local_model` | User runs a local/open model with compatible hardware | No provider API fee; hardware/electricity cost remains | P2 |
| `api_video` | Provider API text/image-to-video | Usage-based or credit-based | P1 after benchmark |

`static_motion` must be the default for every scene unless the user selects another mode.

## 3. End-to-End Workflow

```mermaid
flowchart TD
    A[Project Brief] --> B[Idea]
    B --> C[Script Draft]
    C --> D[Storyboard / Scene Breakdown]
    D --> E[Human Review]
    E --> F[Prompt Pack + Reference Selection]
    F --> G[Static Animatic]
    G --> H[Preview and Approve]
    H --> I[Scene Production Strategy]
    I --> J{Selected Mode}
    J -->|Static Motion| K[FFmpeg Still Animation]
    J -->|Manual Import| L[Upload External Clip]
    J -->|API Video| M[Cost Estimate + Approval + Provider Task]
    J -->|Local Model| N[Local Runner]
    K --> O[Scene Asset]
    L --> O
    M --> O
    N --> O
    O --> P[Build / Update Timeline]
    P --> Q[Manual Edit / AI Edit Proposal]
    Q --> R[Render MP4]
    R --> S[Quality Checks]
    S --> T[Publishing Package]
```

## 4. Workflow stages and artifact contracts

| Stage | Input | Output artifact | User gate |
|---|---|---|---|
| Idea generation | Project brief, pillars, product facts | Idea records | Select/approve idea |
| Script generation | Selected idea, tone, audience | Script version | Review/edit |
| Storyboard | Script, duration, references | Scene records | Approve scenes |
| Prompt compilation | Character/product/brand constraints | Prompt pack per scene | Review prompt/reference |
| Static animatic | Scene images or placeholders, timing | Low-cost preview video/timeline | Approve direction |
| Asset production | Scene + selected method | Image/video/audio assets | Paid call approval if applicable |
| Timeline assembly | Approved assets, script timing | Timeline JSON version | Review in editor |
| Render | Timeline + render profile | MP4 + render metadata | Final approval |
| Publishing package | Final video + project/platform rules | Caption, hashtags, title/description, SRT, cover | Review/edit |

Every stage must save its output before proceeding. A failure in a later stage must not delete earlier artifacts.

## 5. Provider Interfaces

Implement domain-level contracts. Provider-specific request schemas stay inside each adapter.

```ts
export type ProviderMode = "mock" | "manual" | "local" | "api";

export interface VideoGenerationRequest {
  prompt: string;
  negativePrompt?: string;
  referenceImageAssetIds: string[];
  durationSeconds: number;
  aspectRatio: "9:16" | "16:9" | "1:1";
  resolution?: "480p" | "720p" | "1080p";
  seed?: number;
  metadata: {
    projectId: string;
    videoId: string;
    sceneId: string;
  };
}

export interface VideoGenerationResult {
  providerId: string;
  modelId: string;
  providerTaskId?: string;
  status: "queued" | "processing" | "completed" | "failed";
  outputUrl?: string;
  outputAssetId?: string;
  estimatedCost?: { amount: number; currency: string; basis: string };
  actualCost?: { amount: number; currency: string; basis: string };
  error?: { code: string; message: string; retryable: boolean };
}

export interface VideoGenerationProvider {
  id: string;
  getCapabilities(): Promise<ProviderCapabilities>;
  estimateCost(request: VideoGenerationRequest): Promise<CostEstimate>;
  submit(request: VideoGenerationRequest): Promise<VideoGenerationResult>;
  getTask(taskId: string): Promise<VideoGenerationResult>;
  cancel?(taskId: string): Promise<void>;
}
```

The contract is illustrative. Claude should create equivalent Zod schemas/types without forcing provider types into business logic.

## 6. Provider Capability Registry

For each provider/model, store:

- provider/model ID and display label;
- text-to-video, image-to-video, reference images, start/end frame, motion control support;
- supported aspect ratios and resolutions;
- min/max duration;
- accepted media types and file limits;
- async task/polling/webhook support;
- pricing unit (second, task, credit, fixed); currency;
- price value or `unknown`;
- price source URL and `lastVerifiedAt`;
- region/account prerequisites;
- watermark/free-tier notes where known;
- enabled/disabled and user preference.

Do not hard-code today's prices into the renderer or UI. Price metadata must be editable and timestamped. If the provider cannot return an estimate, display `Cost unknown — manual approval required`, not `$0`.

## 7. Cost Optimizer

### 7.1 Inputs

- Scene visual intent and motion requirement.
- Required identity/product fidelity.
- Duration and target resolution.
- Existing assets available.
- Available modes/providers.
- User's per-video and per-scene budget.
- User's quality preference.
- Provider capability constraints and price metadata.

### 7.2 Strategy ranking

1. Reuse existing approved video/image asset when suitable.
2. Use Static Motion if the scene can communicate the message without real body motion.
3. Use manual external generation/import when user has free trial credits and wants to test a model.
4. Use local model if user has configured compatible hardware.
5. Use paid API generation only when scene requires motion that cheaper modes cannot represent and the user approves.

Cost optimizer must not choose the cheapest option if it violates the scene requirements. Explain why an option is recommended.

### 7.3 Cost calculation

For a per-second model:

`estimated_cost = billable_duration_seconds × price_per_second × expected_billable_multiplier`

For per-task/credit models, use provider-specific calculator or configured conversion table. Include possible retries only as a separate scenario, not silently in base cost.

Show:

- estimated cost for this scene;
- current video's accumulated cost;
- remaining budget;
- price source and last verified date;
- whether estimate is exact, approximate or unknown.

### 7.4 Budget rules

- Default paid generation budget: **$0** until the user configures it.
- User can set per-scene and per-video ceiling.
- Paid generation requires a confirmation step that shows provider, model, duration, resolution, estimate and retry behavior.
- `unknown` estimate requires explicit user acknowledgement.
- Never automatically retry a paid generation after content-quality rejection.
- A provider/system failure may be retried only if provider billing rules indicate no charge or user approves another attempt.
- Every attempt is written to the cost ledger.
- Prevent double-submit using idempotency keys.
- Do not assume free trial web credits are accessible through API.

### 7.5 Cost data UI

| Metric | Definition |
|---|---|
| Estimated video cost | Sum of estimates for planned provider runs |
| Reserved cost | Approved amount before provider submission |
| Actual cost | Provider-reported or manually entered charge |
| Unknown cost | Provider did not expose a reliable price |
| Cost per final second | Actual video generation cost / rendered video duration |
| Regeneration cost | Total cost of non-first attempts |

## 8. Scene Production Strategy

Suggested scene classifications:

| Scene intent | Default method | When AI video may be justified |
|---|---|---|
| Hook / title | Static image + text motion | Strong real action is central to hook |
| Product close-up | Static Motion / real product image | Product movement is necessary and model can preserve details |
| Outfit showcase | Static Motion with multiple images | Character walking/turning is a core visual requirement |
| Cafe/street establishing shot | Existing stock/user footage or Static Motion | Cinematic camera movement adds clear value |
| Talking/avatar scene | AI voice + still or avatar | Lip-sync/acting is required |
| CTA / end card | Static Motion | Almost never needs generative video |

The classifier should suggest a method, but user can override it.

## 9. Static Motion Implementation

MVP effects:

- `slow_zoom_in`
- `slow_zoom_out`
- `pan_left`
- `pan_right`
- `pan_up`
- `pan_down`
- `subtle_parallax` only if a reliable depth map/layer input exists; otherwise hide it
- `crossfade`
- `fade_in`
- `fade_out`
- `slide` transition (limited presets)

Implementation notes:

- Use FFmpeg filters/complex filter graphs.
- Normalize source dimensions and pixel aspect ratio.
- Fit/crop to output aspect ratio with user-selectable `cover` or `contain`.
- Keep safe margins for platform UI and text.
- Avoid excessive motion on portrait images; motion strength is configurable.
- Use deterministic seeds/parameters for reproducible renders where applicable.

## 10. Manual Import Workflow

This is the primary free-first AI video path for initial testing.

1. App generates prompt pack and reference bundle for one scene.
2. User downloads reference images/prompt.
3. User creates clip in a trial website/app.
4. User downloads generated MP4.
5. User imports it into the target scene.
6. App validates codec, frame rate, dimensions and duration via ffprobe.
7. App creates asset record with `provenance=external_generated` and records provider/model manually if user supplies it.
8. User previews and approves the scene.

Do not automate browser login/cookie reuse or scrape provider sites. Manual import is deliberate and policy-safe.

## 11. API Generation Workflow

1. Validate prompt and references.
2. Validate provider capability and credential availability.
3. Obtain cost estimate or set estimate state to unknown.
4. Check budget; require approval.
5. Create `workflow_job` and `generation_run` before API call.
6. Submit async task and persist provider task ID.
7. Poll or process webhook with bounded backoff.
8. Download output through validated provider response URL.
9. Validate media using ffprobe.
10. Store asset and link to scene.
11. Write actual cost if provided; otherwise retain unknown/estimated state.
12. Ask user to review before timeline approval.

## 12. Prompt Compilation and Reference Integrity

Prompt builder composes:

1. Global project visual style.
2. Character identity lock (when character is used).
3. Product constraints and verified attributes (when product is used).
4. Scene-specific action and camera direction.
5. Background/location.
6. Technical output requirements.
7. Negative constraints.

Never insert unverified product claims. Keep reference asset IDs stored alongside the prompt version. When regenerating a scene, preserve all approved references unless user changes them.

## 13. TTS and Audio

- Voiceover is optional.
- TTS request uses a provider-neutral voice profile: language, voice ID, speed, pitch, style where supported.
- Keep generated audio asset and original script text linked.
- If TTS is unavailable, user can import audio or produce a text-only video.
- Music/SFX must have known source/license metadata. Do not bundle copyrighted music without rights.
- Duck background music under voiceover in render profile.
- Normalize output audio to a configurable target; avoid clipping.

## 14. AI Editing Assistant — Safe Command Model

Do not let an LLM return arbitrary FFmpeg commands. Convert natural language into a typed edit plan with allowlisted operations.

MVP/P1 command examples:

```ts
type EditCommand =
  | { type: "set_clip_duration"; clipId: string; durationFrames: number }
  | { type: "move_clip"; clipId: string; startFrame: number }
  | { type: "remove_clip"; clipId: string }
  | { type: "replace_clip_asset"; clipId: string; assetId: string }
  | { type: "set_effect"; clipId: string; effect: AllowedEffect }
  | { type: "add_text_overlay"; trackId: string; text: string; startFrame: number; durationFrames: number }
  | { type: "set_audio_volume"; clipId: string; volume: number }
  | { type: "replace_music_asset"; clipId: string; assetId: string };
```

Process:

1. LLM parses request into command proposal.
2. Validate IDs, ownership, constraints and allowed operations.
3. Show human-readable diff/preview.
4. User approves.
5. Apply as a new timeline version.
6. Keep undo/rollback path.

Commands that create new paid generation runs must go through Cost Optimizer and separate approval.

## 15. Quality Gates

Before final render:

- Every required scene has an approved asset or approved placeholder policy.
- Total duration within configured range or user accepts exception.
- Audio duration and voiceover are checked.
- Text is within safe margins.
- No missing asset references.
- Output profile is valid.

After render:

- ffprobe confirms container/codecs/duration/resolution/fps.
- File size > 0 and file can be decoded.
- No missing frames/audio stream when required.
- Save render manifest and timeline version ID.

## 16. Provider and platform references

Use these as starting points; verify current product/region/quota/pricing before implementation:

- Kling image-to-video API: https://kling.ai/document-api/apiReference/model/imageToVideo
- Kling API updates: https://kling.ai/document-api/updates/api
- FFmpeg filters: https://ffmpeg.org/ffmpeg-filters.html
- FFprobe documentation: https://ffmpeg.org/ffprobe.html
- TikTok Content Posting API: https://developers.tiktok.com/products/content-posting-api/
