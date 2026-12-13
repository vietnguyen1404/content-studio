# AI Content Studio — Design Pack

> Bộ tài liệu đầu vào để Claude thiết kế và triển khai ứng dụng AI Content Studio.
>
> **Product direction:** Personal Studio, local-first, free-first, project-based, hybrid editing (manual + AI-assisted), BYOK là tùy chọn, xuất bản thủ công trong MVP.

## 1. Đọc tài liệu theo thứ tự

| Thứ tự | File | Mục đích |
|---:|---|---|
| 1 | `00_README_AND_CLAUDE_GUIDE.md` | Bối cảnh, phạm vi, quy tắc làm việc với Claude |
| 2 | `01_PRODUCT_REQUIREMENTS.md` | Product vision, personas, scope và yêu cầu chức năng |
| 3 | `02_HIGH_LEVEL_DESIGN.md` | Kiến trúc hệ thống, công nghệ, module và deployment |
| 4 | `03_DATA_MODEL_AND_API.md` | Data model, trạng thái, API contract, file storage |
| 5 | `04_AI_WORKFLOWS_VIDEO_AND_COST.md` | AI pipeline, video generation, cost optimizer, provider adapter |
| 6 | `05_UI_UX_AND_EDITOR_SPEC.md` | Màn hình, UX flow, timeline editor, AI editing |
| 7 | `06_IMPLEMENTATION_PLAN_ROADMAP.md` | Milestone, thứ tự triển khai, dependency và DoD |
| 8 | `07_TEST_PLAN_AND_ACCEPTANCE_CRITERIA.md` | Test strategy và điều kiện nghiệm thu |
| 9 | `08_ADR_AND_OPEN_DECISIONS.md` | Quyết định kiến trúc đã chốt và các điểm chưa chốt |
| 10 | `09_CLAUDE_BOOTSTRAP_PROMPT.md` | Prompt dùng để giao Claude bắt đầu công việc |

## 2. Tóm tắt sản phẩm

AI Content Studio là ứng dụng desktop-web chạy local trước, giúp một người vận hành nhiều kênh video ngắn tạo nội dung từ ý tưởng đến video hoàn chỉnh và bộ nội dung đăng bài.

Luồng chính:

`Workspace → Channel → Project → Idea → Script → Storyboard/Scenes → Assets → Timeline → Render → Publishing Package`

Mục tiêu là hỗ trợ video faceless, không dùng giọng thật, ưu tiên video dọc 9:16, độ dài mục tiêu 60–90 giây. Use case đầu tiên là AI Fashion Daily Vlog với nhân vật ảo Mia, nhưng data model và UI không được hard-code cho thời trang hoặc một nhân vật cụ thể.

## 3. Các giả định mặc định được dùng trong bộ tài liệu

| Hạng mục | Quyết định mặc định |
|---|---|
| Đối tượng sử dụng | Một người dùng cá nhân (single-owner), không có collaboration trong MVP |
| Deployment | Local-first trên máy cá nhân; không bắt buộc cloud |
| Chi phí | Free-first; không gọi API trả phí nếu chưa có xác nhận rõ ràng |
| AI integration | Manual import/prompt pack trước; BYOK adapter sau |
| AI Video | Không bắt buộc tạo bằng model AI; Static Motion là phương án mặc định |
| Video Editor | Hybrid: chỉnh tay + AI đề xuất/thực thi edit command có kiểm soát |
| Publishing | Xuất file và caption để đăng thủ công trong MVP |
| Ngôn ngữ nội dung | Tiếng Việt là mặc định; hỗ trợ đa ngôn ngữ ở cấp dữ liệu |
| Kênh đầu ra | TikTok, Facebook Reels, YouTube Shorts |
| Video target | 9:16, 1080×1920, 30 fps, 60–90 giây (có thể cấu hình) |
| Giọng đọc | AI TTS hoặc không voice; không yêu cầu giọng thật |
| Automation | Không dùng n8n trong MVP |
| Claude | Không dùng cookie/session hoặc tài khoản Claude Pro làm API của app |

Nếu người dùng chưa xác nhận một quyết định, Claude phải giữ các giả định này và ghi nhận thay đổi bằng ADR, không tự ý mở rộng scope.

## 4. Nguyên tắc sản phẩm không được phá vỡ

1. **Editable project is the source of truth.** File MP4 chỉ là output. Timeline, scene, asset và metadata phải được lưu riêng để có thể chỉnh sửa lại.
2. **Scene is the smallest production unit.** Có thể regenerate hoặc thay asset của một scene mà không tạo lại toàn bộ video.
3. **No surprise cost.** Không phát sinh API call có tính phí nếu người dùng chưa nhìn thấy ước tính/giới hạn chi phí và xác nhận.
4. **Free-first fallback.** Khi không có API key, app vẫn phải chạy được bằng manual mode, imported assets và Static Motion.
5. **Provider-independent.** Không để model/provider cụ thể rò rỉ vào domain model hoặc UI business logic.
6. **Human approval gates.** Người dùng duyệt idea/script/storyboard và paid generation trước các bước có chi phí hoặc ảnh hưởng lớn.
7. **Product truthfulness.** Ảnh sản phẩm thật, ảnh AI minh họa và asset do người dùng upload phải được phân biệt về provenance.
8. **No fake experience.** Không viết caption/script khẳng định nhân vật AI đã mua, mặc hoặc trải nghiệm sản phẩm thật nếu không có căn cứ.
9. **No platform scraping.** Không tự động scrape nền tảng, không giả lập đăng bài bằng cookie/browser automation.
10. **Keep the MVP small.** Không xây CapCut đầy đủ; chỉ làm editor đủ để hoàn thiện video ngắn.

## 5. Definition of MVP

MVP được xem là đạt khi người dùng có thể:

1. Tạo project và cấu hình kênh/brand.
2. Quản lý nhân vật, sản phẩm, ảnh reference và media assets.
3. Tạo hoặc nhập ý tưởng, kịch bản và storyboard.
4. Chia video thành các scene độc lập.
5. Tạo prompt cho image/video/voice, hoặc import asset đã tạo từ công cụ bên ngoài.
6. Tạo video từ ảnh tĩnh với Static Motion mà không cần API trả phí.
7. Dựng/sửa video trên timeline editor lite.
8. Render MP4 bằng FFmpeg.
9. Tạo caption, hashtag, title/description theo từng nền tảng hoặc nhập thủ công.
10. Xuất publishing package để đăng thủ công.
11. Lưu project, timeline versions, render history và chi phí generation.

MVP **không** cần AI video API chạy tự động, cloud rendering, auto-publishing, realtime collaboration hoặc các tính năng NLE nâng cao.

## 6. Hướng dẫn Claude khi triển khai

- Đọc toàn bộ bộ tài liệu trước khi code.
- Bắt đầu bằng việc trả lại một Implementation Plan chi tiết, chỉ ra điểm mâu thuẫn hoặc thiếu thông tin.
- Không tự ý thay đổi các quyết định trong `08_ADR_AND_OPEN_DECISIONS.md`.
- Triển khai đúng thứ tự milestone trong `06_IMPLEMENTATION_PLAN_ROADMAP.md`.
- Mỗi milestone phải có test và Definition of Done.
- Không thêm provider trả phí, không gọi API có chi phí, không tạo subscription hoặc deploy dịch vụ tính phí nếu chưa được chủ dự án xác nhận.
- Mặc định chạy offline/local và dùng mock/manual provider.
- Không commit API keys, tokens, cookies, private URLs hoặc dữ liệu cá nhân.
- Không dùng account session/credential của Claude Pro. Nếu cần LLM tự động, dùng provider API độc lập do người dùng cấu hình.
- Nếu phát hiện cần thêm dependency, giải thích lý do và lựa chọn thay thế trước khi thêm dependency lớn.
- Cập nhật docs khi thay đổi schema, API, workflow hoặc ADR.
- Không triển khai nhiều milestone cùng lúc nếu milestone trước chưa pass DoD.

## 7. Thuật ngữ

| Thuật ngữ | Ý nghĩa |
|---|---|
| Workspace | Vùng làm việc của người dùng |
| Channel | Một kênh/nền tảng nội dung, ví dụ TikTok Mia |
| Project | Một hệ thống nội dung có brand, audience, character, product library |
| Idea | Ý tưởng video trước khi được sản xuất |
| Video | Một đơn vị nội dung có script, scenes, timeline và output |
| Scene | Phân cảnh độc lập trong video |
| Asset | File ảnh/video/audio/font/subtitle được lưu và tái sử dụng |
| Timeline | Bản dựng có thể chỉnh sửa, gồm tracks và clips |
| Render | Quá trình xuất timeline thành file video |
| Provider | Nhà cung cấp LLM, image, video hoặc TTS |
| BYOK | Bring Your Own Key — người dùng tự cung cấp API key |
| Static Motion | Tạo chuyển động từ ảnh tĩnh bằng kỹ thuật xử lý media, không gọi AI video model |
| Generation Run | Một lần gọi model/provider, có input, status, output và cost record |
