# Content Studio

App chạy trên máy của bạn để làm video dọc 9:16 cho TikTok, Facebook Reels, YouTube Shorts từ ảnh và clip. Không cần tài khoản, không tốn phí.

## Chạy app

Cần Node.js 22.13+ và pnpm. FFmpeg và ffprobe được cài kèm, không dùng bản của hệ thống.

```sh
pnpm install
cp .env.example .env   # điền GEMINI_API_KEY nếu muốn AI tự viết kịch bản
pnpm dev               # http://127.0.0.1:3210
# hoặc bản dựng sẵn: pnpm build && pnpm start
```

## Làm một video

Thiết lập một lần cho mỗi kênh:

- **Nhân vật:** mô tả cố định và 3–5 ảnh gốc. Kênh mẫu có sẵn Mia.
- **Sản phẩm:** link affiliate, giá, những điểm được nói và không được nói, ảnh thật.
- **Key Gemini (miễn phí):** lấy key tại https://aistudio.google.com/apikey, điền `GEMINI_API_KEY` trong `.env`, rồi chạy lại app. Không có key thì vẫn dùng được cách copy/dán qua chatbot.

Mỗi video:

1. **Kịch bản:** gõ chủ đề (hoặc bấm **Làm video** ở mục Sản phẩm hot), chọn nhân vật và sản phẩm, bấm **Viết kịch bản bằng AI**. App chia thành 3–5 clip, viết chữ trên màn hình, prompt video, caption và hashtag.
2. **Cảnh:** mỗi cảnh là một clip. Copy prompt video sang Google Flow, chọn nhân vật và đính kèm ảnh sản phẩm app đưa sẵn, tạo clip, tải về rồi thả vào cảnh. App bỏ tiếng của clip; nhạc trend thêm trong TikTok lúc đăng.
3. **Nhạc nền:** không bắt buộc.
4. **Xuất video**, rồi **Tải video về máy**.
5. **Đăng bài:** copy caption, hashtag, link sản phẩm.

Dữ liệu nằm trong thư mục `data/` cạnh mã nguồn. Sao lưu thư mục này là đủ.

## Kiểm tra

```sh
pnpm test       # có chạy FFmpeg thật
pnpm lint && pnpm typecheck
```

Thiết kế và quyết định nằm trong [docs/](docs/), bắt đầu từ `10_EXPERT_REVIEW_AND_BUILD_PLAN.md`.

Phông chữ Be Vietnam Pro dùng giấy phép SIL Open Font License ([assets/fonts/OFL.txt](assets/fonts/OFL.txt)). `ffmpeg-static` dùng giấy phép GPL-3.0.
