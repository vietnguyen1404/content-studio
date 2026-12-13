# 09 — KPI và hệ thống thử nghiệm

Nguyên tắc: không dùng benchmark chung của ngành. Kênh mới, nội dung AI, không có giọng nói: số của người khác không áp được. Mọi đánh giá so với **trung vị của chính kênh**, tách riêng TikTok và Facebook.

## 1. Chỉ số và ý nghĩa

Tên chỉ số trong app có thể khác đôi chút; ghi theo đúng cái app hiển thị (TikTok: Analytics của từng video; Facebook: Professional dashboard hoặc Meta Business Suite).

| Chỉ số | Trả lời câu hỏi | Ghi chú |
|---|---|---|
| Views, Reach | Video có được phân phối không? | Phân phối lệch mạnh: một video có thể gấp 50 lần video khác. Luôn dùng trung vị, không dùng trung bình |
| Giữ chân ở giây thứ 3 | Hook hình ảnh có làm người ta dừng lướt không? | Đọc trên đường retention |
| Average watch time ÷ độ dài video | Nhịp video có giữ được người xem không? | So giữa các video cùng độ dài |
| Completion rate (xem hết) | Có payoff đáng chờ không? | Video ngắn hơn luôn có tỷ lệ cao hơn: chỉ so trong cùng nhóm độ dài |
| Rewatch (thời gian xem trung bình vượt độ dài video, hoặc tỷ lệ xem lại) | Video có chi tiết đáng xem lại không? | Thường gặp ở video biến hình và video nhiều thông tin |
| Shares / 1.000 views | Video có đáng gửi cho bạn không? | Tín hiệu lan truyền |
| Saves / 1.000 views | Video có hữu ích để dùng sau không? | Tín hiệu giá trị thực dụng |
| Comments / 1.000 views, và nội dung comment | Người xem có điều gì muốn nói không? | Đếm riêng comment có nội dung (hỏi, kể, tranh luận) với comment một từ hoặc emoji |
| Profile visits / 1.000 views | Video có làm người ta tò mò về Mia không? | |
| Follows / 1.000 views | Video có cho lý do để quay lại không? | **Chỉ số quan trọng nhất của 30 ngày đầu** |
| Follows ÷ profile visits | Trang cá nhân có thuyết phục không? | Thấp nghĩa là lỗi ở profile, không phải ở video |
| Returning viewers | Có ai quay lại không? | Chỉ có ý nghĩa từ tuần 3 |
| Nguồn lượt xem (For You, Search, Profile, Following) | Người xem đến từ đâu? | Tỷ lệ Search tăng nghĩa là từ khóa đang hoạt động |

Hai loại video cần hai thước đo khác nhau:

- **Video kéo reach:** đánh giá bằng giữ chân giây thứ 3, completion, shares.
- **Video kéo follow:** đánh giá bằng profile visits, follows trên 1.000 views, saves.

Một video nhiều view mà follows trên 1.000 views dưới trung vị không phải là video thắng. Nó cho biết hook tốt và lời hứa của kênh chưa rõ.

## 2. Bảng theo dõi hằng ngày

Một dòng cho mỗi video trên mỗi nền tảng. Dán dòng tiêu đề này vào Google Sheets hoặc file CSV:

```csv
ngay_dang,gio_dang,nen_tang,ma_video,series,pillar,loai_hook,chu_de,do_dai_s,muc_tieu,views_24h,views_72h,views_7d,giu_chan_3s_pct,avg_watch_s,completion_pct,shares,saves,comments,comments_co_noi_dung,profile_visits,follows,nguon_search_pct,nguon_foryou_pct,ghi_chu
```

Cột phân loại phải điền **trước khi đăng**, để không tự biện minh sau khi thấy số:

- `loai_hook`: một trong `bien_hinh` (đổi outfit ngay khung đầu), `cau_hoi` (chữ là câu người xem đang tự hỏi), `tuong_phan` (hai phong cách cạnh nhau), `tinh_huong` (một việc đang xảy ra dở), `con_so` (ngân sách, số món, số cách), `ket_qua_truoc` (cho thấy outfit cuối rồi quay lại).
- `muc_tieu`: `reach`, `follow`, `engagement`, `nuoi_duong`, `affiliate`.

Lịch đọc số:

| Thời điểm | Việc làm | Thời gian |
|---|---|---|
| 24 giờ sau đăng | Ghi views, giữ chân giây thứ 3, completion. Trả lời mọi comment | 5 phút mỗi video |
| 72 giờ | Ghi shares, saves, comments, profile visits, follows | 5 phút |
| 7 ngày | Ghi số cuối, nguồn lượt xem. Đây là số dùng để so sánh | 5 phút |

Không sửa, xóa hay đăng lại video trong 72 giờ đầu vì số xấu.

## 3. Baseline của kênh

- **10 video đầu trên mỗi nền tảng:** chưa có baseline. Chỉ ghi số, không kết luận về format. Việc duy nhất được làm là sửa lỗi rõ ràng (chữ khó đọc, khung đầu tối, sai nhãn AI).
- **Từ video thứ 11:** baseline = trung vị số 7 ngày của 10 video gần nhất, tính riêng cho từng chỉ số và từng nền tảng. Cập nhật mỗi tuần.
- **Mỗi video được chấm bằng tỷ số so với baseline.** Ví dụ: follows trên 1.000 views của video ÷ trung vị kênh = 1,8.
- **Ngưỡng tin được:** tỷ lệ tính trên video quá ít view chỉ là nhiễu. Một video có 150 views và 2 follows không nói được gì. Chỉ đọc các tỷ lệ khi video vượt nửa trung vị views của kênh; dưới mức đó chỉ ghi nhận là "không được phân phối".
- **Một video không phải là bằng chứng.** Kết luận về format cần ít nhất 3 video cùng format; kết luận về loại hook cần ít nhất 3 video cùng loại hook.

## 4. Thiết kế thử nghiệm

Mỗi tuần chỉ đặt một câu hỏi chính, viết ra trước khi sản xuất:

> Tuần này tôi muốn biết: hook `cau_hoi` hay hook `bien_hinh` giữ chân giây thứ 3 tốt hơn trong series "Đi đâu mặc gì"?

Quy tắc:

1. **Đổi một biến mỗi lần.** So hai loại hook thì giữ nguyên series, độ dài, khung giờ đăng. So hai format thì giữ nguyên loại hook.
2. **Không đăng hai bản gần giống nhau lên cùng một kênh để A/B.** Cả TikTok và Meta đều hạ phân phối nội dung trùng lặp (xem `10_AI_TRUST_AND_AFFILIATE.md`). So sánh hook bằng cách xen kẽ loại hook giữa các tập khác nhau của cùng series.
3. **Không dùng TikTok làm bản A và Facebook làm bản B.** Hai nền tảng có khán giả khác nhau; chênh lệch không nói gì về hook.
4. **Giữ khung giờ đăng cố định trong 2 tuần đầu** để loại biến giờ đăng. Sau đó mới thử khung giờ khác, theo dữ liệu "follower hoạt động" của chính kênh khi đã có.
5. **Ghi lại giả thuyết thua.** Một dòng trong nhật ký tuần: đã thử gì, kết quả, bỏ hay giữ.

## 5. Chẩn đoán video thua

Đọc theo thứ tự từ trên xuống; dừng ở dòng đầu tiên khớp.

| Triệu chứng | Nguyên nhân có khả năng nhất | Sửa ở lần sau |
|---|---|---|
| Views rất thấp so với trung vị, mọi tỷ lệ không đọc được | Không được phân phối: chủ đề hẹp, khung đầu yếu, hoặc bị hạn chế | Kiểm tra trạng thái video trong app. Làm lại chủ đề với khung đầu khác, đúng một lần |
| Giữ chân giây thứ 3 dưới baseline | Khung đầu không có gì để nhìn, hoặc chữ hook quá dài | Đưa khoảnh khắc mạnh nhất lên khung đầu; chữ hook tối đa 7 từ |
| Giây thứ 3 tốt, completion dưới baseline | Giữa video lặp lại, không có tiến triển | Cắt một cảnh; mỗi cảnh phải thêm một thông tin mới; chuyển clip 6 giây thay cho 8 giây |
| Completion tốt, shares và saves thấp | Đẹp nhưng không hữu ích, không "đúng mình" | Gắn với một dịp hoặc một dáng người cụ thể; thêm cảnh tổng kết công thức |
| Views cao, follows trên 1.000 views thấp | Video đứng một mình, không hứa hẹn tập tiếp | Thêm số tập và tên series vào chữ mở đầu; cảnh cuối báo tập sau |
| Profile visits cao, follows ÷ profile visits thấp | Profile không trả lời "theo dõi để được gì" | Sửa bio, ghim 3 video, kiểm tra lưới video có thấy series không |
| Comment nhiều nhưng toàn nói về AI | Video trông quá "máy", hoặc chưa minh bạch đủ | Xem `10_AI_TRUST_AND_AFFILIATE.md` mục phản hồi comment; giảm cảnh tạo dáng, tăng cảnh có việc để làm |
| TikTok tốt, Facebook kém (hoặc ngược lại) | Bình thường | Không sửa video; điều chỉnh tỷ trọng format theo từng nền tảng |

## 6. Quy tắc ra quyết định

| Câu hỏi | Quy tắc |
|---|---|
| Khi nào tiếp tục thử một format? | Khi chưa đủ 3 video, hoặc đã đủ 3 và có ít nhất 1 video vượt baseline ở chỉ số mục tiêu của nó |
| Khi nào đổi hook? | Khi giữ chân giây thứ 3 dưới baseline ở 2 video liên tiếp của cùng series. Đổi loại hook, giữ nguyên phần thân |
| Khi nào loại một format? | Sau 3 video với ít nhất 2 loại hook khác nhau mà cả 3 đều dưới baseline ở chỉ số mục tiêu. Ghi lý do, không quay lại trong 30 ngày |
| Khi nào làm thêm tập cùng series? | Khi 1 tập đạt từ 2 lần baseline về follows trên 1.000 views, hoặc 2 tập liên tiếp trên baseline về completion và saves. Làm 3 tập trong 7 ngày tới |
| Khi nào nhân một video thành nhiều phiên bản? | Khi views đạt từ 3 lần trung vị **và** follows trên 1.000 views không dưới baseline. Mỗi phiên bản đổi đúng một chiều: dịp, dáng người, ngân sách hoặc miền Bắc/Nam. Không đổi mỗi outfit |
| Khi nào coi là video thắng? | Thuộc nhóm 25% cao nhất của kênh ở ít nhất 2 trong 3 chỉ số: completion, (shares + saves) trên 1.000 views, follows trên 1.000 views |
| Khi nào dừng để xem lại toàn bộ? | Sau 15 video mà không video nào đạt 2 lần trung vị ở bất kỳ chỉ số nào. Xem kế hoạch dự phòng ở `11_RISKS_AND_VALIDATION.md` |

Hai lỗi cần tránh:

- **Nhân rộng theo views.** Video nhiều view nhờ một chủ đề gây tò mò nhất thời thường không lặp lại được. Chỉ nhân rộng khi tập thứ hai cũng trên baseline.
- **Loại format vì một video.** Phân phối cho kênh mới dao động lớn; một video thấp không nói gì.

## 7. Review hằng tuần (30 phút, cố định một ngày)

1. Cập nhật trung vị của từng nền tảng.
2. Xếp các video trong tuần theo follows trên 1.000 views, rồi theo (shares + saves) trên 1.000 views.
3. Lập ba bảng nhỏ từ dữ liệu 7 ngày:
   - **Theo loại hook:** trung vị giữ chân giây thứ 3.
   - **Theo format/series:** trung vị completion và follows trên 1.000 views.
   - **Theo pillar:** trung vị shares + saves.
4. Đọc 20 comment có nội dung gần nhất. Ghi lại câu hỏi lặp lại: đó là chủ đề của tuần sau.
5. Viết ba dòng:
   - Giữ và làm thêm: …
   - Sửa (đổi hook hoặc nhịp): …
   - Dừng: …
6. Chọn câu hỏi thử nghiệm của tuần tới.

## 8. Mốc đánh giá ngày 30

Không đặt mục tiêu số follower: chưa có căn cứ. Các câu hỏi cần trả lời được bằng dữ liệu của chính kênh:

1. Loại hook nào giữ chân giây thứ 3 tốt nhất trên từng nền tảng?
2. Series nào có follows trên 1.000 views cao nhất, và đã lặp lại ở ít nhất 2 tập chưa?
3. Chủ đề nào được lưu và chia sẻ nhiều nhất?
4. Tỷ lệ lượt xem từ Search có tăng qua 4 tuần không?
5. Có người quay lại comment ở nhiều video không?
6. Phản ứng với việc Mia là AI: tỷ lệ comment tiêu cực về AI tăng hay giảm?

Trả lời được ít nhất 4 câu thì tháng 2 dồn 70% sản lượng vào 2–3 series đứng đầu. Trả lời được dưới 3 câu thì áp dụng kế hoạch dự phòng.
