# 07 — Test Plan and Acceptance Criteria

## 1. Testing Strategy

| Test level | What to test | Tool suggestion |
|---|---|---|
| Unit | Domain rules, Zod schemas, cost calculator, timeline validator | Vitest |
| Repository | CRUD, constraints, migrations | Vitest + temporary SQLite DB |
| Integration | Route handlers, workflow/job transitions, storage | Vitest |
| Media integration | FFmpeg commands and ffprobe validation | Test fixtures + local binaries |
| Component | Forms, scene cards, editor controls | Testing Library |
| E2E | Project-to-render-to-export happy path | Playwright |
| Manual QA | Visual quality, character consistency, platform previews | Human checklist |

Tests must not call paid APIs. Use mock providers and fixture responses.

## 2. Critical Test Scenarios

### Project and asset library

- Create project with default 9:16 profile.
- Add multiple target channels.
- Create character with identity lock prompt.
- Upload image; verify file type, dimensions, checksum and preview.
- Upload invalid file; reject safely.
- Add product with separate real reference and AI illustration assets.
- Delete asset that is used by a scene; warn or prevent destructive deletion.

### Content planning

- Create idea manually.
- Change idea status.
- Create script version 1 and version 2.
- Ensure approved version is not overwritten by draft generation.
- Convert script outline into scenes.
- Reorder scenes while preserving stable scene IDs.

### Scene and asset workflow

- Generate prompt pack for scene.
- Verify character lock and product constraints included.
- Import MP4 into scene.
- Verify ffprobe metadata.
- Replace selected asset and retain old asset in history.
- Fail one scene job; other scenes remain intact.

### Cost safety

- Paid generation disabled by default.
- Missing key prevents API job creation.
- Unknown cost requires explicit acknowledgment.
- Estimate above budget is blocked until user increases budget/approves override.
- Double-click does not submit duplicate paid job.
- Failed quality review does not trigger automatic paid regeneration.
- Every submitted attempt produces a cost ledger record.
- No API keys appear in logs or UI API response.

### Timeline and rendering

- Timeline validator rejects negative duration/frame positions.
- Timeline references only assets belonging to the same project (unless shared asset feature is explicitly added).
- Still image can be extended to target duration.
- Video clip cannot exceed source duration without explicit loop/freeze strategy.
- Render uses a frozen timeline version.
- Edit during render creates a new timeline version and does not mutate the running render.
- MP4 output is readable and passes ffprobe checks.
- Render failure keeps timeline and source assets.

### Publishing package

- Platform outputs are independent; editing TikTok caption does not alter Facebook caption.
- Hashtags are stored as structured strings and rendered consistently.
- YouTube title/description fields have validation.
- Export includes manifest and all selected outputs.

## 3. End-to-End Acceptance Scenario

**Scenario:** Build a 60–90 second fashion video for the Mia project without paying for an AI video API.

1. Create project “Mia Daily Style”.
2. Configure language `vi-VN`, target platforms and vertical output profile.
3. Create character Mia and upload master/front/side/3-4/full-body references.
4. Create product “Beige Blazer”; add verified attributes and two real reference photos.
5. Create idea “3 cách phối blazer màu be”.
6. Create/edit script in Vietnamese.
7. Create at least five scenes: hook, office outfit, casual outfit, feminine outfit, CTA.
8. Assign references and generate prompt pack.
9. Use at least one externally generated clip imported manually; other scenes may use static images.
10. Generate a static animatic.
11. Open timeline editor, reorder one scene, trim one clip, add text overlay and voiceover/music.
12. Save timeline version.
13. Render MP4 with FFmpeg.
14. Validate output: MP4, H.264 video, AAC audio where audio is included, 1080×1920, 30 fps, expected duration.
15. Generate/edit platform-specific caption and hashtags (manual/mock mode is acceptable if no LLM provider is configured).
16. Export publishing package.
17. Confirm API video cost is $0 because no paid API was called; local CPU/time/storage usage is not represented as zero economic cost.

Pass criteria: all steps complete, no asset loss, timeline is editable, final output can be played and package can be downloaded.

## 4. Operational Acceptance

- App can start from a clean checkout using documented commands.
- Database migrations run from empty state.
- Worker can restart without losing queued jobs.
- User can export/backup a project.
- Logs are readable and contain correlation IDs.
- No secrets committed.
- No paid provider call occurs during automated tests.

## 5. Manual Video Quality Checklist

| Category | Review question |
|---|---|
| Character | Mia identity consistent across shots? |
| Product | Real product visual is not misrepresented? |
| Motion | No severe body/hand/face distortions? |
| Composition | Subject and important text inside safe area? |
| Timing | Hook arrives early; scene durations feel intentional? |
| Audio | Voice intelligible; music does not overpower narration? |
| Captions | Vietnamese spelling and punctuation correct? |
| CTA | Clear and not misleading? |
| Platform | Export dimensions and format appropriate? |
| Disclosure | AI/commercial disclosure reminders handled where required? |

Quality approval remains human-led. The app must not claim that a clip is “good” or “conversion-ready” solely because it passed technical validation.
