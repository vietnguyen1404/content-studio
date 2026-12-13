# 10 — Review chuyên gia và kế hoạch xây dựng

> Ngày lập: 2026-12-08. Trạng thái: **chủ dự án đã duyệt C1–C9 ngày 2026-12-08; S0 qua (mục 11); M1 xong (mục 13); kịch bản, nhân vật, sản phẩm đã làm, chờ chủ dự án thử với key Gemini thật (mục 14)**.
> Các quyết định đã duyệt được ghi thành ADR-008 đến ADR-016 trong `08_ADR_AND_OPEN_DECISIONS`. Mục 8 liệt kê những điểm còn chờ chốt.
> Mục 12 (tự động hóa, giọng đọc, nhạc) thay thế những chỗ nói về "copy/dán lệnh" và "file giọng đọc" ở các mục 2–7.

Yêu cầu bổ sung của chủ dự án so với design pack: **giao diện trực quan, dễ dùng cả với người không biết về công nghệ.**

## 1. Kết luận

1. **Về kỹ thuật: xây được.** Rủi ro nằm ở render FFmpeg, preview và editor, không nằm ở phần quản lý dữ liệu. Docs hiện dồn công vào phần ít rủi ro và để render tới milestone thứ năm.
2. **Về business: mô hình mặc định trong docs có rủi ro lớn chưa được xử lý.** Theo nguồn thứ cấp, TikTok Shop cấm video gắn giỏ chỉ gồm ảnh tĩnh. Nếu đúng, "Static Motion mặc định" không dùng được cho kênh bán hàng chính. Điểm này chưa được xác nhận từ văn bản gốc của TikTok Shop Việt Nam.
3. **Về vận hành: làm đúng theo docs thì chậm hơn CapCut + chatbot.** Thiếu giọng đọc, phụ đề tự chạy theo giọng và nhiều ảnh cho một cảnh; prompt phải copy/dán theo từng cảnh.
4. **Kế hoạch đề xuất:** cắt khoảng một nửa phạm vi, đảo thứ tự để có "ảnh/clip → MP4" trong hai tuần đầu, thay timeline đa track bằng danh sách cảnh, và coi clip sản phẩm thật là thành phần chính của video.

## 2. Kết quả review

Ba review độc lập: business/kiếm tiền, vận hành sản xuất, kỹ thuật và phạm vi. Cột "Độ chắc" ghi theo chính người review: **Nguồn gốc** = đọc tài liệu chính thức; **Thứ cấp** = qua bài viết của bên thứ ba; **Kinh nghiệm** = nhận định, chưa đo.

### 2.1 Điểm cả ba cùng nêu

| Vấn đề | Đề xuất | Độ chắc |
|---|---|---|
| Timeline editor đa track là phần tốn công nhất và cũng khó dùng nhất với người không rành tech | Thay bằng danh sách cảnh kéo-thả; giữ timeline JSON bên dưới | Kinh nghiệm |
| Hạ tầng kiểu SaaS cho app một người dùng: workspace nhiều tầng, sổ chi phí, provider registry, lease, idempotency | Hoãn tới khi có API trả phí đầu tiên | Đọc docs |
| Video đầu tiên chỉ ra ở M4, gói đăng ở M6 | Đưa render lên đầu | Đọc docs |
| Cài đặt đòi Node, FFmpeg trên PATH, hai process, biến môi trường | Một file bấm đúp, FFmpeg đóng kèm, không có cấu hình bắt buộc | Đọc docs |

### 2.2 Business

| Vấn đề | Vì sao quan trọng | Độ chắc |
|---|---|---|
| Video gắn giỏ chỉ có ảnh tĩnh bị TikTok Shop cấm | Mặc định của docs (D-005) có thể làm mất quyền affiliate | Thứ cấp (ppc.land cho bản US, blog GHN cho bản VN). **Chưa đọc được văn bản gốc VN** |
| Nhân vật AI "mặc" sản phẩm bằng ảnh AI là trình bày sai sản phẩm | Thời trang bán bằng chất vải và form thật; docs nguyên tắc 8 cũng cấm nói Mia đã mặc | Thứ cấp + suy luận |
| YouTube và Facebook hạ phân phối, tắt kiếm tiền với nội dung lặp template | Hai nền tảng này nên là kênh phụ | Thứ cấp (TechCrunch 07/2026, Meta 03/2026) |
| Nhãn nội dung AI là bắt buộc, không chỉ là lời nhắc | Cần bước kiểm tra trước khi xuất | Thứ cấp |
| Video bán hàng 60–90 giây quá dài | Người review cho rằng 15–35 giây hợp hơn | Kinh nghiệm, chưa kiểm chứng |
| Không có vòng đo doanh thu | Không biết hook hay sản phẩm nào ra tiền | Đọc docs |
| Rủi ro nằm ở thị trường chứ không ở phần mềm | Nên làm tay 10–20 video trước khi đầu tư lớn | Nhận định của người review |

### 2.3 Vận hành

| Vấn đề | Đề xuất | Độ chắc |
|---|---|---|
| Prompt pack tách theo cảnh, khoảng 9 lượt copy/dán cho 5 cảnh | Một lệnh cho mỗi video, trả về kịch bản + cảnh + prompt ảnh + caption; ô dán chịu lỗi định dạng | Đọc docs + kinh nghiệm |
| Không có giọng đọc ở đường miễn phí | Xem quyết định Q3 | Đã tra cứu, giấy phép chưa rõ |
| Phụ đề chỉ nhập tay | Kịch bản đã có sẵn câu chữ; chia thời gian theo độ dài audio | Kinh nghiệm |
| Mỗi cảnh chỉ một ảnh, 12–18 giây mỗi ảnh | Cảnh chứa nhiều ảnh/clip; kéo cả lô, tự chia thời lượng | Đọc docs + kinh nghiệm |
| Không có mẫu kênh | Mẫu gồm nhạc, kiểu phụ đề, CTA; nút nhân bản video | Đọc docs |
| 9 cổng duyệt | Còn 2: duyệt kịch bản, xem thử trước khi xuất | Đọc docs |

Người review ước một video mất 60–90 phút theo docs và 15–25 phút theo luồng rút gọn. Hai con số này là phỏng đoán, chưa bấm giờ.

### 2.4 Kỹ thuật

| Vấn đề | Đề xuất | Độ chắc |
|---|---|---|
| Bộ lọc zoompan của FFmpeg rung và chậm ở 1080×1920 | Thử nghiệm trước khi dựng app; render từng cảnh thành clip trung gian | Nguồn gốc (FFmpeg trac #4298) |
| Preview trong trình duyệt lệch so với bản render | Preview phát chính clip trung gian đã render của cảnh | Suy luận, cần thử |
| Chữ tiếng Việt có dấu bị cắt hoặc ra ô vuông | Kèm sẵn 3–4 font đã thử, chuẩn hóa Unicode NFC | Kinh nghiệm |
| Crossfade cần chồng clip, trái với quy tắc "không overlap" | MVP chỉ cắt thẳng và fade | Đọc docs |
| Clip import có codec lạ (HEVC, tốc độ khung hình thay đổi) | Tạo bản H.264 chuẩn ngay lúc import | Kinh nghiệm |
| Phạm vi đầy đủ như docs | Ước 12–16 tuần thay vì 6–10; cắt phạm vi thì 6–8 tuần | Kinh nghiệm, không phải cam kết |

## 3. Thay đổi đề xuất so với docs (cần duyệt)

| # | Docs hiện tại | Đề xuất | Ảnh hưởng |
|---|---|---|---|
| C1 | Thứ tự M0→M8, render ở M4 | Render trước, quản lý nội dung sau (mục 7) | `06`, quy tắc "đúng thứ tự milestone" trong `00` |
| C2 | Timeline editor 5 track, split, version bất biến | Danh sách cảnh; một bản nháp tự lưu + ảnh chụp khi xuất video | VID-04, D-008, `05` mục 10 |
| C3 | Static Motion là mặc định cho mọi cảnh (D-005) | Vẫn hỗ trợ, nhưng video có sản phẩm cần ít nhất một clip thật; thiếu thì cảnh báo trước khi xuất | D-005 |
| C4 | Mỗi cảnh một asset | Mỗi cảnh một danh sách ảnh/clip có thứ tự | `03` bảng scene |
| C5 | Prompt pack theo từng cảnh | Một "Lệnh cho AI" cho mỗi video | `03` API, `04` mục 10 |
| C6 | 16 bảng | 10 bảng (mục 5) | `03` |
| C7 | FFmpeg cài trên PATH, chạy hai lệnh | FFmpeg đóng kèm qua npm, một file khởi động | `02` mục 6 |
| C8 | 8 mục điều hướng, wizard 7 bước, thuật ngữ tiếng Anh | 4 mục, tạo kênh 1 bước, giao diện tiếng Việt (mục 4) | `05` |
| C9 | Cost ledger, provider registry, AI edit assistant trong lộ trình chính | Hoãn sau MVP | M7 |

Giữ nguyên: local-first, một người dùng, free-first, không scraping, không tự đăng bài, không dùng phiên đăng nhập Claude, timeline JSON là nguồn chỉnh sửa, cảnh là đơn vị thay thế nhỏ nhất, không hard-code Mia (Mia là dữ liệu mẫu).

## 4. UX cho người không rành công nghệ

### 4.1 Nguyên tắc

1. **Toàn bộ giao diện bằng tiếng Việt, không có thuật ngữ kỹ thuật.** Không hiện các từ provider, BYOK, render, timeline, codec, ffprobe.
2. **Mỗi màn hình một nút chính.** Người dùng luôn biết bước tiếp theo là gì.
3. **Không có cài đặt bắt buộc.** Mọi thứ có mặc định dùng được; phần tùy chỉnh nằm trong mục "Nâng cao" đang thu gọn.
4. **Kéo-thả cả lô.** Thả một thư mục ảnh vào là app tự xếp vào cảnh.
5. **Tự lưu và Hoàn tác.** Không có nút Lưu; không thao tác nào làm mất việc đã làm.
6. **Lỗi nói bằng lời thường và kèm cách xử lý.** Ví dụ: "Clip này không đọc được. Hãy thử xuất lại ở dạng MP4."
7. **Lần mở đầu có sẵn kênh mẫu** để bấm thử trước khi tạo kênh thật.
8. **Việc chạy lâu có thanh tiến độ và nút Dừng.**

### 4.2 Màn hình

Điều hướng 4 mục: **Trang chủ · Video · Thư viện · Cài đặt**. Kênh đang làm việc chọn ở góc trên.

Làm một video đi qua 4 bước trên cùng một màn hình:

```text
① Nội dung          ② Cảnh               ③ Xem thử            ④ Đăng bài
Gõ chủ đề           Kéo ảnh/clip vào     Xem video            Copy caption
Copy lệnh cho AI    Sửa chữ, đổi thứ tự  Sửa nhanh            từng nền tảng
Dán kết quả         Thêm giọng, nhạc     Bấm "Xuất video"     Mở thư mục video
```

### 4.3 Tên hiển thị

| Trong docs | Hiển thị |
|---|---|
| Workspace | Ẩn |
| Project + Channel | Kênh (nền tảng là ô tick) |
| Idea | Ý tưởng (Chờ làm / Đang làm / Xong) |
| Scene | Cảnh |
| Asset / Media Library | Thư viện |
| Character Bible / identity lock prompt | Nhân vật / Mô tả cố định |
| Provenance | Nhãn "Ảnh thật" / "Ảnh AI" |
| Prompt pack | Lệnh cho AI |
| Static Motion / Manual Import | Ảnh động nhẹ / Clip tự thêm |
| Timeline version | Lịch sử |
| Render / Publishing Package | Xuất video / Bộ đăng bài |

### 4.4 Tiêu chí nghiệm thu UX

Một người không làm kỹ thuật, không đọc hướng dẫn, tự làm xong video đầu tiên từ một thư mục ảnh và không phải hỏi ai. Ghi lại thời gian và những chỗ họ dừng lại. Kiểm tra này chạy ở cuối M1 và M2, không để tới cuối dự án.

## 5. Phạm vi MVP rút gọn

### Giữ

- Kênh (thông tin thương hiệu, nền tảng, mẫu kênh: nhạc, kiểu phụ đề, CTA).
- Thư viện: nhân vật, sản phẩm (kèm link affiliate theo nền tảng, claim được phép), ảnh và clip có nhãn Ảnh thật / Ảnh AI.
- Ý tưởng, kịch bản, cảnh.
- "Lệnh cho AI" và ô dán kết quả.
- Ảnh động nhẹ, import clip ngoài, chữ trên màn hình, phụ đề, giọng đọc và nhạc dạng file.
- Xem thử, danh sách cảnh, xuất MP4 1080×1920.
- Bộ đăng bài cho TikTok, Facebook Reels, YouTube Shorts; kiểm tra trước khi xuất.

### Hoãn (thêm khi có nhu cầu thật)

| Hạng mục | Thêm khi |
|---|---|
| Sổ chi phí, ngân sách, provider registry, mã hóa API key | Có API trả phí đầu tiên |
| AI edit assistant, gọi LLM trực tiếp | Sau MVP, cần duyệt chi phí |
| Timeline đa track, split, keyframe | Danh sách cảnh không còn đủ |
| Bộ cài Electron, ký ứng dụng | Phát app cho người ngoài |
| Backup/restore có giao diện | Sao chép thư mục dữ liệu không còn đủ |
| Nhật ký đăng và số liệu doanh thu trong app | Google Sheet không còn đủ |
| Lịch đăng, phát hiện ý tưởng trùng | Sau MVP |

### Dữ liệu: 10 bảng

`project`, `character`, `product`, `asset`, `idea`, `video`, `scene`, `render`, `job`, `publishing_package`.

- `workspace`, `channel`, `project_channel` gộp thành cột `platforms` trên `project`.
- `script_version` gộp thành các cột kịch bản trên `video`.
- `timeline_version` thay bằng bản nháp trên `video` và ảnh chụp timeline trên `render`.
- `generation_run`, `cost_ledger` hoãn.
- `scene` có danh sách ảnh/clip theo thứ tự thay cho một `selected_asset_id`.

Mọi bảng hoãn đều thêm lại được bằng migration, không khóa đường nâng cấp.

## 6. Kiến trúc và stack

Giữ theo `02`: Next.js App Router, TypeScript, Tailwind + shadcn/ui, Zod, Drizzle + SQLite, FFmpeg, Vitest. Thay đổi:

- FFmpeg và ffprobe đóng kèm qua gói npm; một hàm duy nhất trả về đường dẫn binary. Cần kiểm tra trong S0 rằng bản đóng kèm có đủ bộ lọc cần dùng.
- Một lệnh khởi động bật cả web lẫn worker rồi mở trình duyệt; bọc thành file bấm đúp.
- Worker chạy một job mỗi lần. Khi khởi động, job còn dở được đánh dấu lỗi để người dùng chạy lại.
- Thao tác dữ liệu dùng Server Actions; route riêng chỉ cho upload, phát media và trạng thái job.
- Giữ các điểm an toàn: chỉ lắng nghe 127.0.0.1, kiểm tra Origin, chặn path traversal, gọi FFmpeg bằng mảng tham số, kiểm tra loại file khi upload.
- Playwright hoãn tới M5. Mỗi milestone có test Vitest cho logic và một test render thật.

Giới hạn đã biết: file bấm đúp vẫn cần máy có Node. Đủ cho chủ dự án và người được cài hộ; phát rộng thì cần bộ cài Electron (ước 1–2 tuần, theo người review).

## 7. Lộ trình

Thời gian là ước lượng của người review cho một dev làm cùng trợ lý AI, không phải cam kết.

| Mốc | Mục tiêu | Ước lượng |
|---|---|---|
| S0 | Thử nghiệm FFmpeg ngoài app | 2–4 ngày |
| M1 | Ảnh/clip → MP4 trong app | 1–1,5 tuần |
| M2 | Xem thử, danh sách cảnh, chữ, âm thanh | 1,5–2 tuần |
| M3 | Lệnh cho AI, nhân vật, sản phẩm | 1 tuần |
| M4 | Ý tưởng và Bộ đăng bài | 1 tuần |
| M5 | Hoàn thiện và thử với người dùng thật | 1 tuần |

### S0 — Thử nghiệm FFmpeg

Một script: 5 ảnh + 1 clip + 1 file giọng + chữ tiếng Việt có dấu → MP4.

Điều kiện qua:
- MP4 1080×1920, 30 fps, H.264/AAC, kiểm bằng ffprobe.
- Chuyển động zoom/pan không rung khi xem bằng mắt.
- Các chữ "ế", "ậ", "ữ" hiển thị đủ dấu.
- Ghi lại thời gian render trên máy chủ dự án.
- Chốt cách vẽ chữ và cách làm zoom. Nếu FFmpeg không đạt, viết ADR đề xuất Remotion và dừng lại chờ duyệt.

### M1 — Ảnh/clip thành video

- Khung app, SQLite, thư mục dữ liệu mặc định, file khởi động.
- Tạo kênh trong một bước; có kênh mẫu.
- Tạo video, thả cả lô ảnh/clip, app tự chia cảnh.
- Clip import được chuyển về H.264 chuẩn.
- Chọn kiểu chuyển động theo cảnh; xuất MP4 qua worker, có tiến độ và nút Dừng.

Điều kiện qua: bấm đúp → thả thư mục ảnh → tải được MP4 hợp lệ; chạy kiểm tra UX mục 4.4; lint, typecheck, test đều qua.

### M2 — Xem thử và chỉnh sửa

- Xem thử bằng clip trung gian của từng cảnh.
- Danh sách cảnh: kéo đổi thứ tự, đổi thời lượng, thay ảnh, cắt đầu/cuối clip, xóa.
- Chữ trên màn hình theo cảnh; 3–4 kiểu phụ đề dựng sẵn.
- Thêm file giọng đọc và nhạc; nhạc tự nhỏ lại khi có giọng.
- Phụ đề tự chia thời gian theo câu trong kịch bản.
- Hoàn tác, tự lưu, lịch sử các lần xuất.
- Mẫu kênh và nút nhân bản video.

Điều kiện qua: sửa xong tải lại trang không mất; video xuất ra khớp bản xem thử; lần xuất đang chạy không bị ảnh hưởng khi sửa tiếp.

### M3 — Lệnh cho AI và thư viện

- Nhân vật (mô tả cố định, ảnh gốc), sản phẩm (thông tin đã xác minh, claim, link).
- Một lệnh cho mỗi video gồm kịch bản, cảnh, prompt ảnh, 3 biến thể hook, caption.
- Ô dán chịu lỗi: bỏ rào code, chữ thừa, dấu phẩy cuối; báo chỗ sai bằng lời thường.
- Xem ảnh mới cạnh ảnh gốc của nhân vật khi thêm vào.

Điều kiện qua: từ chủ đề tới danh sách cảnh có đủ chữ bằng một lượt copy/dán; lệnh không chứa claim nằm ngoài danh sách được phép.

### M4 — Ý tưởng và Bộ đăng bài

- Danh sách ý tưởng ba trạng thái.
- Caption, hashtag, tiêu đề riêng cho từng nền tảng; nút copy từng phần.
- Kiểm tra trước khi xuất: nhãn nội dung AI, công khai nội dung thương mại, có clip sản phẩm thật, claim đã xác minh. Thiếu thì cảnh báo, người dùng vẫn có thể bỏ qua.
- Xuất thư mục: video, ảnh bìa, phụ đề SRT, caption.

Điều kiện qua: chạy trọn kịch bản nghiệm thu ở `07` mục 3 với các điều chỉnh của tài liệu này.

### M5 — Hoàn thiện

- Thử với 2–3 người không làm kỹ thuật, sửa những chỗ họ vướng.
- Thông báo lỗi, trạng thái trống, bàn phím và nhãn trợ năng.
- Dọn file tạm, hiển thị dung lượng đã dùng.
- Một test Playwright cho luồng chính; hướng dẫn cài đặt.

## 8. Quyết định

### Đã chốt (chủ dự án, 2026-12-08)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Xác nhận quy định ảnh tĩnh của TikTok Shop VN và làm thử vài video bằng tay? | Có. Chủ dự án làm song song với S0 và M1; chốt trước khi vào M2 |
| Q2 | Mức độ tự động | Tự động mọi khâu có thể; chỉ làm tay những khâu không tự động được |
| Q3 | Giọng đọc | Không import file. MVP là video + chữ + nhạc, không có giọng. Giọng đọc tự động là tùy chọn về sau (mục 12.2) |
| Q4 | Độ dài video mặc định | 20–35 giây |
| Q5 | Thay đổi C1–C9 | Duyệt cả 9 |

### Chốt thêm (chủ dự án, 2026-12-11)

| # | Câu hỏi | Quyết định |
|---|---|---|
| S0 | Chuyển động trong video thử có mượt không? | Mượt. S0 qua |
| Q6 | Dùng Gemini API bậc miễn phí để tự viết nội dung? | Đồng ý về hướng, nhưng **làm sau**. Ưu tiên bây giờ là ra video |
| Q7 | Nhạc nền ghép trong app hay thêm lúc đăng? | Hỗ trợ cả hai, chọn theo từng video |
| Q8 | Ảnh nhân vật | Làm tay; chủ dự án dùng công cụ ngoài như Google Flow rồi thả ảnh vào app. App không tự điều khiển Flow (nguyên tắc 9 ở `00`). Điều khoản thương mại của ảnh tạo bằng Flow chưa kiểm chứng |
| Q9 | Phân phối | Ai clone repo về cũng dùng được: macOS và Windows. Cập nhật cùng ngày: chủ dự án là dev nên bỏ file bấm đúp; chạy bằng `pnpm dev` |

## 9. Điều chưa kiểm chứng

- Văn bản gốc của TikTok Shop VN về video ảnh tĩnh và nhân vật ảo.
- Ngưỡng điều kiện affiliate và mức hoa hồng thời trang tại VN.
- Thời gian làm một video theo từng luồng.
- Bản FFmpeg đóng kèm qua npm có đủ bộ lọc vẽ chữ hay không.
- Giấy phép thương mại của các giọng đọc tiếng Việt miễn phí (Piper, VieNeu-TTS) và điều khoản của edge-tts.
- Gói `ffmpeg-static` dùng giấy phép GPL-3.0; cần xem lại nếu phát hành app cho người khác.
- Các ước lượng thời gian phát triển.

## 10. Lỗi trong docs cần sửa khi duyệt

- Ba file `07`, `08`, `09` có đuôi ` (1)` nên link trong `INDEX.md` và `00` bị gãy.
- Phụ đề có track và file SRT nhưng timeline JSON chưa có kiểu track hay cấu trúc câu phụ đề.
- Giọng đọc AI: `00` và `01` nói có, `08` hoãn tới M7, không có mã yêu cầu.
- Trạng thái ý tưởng khác nhau giữa `01`, `03`, `05`; trạng thái cảnh `review` và `needs_review`.
- Các trường dùng mà chưa định nghĩa: `stage`, `workflowId`, `renderId`, `renderProfile`, entity RENDER_JOB.
- "Version bất biến" đi cùng "cập nhật bản nháp".
- Ghi chú cảnh (SCENE-06, P0) chưa có cột lưu.
- M3 cần trạng thái job trước khi worker xuất hiện ở M4; thumbnail ở M1 đã cần FFmpeg.
- AI edit assistant: P1 ở `01`, "MVP/P1" ở `04`.
- Thời gian dùng lẫn mili giây và frame, chưa có quy tắc làm tròn.

## 11. Kết quả S0 (2026-12-08)

Chạy lại bằng `pnpm spike:s0`; mã ở `spike/s0/spike.mjs`, kết quả ở `spike/s0/out/` (không đưa vào git). Máy thử: Apple M2, 16 GB RAM.

| Điều kiện qua | Kết quả |
|---|---|
| MP4 1080×1920, 30 fps, H.264/AAC, đủ số frame, đúng thời lượng | Đạt, kiểm bằng ffprobe và giải mã toàn bộ file |
| Chuyển động không rung | Đạt theo số đo (bảng dưới). **Chưa ai xem bằng mắt**: chủ dự án cần mở `final_perspective.mp4` và `final_zoompan4.mp4` để xác nhận |
| Chữ tiếng Việt đủ dấu | Đạt với ASS/libass, kể cả chữ hoa dấu chồng (Ế Ậ Ữ Ỗ Ợ Ặ Ễ Ỵ); đã xem ảnh xuất ra |
| Thời gian render | Video 27 giây (5 ảnh + 1 clip + nhạc + chữ) render trong khoảng 18 giây |

Đo độ rung: theo dõi tâm một ô trắng qua 150 frame, lấy sai lệch lớn nhất so với đường thẳng lý tưởng.

| Cách làm chuyển động | Rung khi zoom (px) | Rung khi pan (px) | Thời gian render video 27 giây |
|---|---|---|---|
| `zoompan`, không phóng to trước | 0,59 | 0,55 | chưa đo |
| `zoompan`, phóng to 2 lần | 0,30 | 0,31 | chưa đo |
| `zoompan`, phóng to 4 lần | 0,18 | 0,15 | 11,4 giây |
| `perspective` | 0,05 | 0,04 | 17,9 giây |

Quyết định kỹ thuật:

- **Chuyển động:** dùng bộ lọc `perspective`. Mượt hơn `zoompan` khoảng 3 lần và vẫn render nhanh hơn thời lượng video. Không cần Remotion.
- **Chữ:** dùng ASS qua libass, chuẩn hóa NFC trước khi ghi. `drawtext` bị loại vì không tự xuống dòng (chữ tràn khỏi khung) và hiển thị sai chuỗi NFD.
- **FFmpeg đóng kèm:** `ffmpeg-static` 5.3.0 (FFmpeg 6.0, arm64, có libass và libfreetype). FFmpeg cài qua Homebrew trên máy này không có libass và drawtext, nên app không được dựa vào FFmpeg của hệ thống.
- **ffprobe:** `@ffprobe-installer/ffprobe` 2.1.2 (arm64, bản 4.4.1). Gói `ffprobe-static` chỉ có bản x86_64 cho macOS nên không dùng.
- **Đường dẫn:** chạy FFmpeg với thư mục làm việc là thư mục của job và dùng đường dẫn tương đối, để không phải escape đường dẫn trong chuỗi bộ lọc.
- **Trình quản lý gói:** pnpm. Lệnh `npm` bị chặn trên máy chủ dự án; mọi chỗ docs ghi `npm run` đọc là `pnpm`.
- **Clip khó:** clip HEVC 720×1280, 25 fps được chuẩn hóa về H.264 1080×1920, 30 fps trong 0,5 giây.

Giới hạn của lần thử: ảnh đầu vào là hình mẫu do FFmpeg tạo, không phải ảnh chụp; chỉ chạy trên macOS arm64, chưa chạy Windows; font mới có Be Vietnam Pro Bold.

## 12. Tự động hóa, giọng đọc, nhạc (tra cứu 2026-12-08)

### 12.1 Khâu nào tự động được mà không tốn tiền

| Khâu | Tự động miễn phí? | Cách làm | Độ chắc |
|---|---|---|---|
| Ý tưởng, kịch bản, chia cảnh, chữ trên màn hình, caption, hashtag | Được | Gemini API bậc miễn phí: dùng được ở Việt Nam, trả JSON theo schema. Hạn mức theo phút và theo ngày không công bố, chỉ xem được sau khi đăng nhập. Dự phòng: Ollama chạy local (tải khoảng 8 GB) | Nguồn gốc (trang giá và điều khoản của Google) |
| Xếp ảnh/clip vào cảnh, chọn chuyển động, chia thời lượng, phụ đề, render | Được | Logic trong app, không cần AI | Đã chạy ở S0 |
| Ảnh nhân vật ảo | Chưa đáng tin | API Gemini không có ảnh ở bậc miễn phí. Hai đường còn lại (Cloudflare FLUX.2 klein 4B, chạy local) đều chưa xác minh được hạn mức hoặc tốc độ trên M2 16 GB | Nguồn gốc cho phần loại trừ; phần còn lại chưa xác minh |
| Clip sản phẩm thật | Không | Người dùng tự cung cấp | — |
| Đăng bài | Không | Làm tay (D-009) | — |

Luồng một video sau khi tự động hóa:

1. Người dùng chọn sản phẩm hoặc gõ chủ đề, thả ảnh và clip vào.
2. App tự viết kịch bản, chia cảnh, xếp ảnh/clip, đặt chữ, chọn chuyển động và dựng bản xem thử.
3. Người dùng xem thử, sửa nếu cần, bấm "Xuất video".
4. Người dùng copy caption và đăng.

Thiết lập một lần: tạo API key Gemini và dán vào app (3 bước). Chưa có key thì app vẫn chạy bằng "Lệnh cho AI" copy/dán.

### 12.2 Giọng đọc tiếng Việt miễn phí

| Phương án | Kết luận | Lý do |
|---|---|---|
| `sherpa-onnx-node` + giọng Piper `vi_VN-vais1000-medium` | Sạch giấy phép, đóng gói được | Code Apache-2.0, dữ liệu CC BY 4.0 (phải ghi công). Chạy offline trong Node, không cần Python, model 22–67 MB. Một giọng nữ miền Bắc; từ ngoài từ điển như tên thương hiệu tiếng Anh bị bỏ qua |
| Supertonic 3 (cùng runtime) | Dự phòng | Giấy phép OpenRAIL-M buộc ghi rõ nội dung do máy tạo |
| VieNeu-TTS v3 | Chỉ khi chịu đóng gói Python | Apache-2.0 theo tác giả; dữ liệu huấn luyện không công bố |
| edge-tts, gTTS | Không dùng | Gọi endpoint không chính thức |
| Giọng `say` của macOS | Không dùng | Điều khoản macOS chỉ cho dùng cá nhân, phi thương mại |
| F5-TTS tiếng Việt, viXTTS, MMS-TTS | Không dùng | Giấy phép phi thương mại |

Chưa có đánh giá độc lập nào về chất lượng tiếng Việt của các giọng trên. Phải nghe thử bằng kịch bản thật (giá tiền, phần trăm, tên thương hiệu) trước khi quyết. MVP không có giọng đọc theo Q3.

### 12.3 Nhạc nền

- TikTok: tài khoản kinh doanh không được dùng thư viện nhạc chung cho mục đích thương mại; chỉ được dùng Commercial Music Library, và nhạc đó không được mang ra ngoài TikTok. TikTok có thể tắt tiếng hoặc gỡ video.
- Facebook: dùng nhạc cho mục đích thương mại khi không có giấy phép có thể bị chặn, tắt tiếng hoặc gỡ.
- Pixabay cấm phân phối lại và tải hàng loạt, nên không đóng kèm app được.
- Nhạc CC0 hoặc CC BY đóng kèm được, nhưng hệ thống nhận diện của nền tảng vẫn có thể tắt tiếng.

Hệ quả: app hỗ trợ ghép nhạc (S0 đã chạy), nhưng với video bán hàng trên TikTok thì cách ít rủi ro nhất là xuất không nhạc và thêm nhạc từ thư viện thương mại của TikTok lúc đăng. Xem Q7.

### 12.4 Thay đổi lộ trình

- M1: thêm chữ và nhạc vào ngay milestone đầu, vì S0 đã có sẵn.
- M2: bỏ file giọng đọc. Thời lượng cảnh chia theo độ dài chữ thay vì theo giọng.
- M3: gọi Gemini trực tiếp nếu Q6 được duyệt; "Lệnh cho AI" là đường dự phòng. Không lưu key ra đĩa khi chưa có mã hóa: đọc từ biến môi trường hoặc hỏi lại mỗi lần mở app, chốt cách làm ở đầu M3.
- Sau M4: thử giọng đọc (12.2) và thử tự tạo ảnh (12.1) trên máy thật.

## 13. Kết quả M1 (2026-12-11)

### Đã làm

- Mở app bằng file bấm đúp (`Mo app.command` cho macOS, `Mo app.bat` cho Windows): tự cài thư viện, tự dựng lại khi mã đổi, mở trình duyệt.
- Kênh mẫu "Mia Daily Style" có sẵn khi mở lần đầu; tạo kênh mới trong một bước.
- Tạo video; kéo thả ảnh, clip hoặc cả thư mục. App xếp theo tên tệp, chia thời lượng cho đủ khoảng 28 giây, xoay vòng 4 kiểu chuyển động, chọn "giữ trọn ảnh, nền mờ" cho ảnh ngang. Tệp nhạc thả vào thành nhạc nền.
- Mỗi cảnh: thời lượng, chuyển động, cách đặt vào khung, chữ trên màn hình, xóa. Tự lưu.
- Nhạc nền tùy chọn, có âm lượng; không chọn thì video không có tiếng.
- Xuất video có tiến độ và nút Dừng; xem lại và tải về với tên tiếng Việt; giữ các lần xuất trước.
- Clip được chuyển về H.264 30 fps ngay lúc thêm; ảnh xoay theo EXIF; ảnh HEIC và tệp giả bị từ chối bằng lời thường.
- Chỉ phục vụ chính máy này: chặn yêu cầu từ trang web khác (Origin) và tên miền lạ (Host).

### Kiểm tra

| Kiểm tra | Kết quả |
|---|---|
| `pnpm lint`, `pnpm typecheck`, `pnpm test` (16 test, có chạy FFmpeg thật) | Qua |
| Thử trọn luồng qua HTTP trên bản build: kênh mẫu → tạo video → thêm 4 ảnh/clip + nhạc → xuất → tải về → ffprobe | 17/17 bước qua. Video 18 giây xuất trong khoảng 11 giây |
| Bấm đúp `Mo app.command` từ trạng thái chưa dựng | Qua trên macOS |
| Xem khung hình video xuất ra | Đúng bố cục, chữ đủ dấu |

### Chưa kiểm

- **Thao tác trên giao diện bằng chuột** (kéo thả, nút, tự lưu) chưa được ai bấm thử; phần dưới giao diện đã qua kiểm tra HTTP.
- **Kiểm tra UX mục 4.4** với người không làm kỹ thuật: chưa làm.
- **Windows:** chưa chạy thử `Mo app.bat`, chưa xuất video trên Windows.
- Ảnh và clip chụp thật từ điện thoại: mới thử bằng hình mẫu do FFmpeg tạo.

### Khác với kế hoạch, cần biết

| Điểm | Kế hoạch | Đã làm | Lý do |
|---|---|---|---|
| Cơ sở dữ liệu | Drizzle + SQLite (`02`, `08`) | `node:sqlite` có sẵn trong Node, SQL viết tay, không ORM | Không cần thư viện native phải biên dịch khi người dùng clone về; 4 bảng chưa cần ORM |
| Bảng dữ liệu | 10 bảng (ADR-011) | 4 bảng: `project`, `asset`, `video`, `render`. Cảnh nằm trong bản nháp JSON của video | Đủ cho M1; thêm bảng khi tính năng cần |
| Cảnh | Một cảnh chứa nhiều ảnh (ADR-011) | Một tệp là một cảnh | Gom nhiều ảnh vào một cảnh chỉ cần khi có kịch bản (M3) |
| Hàng đợi xuất video | Worker riêng (`02`) | Chạy trong tiến trình server, mỗi lần một video | FFmpeg đã là tiến trình con nên không chặn giao diện |
| UI kit | shadcn/ui | Chỉ Tailwind và thẻ HTML có sẵn | Chưa có thành phần nào cần thư viện |
| Phiên bản thư viện | — | Chỉ dùng bản đã ra ít nhất 3 tuần | Máy chủ dự án cấu hình pnpm như vậy |
| Yêu cầu máy | — | Node.js 22.13+ và pnpm (hoặc Corepack) | `node:sqlite` cần Node 22.13+ |

### Việc tiếp theo (M2)

Xem thử ngay trong app không cần xuất, kéo đổi thứ tự cảnh, cắt đầu/cuối clip, kiểu chữ dựng sẵn, Hoàn tác, mẫu kênh và nhân bản video.

## 14. Kịch bản, nhân vật, sản phẩm, giao diện mới (2026-12-11)

Chủ dự án nhận xét M1 chưa đạt hướng app (thiếu kịch bản, nhân vật, prompt) và giao diện chưa đẹp. Chủ dự án chốt: luồng "chủ đề → kịch bản → Google Flow", viết bằng Gemini API, có thư viện sản phẩm ngay. Phần này là M3 cũ, được đưa lên trước M2.

### Đã làm

- **Kịch bản:** gõ chủ đề, chọn nhân vật, sản phẩm, độ dài (20–35 giây). Gemini trả về các cảnh (mục đích, thời lượng, chữ trên màn hình, prompt ảnh, prompt chuyển động, có sản phẩm hay không), tiêu đề, caption, hashtag. Chưa có key thì copy lệnh sang chatbot rồi dán kết quả về; ô dán chịu được rào code, chữ thừa, dấu phẩy thừa.
- **Lệnh cho AI** buộc chỉ nói "Điểm được nói" của sản phẩm, cấm "Không được nói", cấm viết rằng nhân vật đã mua hay mặc sản phẩm thật, và thêm câu "Video có sử dụng hình ảnh AI." vào caption.
- **Mỗi cảnh:** nút copy prompt ảnh (app tự ghép mô tả cố định của nhân vật và yêu cầu giữ đúng sản phẩm thật), ảnh tham chiếu để tải về đính kèm trong Flow, nút copy prompt chuyển động, ô thả ảnh/clip.
- **Thả nhiều ảnh cùng lúc:** app điền lần lượt vào các cảnh còn trống theo tên tệp.
- **Xuất video** báo rõ cảnh nào còn thiếu ảnh.
- **Thư viện kênh:** thẻ Nhân vật (tên, mô tả cố định, ảnh gốc) và Sản phẩm (tên, link affiliate, giá, điểm được nói, không được nói, ảnh thật). Tự lưu. Kênh mẫu có sẵn nhân vật Mia.
- **Bộ đăng bài:** caption, hashtag, link sản phẩm, mỗi thứ một nút copy, kèm nhắc bật nhãn nội dung AI và nhãn nội dung thương mại.
- **Cài đặt AI:** dán key Gemini; app kiểm tra key với Google trước khi nhận.
- **Giao diện mới** bằng shadcn/ui, font Be Vietnam Pro đóng kèm.

### Kiểm tra

| Kiểm tra | Kết quả |
|---|---|
| `pnpm lint`, `pnpm typecheck`, `pnpm test` (21 test) | Qua |
| Thử luồng qua HTTP: Mia có sẵn sau nâng cấp DB → sản phẩm → kịch bản 3 cảnh trống → xuất bị chặn và báo đúng cảnh thiếu → thả 3 ảnh → xuất MP4 | Qua |
| Gửi key giả tới Google thật | App báo "API key không đúng…" |
| Chụp màn hình bằng Chrome chạy ngầm: danh sách video, Nhân vật, trang video (1440px và 500px) | Hiển thị đúng, không tràn |

### Chưa kiểm

- **Gọi Gemini với key thật:** chưa có key nên chưa thấy kịch bản thật, chưa đo chất lượng tiếng Việt và độ ổn định của định dạng JSON.
- **Prompt trong Google Flow:** chưa thử xem Flow giữ nhân vật và sản phẩm tốt đến đâu.
- **Kéo thả và các nút bằng chuột trên trình duyệt thật.**
- **Windows.**

## 15. Sản phẩm hot từ AccessTrade (2026-12-11)

Chủ dự án yêu cầu: tự lấy outfit bán chạy về app, chi phí 0đ, phát sinh chi phí thì dừng.

### Đã làm

- Mục **Sản phẩm hot** trong sidebar. Tìm theo từ khóa (có sẵn 8 từ khóa outfit), sắp theo bán chạy hoặc hoa hồng cao. Mỗi sản phẩm hiện ảnh, giá, số đã bán, % hoa hồng và số tiền hoa hồng mỗi đơn.
- Lọc "chỉ outfit nữ đã bán được và có hoa hồng" bằng danh sách từ khóa, không gọi AI.
- Nút **Làm video** làm các việc sau rồi mở trang video, chỉ còn bấm "Viết kịch bản":
  - tra lại sản phẩm theo ID;
  - tải ảnh chính và kiểm tra bằng ffprobe;
  - tạo link affiliate;
  - thêm sản phẩm vào thư viện, không trùng;
  - tạo video nháp đã chọn sẵn chủ đề, nhân vật và sản phẩm.

### Phát hiện khi chạy thật

- Tỉ lệ hoa hồng API trả về dạng phân số ("0.11666" = 11,67%), khác tài liệu.
- Tìm theo từ khóa rất lỏng ("chân váy" ra cả móng chân giả); không có trường danh mục.
- Giới hạn khoảng 1 lệnh mỗi giây (lỗi 429); app tự chờ rồi thử lại một lần.
- **Tạo link affiliate báo DL004 "You have not registered for campaign"**: tài khoản chưa được duyệt vào chiến dịch TikTok Shop CPS. App vẫn tạo video, dùng link gốc kèm cảnh báo, và tự tạo lại link khi bấm "Làm video" sau khi được duyệt.
- Viết kịch bản thật bằng Gemini mất 55–70 giây. Lần đầu lỗi vì lệnh không liệt kê loại cảnh "content"; đã sửa và thêm test.

### Kiểm tra

- `pnpm lint`, `pnpm typecheck`, `pnpm test` (24 test) đều qua.
- Gọi thật qua server dev: tìm "áo blazer" (341 sản phẩm, 12/30 qua bộ lọc), "Làm video" hai lần (không trùng sản phẩm), cảnh báo DL004 hiện đúng.
- Chụp màn hình trang Sản phẩm hot và trang video được tạo.

### Chưa kiểm

- Tạo link affiliate thành công (chờ chiến dịch được duyệt).
- Quyền dùng ảnh sản phẩm trong video (chưa có xác nhận bằng văn bản).
