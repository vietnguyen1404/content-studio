# 05 — UI/UX and Video Editor Specification

## 1. UX Goals

- Giảm tối đa số lần chuyển context giữa content planning, assets và editor.
- Luôn nhìn thấy project/video hiện tại.
- Mỗi bước có trạng thái rõ: draft, ready, processing, review, completed, failed.
- Không để người dùng vô tình tiêu tiền.
- Cho phép quay lại scene/asset/timeline version trước.
- Giao diện desktop-first; responsive tablet ở mức xem/quản lý cơ bản. Không ưu tiên mobile editing trong MVP.

## 2. Primary Navigation

| Navigation | Nội dung |
|---|---|
| Dashboard | Projects, recent videos, job activity, cost summary |
| Projects | Danh sách project và channel |
| Ideas | Backlog và content queue |
| Media Library | Assets, Characters, Products |
| Production | Script, storyboard, scene assets |
| Editor | Timeline editor |
| Publishing | Caption/hashtags/export packages |
| Settings | Providers, budget, storage, render profiles |

## 3. Dashboard

Components:

- Project cards.
- Recent videos with current status.
- Continue production action.
- Recent jobs and failures.
- Estimated/actual AI cost this month (zero when none, unknown separately).
- Storage usage.

Empty state should guide user to create the first project; do not show fake performance metrics.

## 4. Project Setup Wizard

Steps:

1. Project name and niche.
2. Target audience and language.
3. Channel targets (TikTok, Facebook Reels, YouTube Shorts).
4. Video output profile (default vertical 9:16, 1080×1920, 30 fps).
5. Brand guideline and content pillars.
6. Optional character setup.
7. Optional product library import.

Allow skip for optional fields. Provide a “Fashion Daily Vlog” template, but templates are data/config, not hard-coded business logic.

## 5. Idea Board

Layout:

- Content queue columns: Inbox, Shortlisted, Selected, In Production, Completed.
- Idea card fields: title, hook, content pillar, target duration, product relation, created date.
- Actions: create manually, generate ideas, import, edit, duplicate, archive, send to production.
- AI generation button must show provider/mode (manual prompt or BYOK) and estimated cost when applicable.

## 6. Video Workspace

Use a stepper or side navigation:

`Brief → Script → Storyboard → Assets → Edit → Export`

Each step has a saved status and can be reopened. Show a compact video summary (target duration, platform, output format, budget). Users can work out of order only when dependencies are satisfied.

## 7. Script Editor

Fields:

- Hook.
- Main narration/body.
- CTA.
- Voiceover text.
- Target duration.
- Tone/style.

Actions:

- Generate draft (manual prompt pack or enabled LLM provider).
- Rewrite selected paragraph.
- Shorten/expand to duration.
- Convert to scene outline.
- Save version.

Do not overwrite the current approved script silently. Generate a draft version and ask user to apply.

## 8. Storyboard / Scene Board

Scene card must show:

- Scene index and title.
- Purpose (hook, information, product showcase, CTA).
- Duration target.
- Voiceover line.
- On-screen text.
- Visual description.
- Character/product reference thumbnails.
- Image prompt and video prompt.
- Selected output asset and status.
- Production method selector: Static Motion / Manual Import / Local Model / API (disabled until configured).
- Estimated cost if paid method selected.

Actions:

- Add/delete/reorder scene.
- Duplicate scene.
- Edit prompt.
- Select references.
- Open prompt pack.
- Import generated clip.
- Generate static preview.
- Approve scene.

A scene regenerate action must affect only that scene and create a new generation run/asset version.

## 9. Media Library

Tabs:

- All Assets
- Characters
- Products
- Images
- Videos
- Audio
- Generated
- Imports

Asset detail drawer:

- Preview.
- Source/provenance badge.
- File metadata.
- Used by (scene/video references).
- Tags.
- Delete/replace actions with dependency warning.

Product detail:

- Product name and URL.
- Verified attributes.
- Real photos and generated illustrative images separately.
- Affiliate link.
- Claims allowed/disallowed.
- Last verified timestamp.

## 10. Timeline Editor Lite

### 10.1 Layout

```text
┌───────────────────────────────────────────────────────────────┐
│ Top bar: Video title | Undo | Redo | Preview | Render | Export │
├───────────────┬───────────────────────────────┬───────────────┤
│ Media / Scene │         Preview Canvas      │ Properties    │
│ Library       │         9:16                 │ Selected clip │
│               │                              │ settings      │
├───────────────┴───────────────────────────────┴───────────────┤
│ Timeline ruler / playhead                                    │
│ Video track                                                   │
│ Overlay/text track                                            │
│ Subtitle track                                                │
│ Voiceover track                                               │
│ Music/SFX track                                               │
└───────────────────────────────────────────────────────────────┘
```

### 10.2 MVP interactions

| Interaction | MVP behavior |
|---|---|
| Play/Pause | Preview current timeline |
| Seek | Move playhead |
| Select clip | Show properties |
| Reorder | Drag/drop clips on primary track |
| Trim | Change source in/out or duration within supported bounds |
| Split | Split selected clip at playhead |
| Delete | Remove clip, confirm if it has dependent references |
| Text overlay | Add/edit text block, timing and style |
| Audio | Add/replace, trim, volume |
| Subtitle | Import/edit text captions and timing |
| Undo/Redo | In-memory command stack, persist committed version |
| Save | Create/update draft timeline version |
| Render | Queue FFmpeg render from a selected saved version |

Not in MVP: advanced keyframes, masking, chroma key, color grading, nested sequences, multi-cam, advanced audio mixing, plugins, effects marketplace.

### 10.3 Preview implementation

MVP preview can be lightweight:

- A playhead drives active clip selection.
- Render active source video/image in preview canvas.
- Apply basic transforms/overlays in React/CSS for preview.
- Use HTML audio elements for audio preview where practical.
- Preview may not be pixel-identical to final FFmpeg output; show a note if a filter is render-only.
- Final render is authoritative and must be validated.

Do not attempt to build a professional realtime compositing engine in MVP.

### 10.4 Timeline constraints

- Default project fps 30.
- Timeline positions are integer frames.
- Primary video track clips are sequential in MVP.
- Text/overlay/audio tracks may overlap.
- Clip duration must be positive and within asset duration unless asset is a still image.
- Still images can be extended to scene duration.
- No gaps unless user chooses a background/fill strategy.
- Transition duration cannot exceed half of either adjacent clip.
- Protect soundtrack/voice from accidental deletion with a confirmation.

## 11. AI Editing Assistant UX

Panel contains:

- Chat/input area.
- Current video/timeline version context.
- Proposed change list.
- Affected scene/clip identifiers.
- Estimated cost impact, if any.
- Preview/diff.
- Apply / Reject actions.

Example request:

> “Rút ngắn scene 2 còn 4 giây, thêm zoom nhẹ vào scene 3, thay nhạc nền bằng file music-02.”

Assistant response must be a structured edit proposal, e.g.:

- Scene 2 duration: 6s → 4s.
- Scene 3 effect: none → slow_zoom_in.
- Music clip: asset A → asset B.

No changes are applied until user clicks Apply. If the command requires a paid generation, open a separate cost approval step.

## 12. Render & Export UX

Before render:

- Show selected timeline version.
- Show output profile and expected duration.
- Show warnings (missing voice, unsafe text margins, unsupported asset codec).
- Show estimated local render workload if measurable; do not invent ETA.

During render:

- Show job progress when available.
- Allow cancel.
- Keep editing available only if it won't mutate the render snapshot.

After render:

- Video preview.
- Technical metadata from ffprobe.
- Download MP4.
- Re-render from previous timeline version.
- Compare render versions.

## 13. Publishing Package UX

Platform tabs: TikTok, Facebook Reels, YouTube Shorts.

Fields:

| Platform | Fields |
|---|---|
| TikTok | Caption, hashtags, CTA, AI disclosure reminder, commercial-content reminder |
| Facebook Reels | Caption, hashtags, CTA, audience note |
| YouTube Shorts | Title, description, hashtags, optional tags, thumbnail |

Actions:

- Generate draft.
- Regenerate selected field.
- Edit manually.
- Copy caption/hashtags.
- Download cover and subtitle.
- Export full package folder/ZIP.

Publishing remains manual in MVP. Do not show a “Publish now” action unless a supported and approved API integration exists.

## 14. Visual Design Direction

- Clean, modern creator tool.
- Prefer light neutral workspace with clear panels; optional dark editor canvas.
- Avoid excessive gradients, neon, decorative charts.
- Strong hierarchy for project/scene status and cost approval.
- Cost is always visible before paid operations.
- Use empty states and progressive disclosure so new users are not overwhelmed.
