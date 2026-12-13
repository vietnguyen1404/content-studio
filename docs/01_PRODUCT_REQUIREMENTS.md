# 01 — Product Requirements (PRD)

## 1. Product Vision

Xây dựng một AI Content Studio giúp một creator sản xuất video ngắn faceless từ ý tưởng đến publishing package trong một project workspace thống nhất. App quản lý cả nội dung, nhân vật, sản phẩm, reference images, scene assets, timeline và kết quả render.

**Value proposition:** giảm thao tác chuyển đổi giữa nhiều công cụ, tái sử dụng assets, giữ tính nhất quán của nhân vật/brand, kiểm soát chi phí AI và luôn giữ khả năng chỉnh sửa video.

## 2. Target User và use case đầu tiên

### Primary user

Một creator/solo operator xây dựng các kênh TikTok, Facebook Reels và YouTube Shorts bằng AI, không lộ mặt và không dùng giọng thật.

### Initial project

- Project: Mia Daily Style / Korean Fashion Daily.
- Character: Mia, nhân vật AI hư cấu, người trưởng thành.
- Content: fashion daily vlog, outfit inspiration, styling tips và product discovery.
- Audience: người xem Việt Nam; persona và độ tuổi mục tiêu do chủ project cấu hình.
- Video: 9:16, 60–90 giây; có thể tạo video ngắn hơn để test.
- Voice: AI voiceover hoặc music/text-only.
- Monetization context: affiliate; app chỉ quản lý link và nội dung quảng bá, không xử lý giao dịch/hoa hồng ở MVP.

### Generalization requirement

Không hard-code Mia, fashion, TikTok hoặc tiếng Việt trong code domain. Tạo project template/config để sau này có thể dùng cho home & living, beauty, tech, lifestyle hoặc niche khác.

## 3. Product Principles

- Project-based, reusable assets.
- Manual-first, AI-assisted, provider-independent.
- No-cost path luôn hoạt động.
- Preview/approval trước generation tốn phí.
- Timeline JSON là nguồn dữ liệu chỉnh sửa chính.
- Có version history và rollback.
- Không giả định ảnh AI là ảnh sản phẩm thật.
- UX ưu tiên creator đơn lẻ, không phải enterprise workflow.

## 4. Information Architecture

| Cấp | Mô tả | Ví dụ |
|---|---|---|
| Workspace | Vùng làm việc | My Studio |
| Channel | Social account/content destination | TikTok – Mia Daily Style |
| Project | Brand/content system | Korean Fashion Daily |
| Idea | Một ý tưởng video | 3 cách phối blazer màu be |
| Video | Một lần triển khai ý tưởng | Video #001 – Blazer styling |
| Scene | Một phân cảnh | Outfit công sở |
| Asset | File media/references | Mia reference, blazer image, voiceover |
| Timeline | Bản dựng video | Timeline v1 |
| Publishing Package | Caption/hashtags cho từng nền tảng | TikTok package |

## 5. Core User Journey

1. User tạo Workspace và Project.
2. User khai báo brand guideline, audience, content pillars, ngôn ngữ, video format.
3. User thêm Channel (TikTok/Facebook/YouTube) và profile publish settings.
4. User tạo Character Bible và upload reference images (hoặc không có character).
5. User thêm Product records và product reference assets.
6. User tạo Idea bằng AI/manual hoặc import từ file.
7. User chọn Idea, tạo Script và Storyboard.
8. User review và sửa scene.
9. App tạo prompt packages cho từng scene.
10. User tạo asset qua Static Motion, local generation, manual external tool hoặc API provider nếu đã bật.
11. App gắn asset vào scene và xây timeline draft.
12. User chỉnh sửa timeline hoặc yêu cầu AI đề xuất edit commands.
13. App render MP4.
14. App tạo publishing package theo nền tảng.
15. User tải video + package và tự đăng.

## 6. Functional Requirements

Priority legend: **P0** = bắt buộc MVP; **P1** = sau MVP; **P2** = future.

### 6.1 Workspace / Project / Channel

| ID | Requirement | Priority | Acceptance summary |
|---|---|---:|---|
| PRJ-01 | Tạo, sửa, archive project | P0 | Project có name, description, language, niche, format |
| PRJ-02 | Quản lý channel/platform | P0 | Một project có nhiều channel targets |
| PRJ-03 | Cấu hình brand guideline | P0 | Tone, colors, fonts, CTA, visual style |
| PRJ-04 | Project template | P1 | Clone template và cấu hình mặc định |
| PRJ-05 | Multi-user permission | P2 | Không nằm trong MVP |

### 6.2 Character Bible

| ID | Requirement | Priority | Acceptance summary |
|---|---|---:|---|
| CHAR-01 | Tạo character profile | P0 | Tên, mô tả, identity lock prompt |
| CHAR-02 | Quản lý reference images | P0 | Front/side/3-4/full-body/expression/custom |
| CHAR-03 | Chọn character cho scene | P0 | Scene có thể dùng 0 hoặc 1+ characters |
| CHAR-04 | Identity consistency notes | P0 | Prompt builder đưa identity constraints vào prompt |
| CHAR-05 | Character versions/variants | P1 | Lưu thay đổi identity/profile theo version |

### 6.3 Product & Media Library

| ID | Requirement | Priority | Acceptance summary |
|---|---|---:|---|
| ASSET-01 | Upload media | P0 | Image/video/audio được validate và lưu local |
| ASSET-02 | Asset metadata | P0 | Type, source, tags, mime, dimensions, duration |
| ASSET-03 | Product library | P0 | Tên, URL, mô tả đã xác minh, attributes, links |
| ASSET-04 | Nhiều ảnh cho một product | P0 | Front/back/detail/lifestyle/reference |
| ASSET-05 | Provenance labels | P0 | Real reference / AI illustration / imported / generated |
| ASSET-06 | Search/filter/tag | P1 | Lọc theo loại, product, character, tag |
| ASSET-07 | Cloud storage | P2 | Chỉ khi chuyển sang SaaS |

### 6.4 Idea & Script

| ID | Requirement | Priority | Acceptance summary |
|---|---|---:|---|
| IDEA-01 | Tạo idea thủ công | P0 | Title, hook, pillar, audience, angle |
| IDEA-02 | AI idea generation | P0* | BYOK adapter hoặc prompt export/manual import |
| IDEA-03 | Idea backlog/status | P0 | Draft, shortlisted, selected, archived |
| SCRIPT-01 | Tạo script | P0* | Nội dung có hook, body, CTA, target duration |
| SCRIPT-02 | Chỉnh sửa script | P0 | Lưu version và regenerate có kiểm soát |
| SCRIPT-03 | Script-to-scene outline | P0 | Chia thành scenes có voice/text/visual brief |
| SCRIPT-04 | Content reuse/duplicate detection | P1 | Cảnh báo idea tương tự trong project |

`P0*`: app phải có đường đi không cần API bằng prompt pack/manual input. AI tự động qua API là optional BYOK.

### 6.5 Storyboard & Scene

| ID | Requirement | Priority | Acceptance summary |
|---|---|---:|---|
| SCENE-01 | Tạo scenes từ script | P0 | Scene order, duration, narration, visual description |
| SCENE-02 | Scene-specific prompt | P0 | Image prompt, video prompt, negative constraints |
| SCENE-03 | Scene reference selection | P0 | Chọn character/product/background reference |
| SCENE-04 | Scene status | P0 | draft, ready, generating, review, approved, failed |
| SCENE-05 | Regenerate một scene | P0 | Không làm ảnh hưởng scene khác |
| SCENE-06 | Scene-level notes | P0 | User có thể ghi chú/sửa prompt |

### 6.6 Video Generation & Editing

| ID | Requirement | Priority | Acceptance summary |
|---|---|---:|---|
| VID-01 | Static Motion từ ảnh | P0 | Ken Burns/zoom/pan/crop/transition qua FFmpeg |
| VID-02 | Manual external generation import | P0 | Import MP4 tạo từ Flow/Kling/Runway/etc. |
| VID-03 | Timeline JSON | P0 | Lưu tracks/clips/timing/effects/version |
| VID-04 | Editor lite | P0 | Preview, reorder, trim, split, delete, duration |
| VID-05 | Voice/music/subtitle tracks | P0 | Điều chỉnh timing và volume cơ bản |
| VID-06 | Text overlays | P0 | Text, font, size, color, position, duration |
| VID-07 | FFmpeg export | P0 | MP4 H.264/AAC, 9:16 profile |
| VID-08 | AI video API | P1 | Sau benchmark và explicit budget approval |
| VID-09 | AI editing assistant | P1 | Chuyển natural language thành allowlisted edit commands |
| VID-10 | Keyframe/advanced NLE | P2 | Không nằm trong MVP |

### 6.7 Publishing Package

| ID | Requirement | Priority | Acceptance summary |
|---|---|---:|---|
| PUB-01 | Generate caption | P0* | Theo platform, project tone và nội dung video |
| PUB-02 | Generate hashtags | P0* | Có thể edit; không tự bịa trend stats |
| PUB-03 | YouTube title/description | P0 | Platform-specific fields |
| PUB-04 | Preview per platform | P0 | Xem trước và chỉnh riêng từng bản |
| PUB-05 | Download package | P0 | MP4, thumbnail, captions, metadata |
| PUB-06 | Direct publish | P2 | Cần OAuth/API review, không phải MVP |
| PUB-07 | Schedule/calendars | P2 | Sau khi có publish integration |

## 7. Non-functional Requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-01 | Local-first | App chạy trên máy cá nhân, không cần dịch vụ cloud có phí |
| NFR-02 | Recoverability | Lưu project/timeline trước render; restart không mất dữ liệu |
| NFR-03 | Idempotency | Retry job không tạo asset/charge trùng ngoài ý muốn |
| NFR-04 | Performance | UI thao tác thư viện/timeline không bị block bởi render |
| NFR-05 | Security | API keys không gửi xuống browser/log |
| NFR-06 | Media integrity | Không ghi đè source file; generated file có version |
| NFR-07 | Observability | Job status, logs, render errors, cost ledger |
| NFR-08 | Portability | Export project data + asset manifest; tránh lock-in provider |
| NFR-09 | Accessibility | Keyboard navigation cơ bản, labels và focus states |
| NFR-10 | Reliability | Failed scene không làm mất các scene completed |

## 8. MVP Scope vs Out of Scope

### In scope

- Local single-user app.
- Project/channel/brand/character/product/media management.
- Manual and BYOK-assisted content planning.
- Storyboard and scene-level prompt management.
- Static Motion and manual import from external video tools.
- Timeline editor lite and FFmpeg rendering.
- Captions/hashtags/publishing package.
- Cost ledger for API generation runs (when used).

### Out of scope

- CapCut-level professional NLE.
- Built-in payment/subscription/billing for app users.
- Social network scraping or trend scraping in MVP.
- Auto-publishing to all platforms.
- Team collaboration and role-based access.
- Built-in AI model hosting/GPU infrastructure.
- Guaranteed monetization, affiliate sales or platform eligibility.
- n8n integration in MVP.

## 9. Success Metrics for the Product

Đo khả năng sản xuất và tính kinh tế của app, không dùng view/revenue làm tiêu chí duy nhất của phần mềm.

| Metric | MVP target (initial hypothesis) |
|---|---|
| Complete one end-to-end video | Có thể hoàn tất bằng manual assets + static motion |
| Recreate a render | Timeline version render lại được cùng input |
| Scene regeneration isolation | Regenerate một scene không tác động scenes khác |
| Zero-paid path | Tạo được video không cần paid API |
| Cost visibility | Mọi paid generation đều có estimate/unknown state và ledger |
| Export reliability | MP4 kiểm tra được bằng ffprobe |
| Time saved | Ghi nhận thời gian thủ công vs dùng app ở pilot |
| Content quality | Đánh giá bằng checklist của creator, không tự tuyên bố chất lượng AI |

## 10. Product risks

- AI model thay đổi giá, quota và API capability.
- Ảnh reference không đảm bảo nhân vật/sản phẩm được giữ chính xác khi tạo video.
- Render video có thể sử dụng CPU/GPU và dung lượng lớn.
- Editor custom dễ phình scope.
- API provider có thể yêu cầu URL public hoặc region-specific endpoint.
- Social publish API cần app review và policy compliance.
- Content generation có nguy cơ tạo claim sai về sản phẩm.
