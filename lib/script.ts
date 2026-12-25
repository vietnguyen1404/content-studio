// Kịch bản & Prompt theo bản sắc độc quyền của kênh ("Sunlit Fitting Atelier — Mặc Cơ Bản vs Phối Có Gu"):
// Không sao chép bất kỳ video mẫu nào, không dùng hình tượng đồ ngủ/lô cuốn tóc, không cần cảnh quay sản phẩm thật (100% AI Affiliate).
// Dùng chung cho giao diện (copy/dán) và server (gọi Gemini), nên không import module của Node.
import { z } from 'zod';
import { blankScene, type Draft, FPS, type HookMotionId, isFixedTiming, MEDIA_SOURCES, PURPOSES, type RefOutfitMode, type Scene, type Style } from './draft';
import { cleanProductKeyword } from './outfit-query';
import { buildTextClips } from './overlay';

// ---- Chữ ký không gian riêng của kênh: Phòng Thay Đồ Nắng Ấm (Sunlit Fitting Atelier) ----
// Nhận diện ngay trong 0,3 giây: tường vữa kem bơ ấm có vệt nắng xiên tự nhiên qua rèm voan, sàn gỗ sồi mật ong,
// giá treo đồ gỗ óc chó & đồng mờ tối giản ở góc phải phía sau tạo chiều sâu boutique mà vẫn giữ chuẩn màu trang phục thật.
const DEFAULT_ROOM_VI =
  'phòng thay đồ Sunlit Atelier sáng ấm có gu riêng: tường vữa kem ngà mịn có vệt nắng ban ngày tự nhiên chiếu xiên mềm qua rèm voan lên mảng tường sau, sàn gỗ sồi mật ong ấm, một giá treo quần áo thanh mảnh bằng gỗ & đồng mờ đặt gọn ở góc phải phía sau treo thưa 2–3 món linen màu trung tính kem/be và một bình gốm nhỏ cắm nhánh lá mảnh ở góc xa (ánh sáng cửa sổ trung tính tự nhiên như quay bằng iPhone giữ chuẩn màu quần áo thật, không ám vàng gắt, không có gương nghiêng bên trái)';
export const DEFAULT_ROOM_EN =
  'signature warm sunlit minimalist fitting atelier corner: smooth matte warm-alabaster plaster wall graced by a soft diagonal natural morning sunbeam cast gently through sheer linen curtains onto the upper back wall, warm honey-oak parquet wood floor, a sleek minimalist walnut-and-brushed-brass garment rack tucked neatly in the far back-right corner holding two or three airy neutral cream/oatmeal pieces for subtle editorial depth, and a small ceramic vase with a slender botanical stem in the far corner (candid iPhone camera look, balanced neutral window daylight for accurate true-to-life garment colors, soft realistic shadows, no yellow color cast)';

// Trang phục Base "Model Off-Duty" quyến rũ tinh tế trước giờ lên đồ (ôm dáng khoe xương quai xanh, eo thon và đôi chân dài, cực hút mắt ở 2 giây đầu mà vẫn sang, an toàn kiểm duyệt).
const OFF_DUTY_BASE_EN =
  'a sleek fitted cream ribbed cropped camisole top with delicate straps highlighting her collarbones and slender waist, paired with high-waisted fitted cream ribbed knit lounge shorts showing off her long toned legs, hair effortlessly swept up in a messy-chic tortoiseshell claw clip with soft face-framing strands, and minimalist tan leather flat slides (chic, tasteful model-off-duty base look with zero jewelry or handbag yet)';

// ---- Nhịp cắt (giây) tối ưu cho kênh AI Stylist Affiliate theo lưới phách ~125 BPM (1 phách ≈ 0,48s). ----
// Cảnh 1 (hook) gọn 2,2s (~4–5 phách): cắt thẳng vào giữa đà chuyển động (app tự bỏ 0,8s khởi động đơ đầu clip Flow 4s);
// sau cú Hard Cut đúng beat drop, 3 bản phối (STYLE 01–03) chạy nhịp 3,4s/look (đủ đọc chữ rồi ngắm đồ, vẫn vừa clip Flow 4s) kèm công thức tỷ lệ 4–7 từ; 1,5s cuối hiện câu mời bình luận.
export const LOOKS_TIMING = { hook: 2.2, firstLook: 3.4, look: 3.4, product: 2 } as const;
// Kiểu showcase 1 set (3 clip AI Flow 100%): 2,2s hook (clip 4s) + 3,2s chính diện (clip 4s) + 4,7s chuyển góc độ rủ & CTA (3,2s + 1,5s từ clip 6s) = 10,1s.
export const SHOWCASE_TIMING = { hook: 2.2, content: 3.2, product: 2.5 } as const;
export const CTA_SEC = 1.5;
const MIN_LOOKS = 3, MAX_LOOKS = 3;
/** Số bản phối cố định của kiểu looks: 3 bản phối (2,2 + 3×3,4 + 1,5 = 13,9 giây — 3 clip Google Flow 4s + 1 clip 6s). */
export const lookCountFor = (seconds: number) =>
  Math.min(MAX_LOOKS, Math.max(MIN_LOOKS, Math.round((seconds - LOOKS_TIMING.hook - CTA_SEC - (LOOKS_TIMING.firstLook - LOOKS_TIMING.look)) / LOOKS_TIMING.look)));
const looksTotal = (n: number) => Number((LOOKS_TIMING.hook + LOOKS_TIMING.firstLook + (n - 1) * LOOKS_TIMING.look + CTA_SEC).toFixed(1));
export const LOOKS_TOTAL = looksTotal(MAX_LOOKS);
export const SHOWCASE_TOTAL = Number((SHOWCASE_TIMING.hook + 2 * SHOWCASE_TIMING.content + CTA_SEC).toFixed(1));

// ---- Hệ thống Hook đặc trưng của kênh Stylist ("Mặc đại chưa tới → Sửa lại có gu"). ----
const HOOKS = {
  mistake: 'Bắt lỗi phối đồ đại trà làm giảm giá trị món đồ (chữ ký riêng mạnh nhất của kênh): chỉ thẳng một cách mặc sai tỷ lệ hay gặp (không kèm con số phần trăm) ("Mặc áo này *buông vạt* là lùn hẳn 👀", "Đừng ghép chân váy này với *đồ trơn nhạt*…", "Phối cardigan *sai tỷ lệ* dễ bị dừ lắm").',
  pain: 'Giải nỗi ngại thật của CHÍNH phom đồ đó bằng tư duy stylist (áo babydoll → sợ giống bầu; blazer → sợ cứng như đồng phục; croptop → ngại lộ eo; váy dài → sợ nuốt dáng). Ví dụ: "Ai kêu mặc babydoll là *giống bầu* 👀", "Mặc blazer sao không giống *đi họp*?".',
  savings: 'Tư duy tủ đồ thông minh (Capsule Wardrobe): 1 món biến hóa đa hoàn cảnh ("1 chiếc áo cân trọn *3 cuộc hẹn* tuần này ✨", "Mua 1 món diện xuyên từ *Noel qua Tết* 🧧").',
  myth: 'Phá định kiến phối màu / phối chất liệu THẬT: lật nhẹ thói quen an toàn ("\'Áo hồng chỉ đi với trắng\'… *phí quá*", "Đồ lụa mềm mà phối *da lộn* mới sang ✨").',
  niche: 'Bài toán thời điểm / vùng miền Việt Nam thật cụ thể ("Tết *miền Nam* mặc sao sang mà vẫn mát ✨", "Đi tiệc tối *ngại hở* thì diện set nào?").',
  mood: 'Tâm sự stylist gần gũi, có gu ("Sáng nay *lười nghĩ* mà vẫn muốn có gu 🤭", "Bảng màu *nịnh da* nhất mùa lễ năm nay ✨").',
  loop: 'Bỏ lửng gợi tò mò về phép cộng tỷ lệ ("Đổi đúng *chiếc quần* cái sang hẳn người 👀", "10đ cho phom váy này khi biết *cân eo*…").',
};
const hookMenu = (keys: (keyof typeof HOOKS)[]) => keys.map((k) => `- ${HOOKS[k]}`).join('\n');

const commentTriggers = (speaker: string) => `Chọn MỘT câu ngắn, tự nhiên như một stylist hỏi chuyện bạn bè (xưng "tui"/"${speaker}", gọi "mấy bà"/"cả nhà"/"bạn", có thể kèm 0–1 emoji; CẤM giọng marketing/AI khảo sát cứng nhắc):
  1. Chia hai phe từ chính video ("Tất niên: team váy hay team quần? 👀", "Team sơ vin hay team thả vạt?").
  2. Hỏi hoàn cảnh diện thật ("Set này diện đi mùng mấy hợp nhất? 🧧", "Mấy bà cao nhiêu, hay mặc kiểu nào?").
  3. Khơi gợi bàn luận phối đồ ("Bản 03 đổi qua giày mũi nhọn sang hơn hong ta?", "Mấy bà thích phối tông sáng hay trầm hơn?").`;

// ---- Lịch mùa vụ: AI tự chọn dịp gần nhất khi chủ đề không nêu. ----
const LUNAR_NEW_YEAR: Record<number, [number, number]> = { 2026: [2, 17], 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3], 2031: [1, 23] };
const SOLAR: [number, number, string][] = [
  [1, 1, 'Tết Dương lịch'], [2, 14, 'Valentine'], [3, 8, 'Quốc tế Phụ nữ 8/3'], [4, 30, 'nghỉ lễ 30/4 – 1/5'], [6, 1, 'đi chơi hè'],
  [9, 2, 'nghỉ lễ 2/9'], [10, 20, 'Phụ nữ Việt Nam 20/10'], [10, 31, 'Halloween'], [11, 20, 'Nhà giáo 20/11'], [12, 24, 'Giáng sinh'], [12, 31, 'tất niên / countdown'],
];
/** Các dịp trong `days` ngày tới, gần nhất trước. */
export function upcomingOccasions(today: Date, days = 60): string[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(start.getTime() + days * 86_400_000);
  const list: { at: Date; name: string }[] = [];
  for (const y of [start.getFullYear(), start.getFullYear() + 1]) {
    for (const [m, d, name] of SOLAR) list.push({ at: new Date(y, m - 1, d), name });
    const tet = LUNAR_NEW_YEAR[y];
    if (tet) list.push({ at: new Date(y, tet[0] - 1, tet[1]), name: 'Tết Nguyên đán' });
  }
  return list.filter((o) => o.at >= start && o.at <= end).sort((a, b) => +a.at - +b.at)
    .map((o) => `${o.name} (${o.at.getDate()}/${o.at.getMonth() + 1})`);
}
const ddmmyyyy = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;

// Mô tả định dạng mang bản sắc Editorial riêng của kênh (phát huy thế mạnh hình ảnh sang & vật lý vải của AI, bỏ hẳn nhảy nhót bắt chước).
/** Đồ mặc ở cảnh 1 của kiểu looks: luôn phục vụ câu hook, không mặc định khoe dáng. */
const HOOK_OUTFIT = `ĐỒ MẶC CẢNH 1 PHẢI KHỚP CHỮ HOOK (tắt chữ đi vẫn thấy đúng vấn đề hook đang nói):
  (A) Hook hoặc CHỦ ĐỀ nói về lỗi mặc, nỗi ngại, bản sai hay món bị loại → nhân vật mặc món chính ĐÚNG THEO bản sai đó, nhìn ra ngay bằng mắt ở cỡ toàn thân (ví dụ: áo rộng phủ kín cạp, buông vạt, giày bệt, quần thụng che dáng). CHỦ ĐỀ đã tả bản sai thì dùng đúng những món được tả. Vẫn gọn gàng, đời thường, không lố bịch. Trường hợp này CẤM croptop, áo hai dây, quần short ôm.
  (B) Hook KHÔNG nói về lỗi mặc (dịp mặc, tủ đồ thông minh, bảng màu) → dùng trạng thái "Model Off-Duty": áo thì ghép quần short len tăm cạp cao màu kem, quần/váy thì ghép áo hai dây croptop gân kem, tóc kẹp càng cua lơi, dép da trơn, chưa túi chưa trang sức.
  Cả hai trường hợp KHÔNG dùng đồ ngủ hoa nhí hay lô cuốn tóc.`;

const STYLE_FORMAT: Record<Style, string> = {
  dance: 'Chuyển động thời trang theo nhịp nhạc (Editorial Rhythm, 100% clip AI): nhân vật bước dứt khoát theo phách, mỗi cảnh một cú nhấn hông/vai hoặc tung vải rõ đúng nhịp (không múa cổ tay rối). Góc máy: điện thoại cố định chính diện toàn thân.',
  vlog: 'Daily Stylist Vlog (100% clip AI): nhân vật trong không gian sống có gu, luôn đang làm dở một hành động tự nhiên của người yêu thời trang (ướm tỷ lệ trước giá treo đồ, phủi thẳng vạt áo, cúi nhìn cạp quần rồi ngẩng lên). Nhịp gọn, chân thật.',
  walk: 'Dạo phố thực tế (100% clip AI, không dùng clip quay hàng thật): nhân vật mặc trọn bộ đồ ở điểm đến đã chọn và luôn đang ở giữa một chuyển động tự nhiên (bước chậm qua lối đi nắng nhẹ để tà áo/váy đung đưa, khẽ chỉnh ve áo khoác, giữ quai túi vai). Góc máy ngang tầm ngực như bạn đi cùng quay giúp; toàn thân và trung cảnh thấy rõ bảng màu bộ đồ nổi bật trên nền cảnh vật.',
  looks: 'Signature "Mặc Cơ Bản → 3 Bản Phối Có Gu" (100% clip AI Google Flow, không có cảnh quay sản phẩm thật): đặt máy cố định toàn thân trong phòng thay đồ nắng ấm Sunlit Atelier. Cảnh 1 (2,2s) nhân vật mặc món chính ở trạng thái chưa phối, khớp đúng điều câu hook đang nói; sau cú Hard Cut đúng beat ở giây 2,2, nhân vật xuất hiện trong 3 bản phối nâng tầm hoàn chỉnh (STYLE 01 · 02 · 03 — STYLE 01 giữ gần với cảnh 1 để thấy rõ trước/sau, STYLE 02 và 03 đổi toàn bộ đồ phối, giày, túi, kiểu tóc, phụ kiện) mỗi bản phối một điểm nhấn chuyển động khác nhau, biên độ lớn, và dòng công thức tỷ lệ ngắn trên đầu.',
  showcase: 'Signature "Sunlit Atelier Showcase 1 Set" (100% clip AI Google Flow, không có sản phẩm thật trên tay): máy cố định toàn thân trong phòng thay đồ nắng ấm. Cảnh 1 (2,2s) nhân vật ở trang phục Base Tối Giản của stylist trước giờ lên đồ; ngay giây 2,2 Hard Cut sang trọn set sản phẩm đã phối đủ giày, túi và trang sức tinh tế, sải bước tới rồi dừng dứt khoát (cảnh 2), sau đó xoay hẳn sang góc nghiêng và bật lại ống kính để lộ phom ba chiều của trang phục (cảnh 3).',
};

const STYLE_STORY: Record<Style, string> = {
  dance: 'Bốn nhịp (100% clip AI): (1) hook mở bài ở cảnh 1; (2) sải bước khoe trọn tổng thể; (3) trung cảnh xoay hẳn sang góc nghiêng rồi bật lại ống kính; (4) kết bằng công thức phối.',
  vlog: 'Bốn nhịp (100% clip AI): (1) bài toán trang phục ở cảnh 1; (2) thử và loại: một hoặc hai cách phối chưa tôn dáng kèm lý do ngắn ("Buông vạt: lưng dài chân ngắn"); (3) chốt bản phối chuẩn tỷ lệ; (4) kết bằng công thức phối.',
  walk: 'Ba nhịp (100% clip AI): (1) cảnh 1 thấy ngay trọn bộ đồ nổi bật trên nền đặc trưng nhất của điểm đến; (2) mỗi cảnh giữa là MỘT mẹo chọn màu/tỷ lệ nhìn thấy rõ trên hình; (3) cảnh cuối là công thức phối.',
  looks: 'Hai pha tương phản thu hút mang dấu ấn riêng (100% clip AI từ Google Flow, TUYỆT ĐỐI không có cảnh "product" hay "real_photo" quay sản phẩm thật, và KHÔNG dùng đồ ngủ hoa nhí/lô cuốn tóc): (1) cảnh 1 (2,2s) nhân vật mặc sẵn món chính theo mục ĐỒ MẶC CẢNH 1; (2) đúng 3 bản phối (STYLE 01–03) giữ nguyên món chính, mỗi bản kèm 1 dòng công thức phối (4–7 từ): STYLE 01 PHẢI trả lời thẳng câu hook (hook nêu lỗi thì sửa đúng lỗi đó, giữ lại món đã mặc ở cảnh 1 nếu được, chỉ đổi 1–2 điểm để thấy rõ trước/sau); STYLE 02 đổi hoàn cảnh diện; STYLE 03 là bản bất ngờ và nổi bật nhất, để dành cuối làm cao trào. Bản sai và món bị loại CHỈ nằm ở cảnh 1, không bao giờ là STYLE 01–03. App tự giữ cảnh cuối thêm 1,5 giây để hiện câu hỏi tương tác.',
  showcase: 'Ba cảnh cuốn hút (100% clip AI từ Google Flow, không có sản phẩm thật và không có cảnh cận ảnh/clip thật): (1) cảnh 1 (2,2s) nhân vật diện set Base "Model Off-Duty" quyến rũ tinh tế (áo hai dây croptop gân kem ôm dáng + quần short len tăm cạp cao khoe eo thon & đôi chân dài, tóc kẹp càng cua lơi, dép da trơn — CHƯA mặc hay cầm set sản phẩm, dùng thẳng Ảnh Base Model Off-Duty có sẵn), diễn một động tác mở đầu có cú mồi dứt khoát ngay trước Hard Cut; (2) cảnh 2 (3,2s) biến hình sang trọn set đồ chính + giày/túi/kiểu tóc/trang sức đồng điệu, sải bước tới rồi dừng dứt khoát ở chính diện khoe tỷ lệ mặt trước; (3) cảnh 3 (3,2s + 1,5s CTA) xoay hẳn sang góc nghiêng, giữ một nhịp rồi bật mặt lại ống kính, hoặc tung mép tà váy cho vải xòe ra, để lộ phom nghiêng và độ rủ. App tự giữ cảnh cuối thêm 1,5 giây để hiện câu mời bình luận.',
};

const WALK_GOAL = `MỤC TIÊU: người xem chính là phụ nữ 25–34 đang chuẩn bị đi chơi ở nơi đó và tự hỏi nên mặc gì. Họ dừng lại vì video trả lời đúng câu hỏi ấy, và xem tiếp vì mỗi cảnh có thêm một mẹo phối đồ dùng được ngay. Đây là kênh AI Stylist Affiliate (không có sản phẩm thật trên tay), không phải video khoe ngoại hình nhân vật và không giả vờ unbox/review hàng thật.

HOOK (cảnh 1): ngay khung hình đầu đã thấy trọn bộ đồ trên nền đặc trưng nhất của nơi chốn, nhân vật đang ở giữa đà bước đi hoặc chỉnh nhẹ áo khoác để vạt áo/tóc có chuyển động vật lý ngay giây đầu. Chọn MỘT kiểu: lời khuyên ngược ("Đừng mặc đồ tối đi Hội An"), lợi ích cụ thể ("Mặc gì để ảnh Hội An nào cũng sáng da?"), con số về mẹo ("3 mẹo phối đồ ăn ảnh ở phố cổ"). Không khen ngoại hình nhân vật, không dùng "nàng thơ", "gái xinh", "POV".`;
const WALK_RULES = '9. Riêng kiểu dạo phố: mỗi cảnh giữa có onScreenText là một mẹo phối đồ/chọn màu tối đa 8 từ, khớp với điều thấy trên hình ("Tường vàng: ưu tiên đồ màu kem sáng"). Sản phẩm chỉ là thứ nhân vật đang mặc (mediaSource luôn là "flow"). videoPrompt tả nơi chốn bằng đặc điểm nhìn thấy được (màu tường, mái ngói, đèn lồng, hàng cây, mặt hồ), không có biển hiệu, logo hay chữ; không có người khác ở gần nhân vật; mỗi cảnh chỉ tả ĐÚNG MỘT hành động vật lý đơn đang diễn ra sẵn (bước chậm làm tà váy/quần đung đưa, khẽ giữ vành mũ, chỉnh quai túi vai); máy ngang tầm ngực, cỡ cảnh xen kẽ toàn thân và trung cảnh (KHÔNG tạo cảnh cận bàn tay vò vải).';

/** Điểm nhấn của từng bản phối. Không có động tác quay lưng: mặt sau món đồ không có trong ảnh nên AI sẽ tự bịa. */
const ACCENT_MENU = `(a) SẢI BƯỚC & DỪNG DỨT KHOÁT: "strides forward with two long confident steps and plants her front foot in a crisp stop, hair and fabric swinging past her"; (b) XOAY NGHIÊNG & BẬT LẠI: "turns sharply to a full side profile, holds it for one beat, then snaps her head and shoulders back to the lens"; (c) TUNG VẢI (chỉ khi có váy dài, váy xòe hoặc áo khoác mở): "sweeps the side of the skirt out wide with one hand and lets go, the fabric flaring open and falling"; (d) TAY VÀO TÚI & HẤT HÔNG (chỉ khi đồ có túi): "drops one hand into her pocket as her hip hits sharply to the side and her chin lifts"; (e) CHỒM TỚI ỐNG KÍNH: "leans in toward the lens with one eyebrow raised, then straightens up tall with a proud grin"`;

/** Cách tả động tác để clip có điểm nhấn và nhân vật AI không đơ. Dùng chung cho mọi lệnh có viết videoPrompt. */
const MOTION_RULE = `LUẬT ĐỘNG TÁC (mọi videoPrompt):
- Mỗi clip có ĐÚNG MỘT ĐIỂM NHẤN: một động tác biên độ lớn, dứt khoát, làm dáng người hoặc vải thay đổi rõ rệt. Phép thử: tắt tiếng, thu video nhỏ bằng ngón tay vẫn nhận ra động tác đó; không nhận ra thì viết lại.
- Tả theo 3 nhịp liền mạch: LẤY ĐÀ (ngắn, đã chuyển động từ frame 0) → ĐIỂM NHẤN (nhanh, mạnh) → PHẢN ỨNG (dừng gọn, vải và tóc văng theo rồi rơi xuống, biểu cảm rõ).
- CẤM dùng làm động tác chính: đổi trọng tâm, đung đưa, nhún nhẹ, xoay vai 15–20°, chạm quai túi, vén tóc, chớp mắt, mỉm cười. Phần tả ĐIỂM NHẤN không dùng "gently", "softly", "slightly", "subtly", "unhurried"; dùng động từ mạnh ("strides", "snaps", "sweeps", "plants", "whips").
- Điểm nhấn phải CÓ LÝ DO, khớp với chữ của cảnh (chữ nói lỗi thì phơi bày đúng chỗ lỗi; chữ nói kéo chân thì sải bước; chữ nói độ rủ thì tung vải). Các cảnh trong video KHÔNG được trùng điểm nhấn.
- Biểu cảm đổi rõ trong clip và khác nhau giữa các cảnh: ngán ngẩm, nhướn mày, bất ngờ, đắc ý, cười tươi. Không để mọi cảnh cùng một nụ cười nhẹ.
- Tránh động tác AI hay làm méo tay và đồ: đeo túi lên vai, xắn hay kéo tay áo, cài cúc, buộc dây, bước về phía gương, quay lưng, xoay 360°, hai tay cùng cầm đồ. Túi đã ở sẵn bên hông từ frame 0.`;
const LINK_RULE = `NỐI CẢNH: cắt trên đà chuyển động. Cảnh trước kết khi lực đang đi về một hướng (tới trước, sang trái hoặc sang phải), cảnh sau mở ngay frame 0 với lấy đà CÙNG hướng đó. Viết rõ hướng này trong videoPrompt của cả hai cảnh.`;

const HOOK_MOTIONS_MENU = `CHỌN ĐÚNG MỘT chuyển động mở đầu (cảnh Hook dài 2,2s cắt từ giữa clip Flow 4s sau khi bỏ 0,8s đầu). Cảnh này DIỄN đúng vấn đề của câu hook bằng biểu cảm rõ, rồi kết bằng một CÚ MỒI dứt khoát ngay trước vết cắt để cú đổi đồ nổ ra. Không nhảy nhót hay quạt tay TikTok, không lặp mãi 1 kiểu:
  (1) Sải bước & quét tay qua ống kính (hand_wave — hợp mọi món đồ): đang bước tới, một tay quét ngang sát ống kính (sweeping hand-wave across the lens) che gần hết khung hình đúng lúc cắt.
  (2) Lắc đầu chê & mở màn (curtain_open — hợp hook bắt lỗi mặc): nhìn xuống bộ đồ, lắc đầu dứt khoát, rồi hai cẳng tay bật mở sang hai bên (snappy curtain-reveal).
  (3) Phơi bày lỗi & giậm gót (heel_kick — hợp áo/set nhấn tỷ lệ eo-chân): một tay kéo căng vạt áo sang bên cho thấy đồ rộng cỡ nào, thả ra, nhăn mũi rồi hất gót (pops one heel) lấy đà.
  (4) Tung vải (garment_play — chỉ dùng cho kiểu looks khi món chính là váy hoặc áo có độ rủ): một tay tung mạnh mép váy/vạt áo (interacts with the hero garment) cho vải xòe rộng rồi rơi xuống, mắt mở to nhìn ống kính.
  (5) Chồm tới & ngoắc tay (quick_wave — tinh nghịch, hợp Showcase): chồm người tới ống kính, một tay đưa lên ngang mặt (raises one hand near face) ngoắc người xem lại gần, rồi bật thẳng người dậy.`;

const HOOK_LOOKS = `${HOOK_OUTFIT}
Quay toàn thân từ đầu tới chân. ${HOOK_MOTIONS_MENU} Viết videoPrompt thành MỘT mạch lấy đà → điểm nhấn → cú mồi, đã chuyển động sẵn từ frame 0 (KHÔNG ghi mốc giây).`;
const HOOK_SHOWCASE = `Trạng thái "Model Off-Duty Base" quyến rũ tinh tế ở cảnh 1 (2,2s): nhân vật mặc bộ Base ôm dáng khoe vóc dáng thanh mảnh trước giờ lên đồ (${OFF_DUTY_BASE_EN} — CHƯA mặc và KHÔNG cầm set sản phẩm để giữ trọn cú Hard Cut biến hình sang trọn set đồ ở cảnh 2; app dùng thẳng Ảnh Base Model Off-Duty có sẵn), toàn thân từ đầu tới chân. ${HOOK_MOTIONS_MENU} Viết videoPrompt thành MỘT mạch lấy đà → điểm nhấn → cú mồi, đã chuyển động sẵn từ frame 0 (KHÔNG ghi mốc giây).`;

const LOOKS_GOAL = `MỤC TIÊU: xây dựng thương hiệu kênh AI Stylist có gu thẩm mỹ riêng biệt — kéo lượt LƯU (Save), xem lại và click link Affiliate (100% AI, không có sản phẩm thật trên tay, không quay unbox/cận vải thật). Người xem dừng lại ở 1,5 giây đầu vì thấy cách mặc cơ bản quen thuộc chưa tôn dáng, rồi bị thuyết phục hoàn toàn ở giây 2,2 khi thấy cùng món đồ đó được nâng tầm thành 3 bản phối chuẩn tạp chí (STYLE 01–03) kèm công thức tỷ lệ áp dụng được ngay. Món chính là sản phẩm đầu tiên trong mục SẢN PHẨM; không có sản phẩm thì tự chọn một món cơ bản hợp chủ đề.

HOOK (cảnh 1, 2,2s): viết sắc sảo, tinh tế như một stylist chỉ điểm nhanh cho bạn thân. Chọn MỘT kiểu (ưu tiên 3 kiểu đầu):
${hookMenu(['mistake', 'pain', 'savings', 'myth', 'mood', 'loop'])}
Cấm câu nhạt kiểu bài báo ("Gợi ý outfit đi làm", "Món này phối với gì?"). Cấm giả vờ đã cầm/sờ hàng thật ngoài đời.
${HOOK_LOOKS} Đặt showsProduct là true ở cảnh 1. Lời giải nổ ra ngay ở giây 2,2 bằng cú Hard Cut sang STYLE 01 với phom phối, tóc và phụ kiện nâng tầm.`;

const SHOWCASE_GOAL = `MỤC TIÊU: chốt đơn Affiliate bằng gu thẩm mỹ Sunlit Atelier sang trọng & chân thật (100% clip AI Google Flow, không có sản phẩm thật trên tay nên TUYỆT ĐỐI không có cảnh chụp/quay cận vải thật và không bịa cảm giác cầm/mặc thật). Thuyết phục người mua bằng: (1) cú chuyển mình gọn sắc từ bộ Base Tối Giản sang trọn set đồ ở giây 2,2, (2) cú sải bước dứt khoát thấy rõ tỷ lệ eo–chân và độ rủ vật lý dưới vệt nắng cửa sổ, và (3) mẹo chọn giày/túi/hoàn cảnh diện nâng giá trị bộ đồ. Sản phẩm chính là sản phẩm đầu tiên trong mục SẢN PHẨM.

HOOK (cảnh 1, 2,2s): viết ngắn, trúng bài toán mặc đẹp của người mua. Chọn MỘT kiểu:
${hookMenu(['niche', 'pain', 'mood', 'loop', 'myth'])}
Cảnh 1 chưa mặc set sản phẩm nên chữ hook phải là câu hỏi hoặc lời hẹn về dịp/bảng màu, KHÔNG viết như đang chỉ lỗi trên bộ đồ ở cảnh 1. CHỦ ĐỀ có món bị loại thì nhắc món đó trong chữ hook. Không mở đầu bằng tên brand hay giá.
${HOOK_SHOWCASE} Đặt showsProduct là false ở cảnh 1.`;

const LOOKS_TEXT = 'mỗi cảnh bản phối ("content") PHẢI có 1 dòng công thức tỷ lệ / phối chất liệu siêu gọn 4–7 từ đặt ở vùng tường sáng phía trên đầu để kích hoạt nút LƯU (KHÔNG ghi "Look 1:" hay "Style 01:", KHÔNG dấu sao, KHÔNG emoji, KHÔNG bịa chất vải ngoài "Điểm được nói"; ví dụ: "Sơ vin lệch + quần xếp ly: gọn eo", "Váy lụa + boots nhăn: tôn chân", "Phối hồng phấn + nâu trầm: sang hẳn").';
const SHOWCASE_TEXT = 'cảnh 2 và cảnh 3 ("content") mỗi cảnh viết 1 dòng ngắn 4–7 từ (KHÔNG dấu sao, KHÔNG emoji, KHÔNG giả vờ review/sờ chất vải thật): cảnh 2 nêu điểm đắt về tỷ lệ phom dáng hoặc bảng màu nhìn thấy trên hình (bám đúng "Điểm được nói", VD: "Chiết eo cao + ống suông: thanh mảnh"); cảnh 3 nêu một ý KHÁC HẲN cảnh 2 (không diễn đạt lại cùng công thức): mẹo phối giày/túi nâng tầm hoặc dịp diện hợp nhất (VD: "Đi cùng slingback ánh bạc hợp tiệc tối").';
const TAG_RULE = `tag: nhãn hoàn cảnh diện tối đa 2–3 từ VIẾT HOA hiện bên dưới chữ ký STYLE 01..03 / BRAND ở lề trái cho từng cảnh "content" (ví dụ: "ĐI LÀM", "CAFE SÁNG", "HẸN HÒ", "TIỆC TỐI", "TẾT"); luôn điền nhãn ngắn hợp vibe từng bản phối để hoàn thiện bố cục Editorial.`;
const ctaRule = (speaker: string) => `ctaText (BẮT BUỘC, mọi kiểu video): 1 câu siêu ngắn tối đa 8 từ hiện ở 1,5 giây cuối ngay trên video, giọng stylist hỏi chuyện tự nhiên (có thể kèm 0–1 emoji), là câu buộc người xem chọn một trong hai phe hoặc kể tình huống của mình, bám đúng nội dung video. ${commentTriggers(speaker)}`;

const ACCESSORIES_SAFE = `Phụ kiện bắt buộc đủ 4 lớp chuẩn Editorial Lookbook (nâng outfit lên đẳng cấp stylist riêng nhưng TUYỆT ĐỐI không che mặt trước món chính):
  - Tóc & phụ kiện đầu: đổi kiểu rõ rệt khỏi kiểu kẹp gọn ở cảnh 1 và khác nhau giữa các bản phối (tóc xõa uốn lơi cài kính râm oval trên đỉnh đầu, buộc nửa đầu thắt nơ ruy băng mảnh, búi thấp thanh lịch kèm kẹp kim loại tối giản, đội mũ beret dạ / mũ lưỡi trai washed) — LUÔN giữ đúng màu tóc gốc của nhân vật.
  - Giày định hình phong cách (tránh sneaker trắng trơn đơn điệu): boots da cao cổ nhăn (slouchy knee-high boots), giày Mary Jane mũi vuông + tất cổ ngắn, slingback mũi nhọn da bóng, loafer da lộn (suede), ballet flats quai mảnh.
  - Túi có cấu trúc đẹp đặt gọn bên hông: túi da dáng bán nguyệt (crescent bag), túi baguette da bóng, túi bucket da lộn, hoặc túi tote nhỏ buộc khăn lụa ở quai — CẤM túi đeo chéo cắt ngang ngực che mặt trước món chính.
  - Điểm nhấn tinh tế: thắt lưng da mảnh khóa kim loại (khi sơ vin / sơ vin nửa vạt), khuyên tai ánh vàng/bạc tối giản, đồng hồ mặt vuông dây da mảnh — CẤM khăn choàng to hay áo khoác cài kín che mất món chính.`;

const STYLIST_LOOKS = `LUẬT STYLIST ĐỘC BẢN CỦA KÊNH (mỗi bản phối phải thể hiện rõ sự "lột xác nhờ tư duy tỷ lệ & chất liệu" so với cảnh 1 mặc cơ bản):
- CẤM combo an toàn nhàm chán: cấm "áo + quần tây đen trơn", cấm "áo + quần jean xanh + sneaker trắng" không điểm nhấn. Nếu phối jeans hay quần âu thì PHẢI có thủ thuật stylist rõ rệt (quần âu cạp cao xếp ly sâu + sơ vin nửa vạt lộ thắt lưng da khóa vàng + giày mũi nhọn; jeans ống suông wash xám khói + giày Mary Jane + túi cùng một tông nhấn).
- Chơi TƯƠNG PHẢN CHẤT LIỆU (chữ ký thẩm mỹ của kênh): ghép món chính với chất liệu tạo chiều sâu ánh sáng — chân váy lụa satin rủ, da lộn (suede), tweed, chân váy xếp ly sắc nét, denim xẻ tà đứng form. Món mềm đi cùng món có cấu trúc luôn tạo cảm giác đắt tiền.
- Bảng màu Editorial có chủ đích (tối đa 3 màu/look + quy tắc Sandwich lặp màu giày–túi/phụ kiện): kết hợp bảng trung tính ấm (kem bơ – nâu espresso – xám than) với ít nhất 1–2 bản phối có điểm nhấn màu sang; các bản phối trong video dùng màu nhấn KHÁC NHAU (chọn theo màu món chính: xanh navy, xanh olive, vàng bơ, nâu cognac, xanh khói, hồng đất, ánh bạc, đỏ burgundy…).
- Trải đều đúng 3 hoàn cảnh diện khác biệt rõ dáng & khác sắc độ: (1) Smart-Chic thanh lịch hiện đại, (2) Feminine / Romantic mềm mại có chiều sâu chất liệu, (3) Editorial Statement phá cách vừa đủ để ép người xem bấm Lưu ngay.
- ${ACCESSORIES_SAFE}`;

const STYLIST_SHOWCASE = `LUẬT STYLIST NÂNG TẦM SET ĐỒ:
- Biến set đồ trông đắt giá gấp đôi nhờ chọn giày, túi và trang sức có độ tương phản chất liệu tinh tế (da bóng, da lộn, kim loại mảnh), lặp lại sắc độ chủ đạo trong tối đa 3 màu hài hòa.
- ${ACCESSORIES_SAFE}`;

/** Đoạn khóa góc máy + không gian mở đầu mọi videoPrompt. `setting`: không gian người dùng nhập, thay hẳn phòng thay đồ mặc định. */
const frameEn = (setting = '') => `Phone on a tripod, locked off, straight on at waist height with a level lens, full body from head to shoes filling ~80% of the vertical frame height with compact headroom above her head and shoes close to the bottom edge, the woman centered in ${setting.trim() || 'a warm sunlit minimalist fitting atelier corner with a matte warm-alabaster wall graced by a soft diagonal morning sunbeam, honey-oak wood floor, and a slim walnut garment rack with neutral pieces tucked neatly in the far back-right corner, balanced neutral window daylight with soft realistic shadows and authentic iPhone camera texture'}. Preserve exact garment colors, neckline, buttons, fabric texture, hemline length, and patterns from the starting frame with zero morphing.`;
const FRAME_EN = frameEn();
/** JSON mẫu gửi cho AI, đổi đoạn không gian mặc định sang không gian người dùng nhập. */
const exampleJson = (example: unknown, setting: string) =>
  JSON.stringify(example, (_, v) => (typeof v === 'string' ? v.replaceAll(FRAME_EN, frameEn(setting)) : v), 2);

const SHARED_FRAME = `mở đầu videoPrompt bằng CÙNG một đoạn khóa góc máy và không gian giống nhau từng chữ (dịch phần không gian sang tiếng Anh nếu đang là tiếng Việt): "${FRAME_EN}"`;
const LOOKS_VIDEO = `Mỗi clip được tạo riêng bằng Frames to Video từ ảnh khung đầu đã ghép sẵn đồ (khi dựng, app tự cắt bỏ ~0,75–0,80s khởi động đầu để vào thẳng giữa đà chuyển động mượt). Với cảnh "hook" và cả 3 cảnh "content" (STYLE 01–03), ${SHARED_FRAME} Được xoay hẳn sang góc nghiêng trong chốc lát nhưng mặt phải trở lại ống kính; không quay lưng. Sau đoạn chung:
- Riêng cảnh "hook" (2,2s cắt từ giữa clip Flow 4s): tả đúng bộ đồ theo mục ĐỒ MẶC CẢNH 1 (không tự thêm croptop hay quần short khi hook nói về lỗi mặc); tả MỘT chuyển động mở đầu trong menu ở trên, kết bằng cú mồi dứt khoát trước vết cắt.
- Mỗi cảnh "content" (STYLE 01–03, 3,4s cắt từ clip Flow 4s; bản phối cuối 4,9s cắt từ clip 6s): chọn MỘT điểm nhấn, mỗi bản phối một kiểu KHÁC NHAU, bản phối cuối dùng kiểu mạnh nhất: ${ACCENT_MENU}. Giữ mặt trước món chính luôn thoáng rõ, máy khóa cứng không lia không zoom.`;
const SHOWCASE_VIDEO = `Mỗi clip được tạo riêng bằng Frames to Video từ ảnh khung đầu (cảnh 1 dùng thẳng Ảnh Base Tối Giản có sẵn; cảnh 2 và 3 dùng ảnh đã ghép trọn set đồ từ Ảnh Master; app tự cắt bỏ ~0,75–0,80s khởi động đầu của mọi clip). Với cả 3 cảnh, ${SHARED_FRAME} Được xoay hẳn sang góc nghiêng trong chốc lát nhưng mặt phải trở lại ống kính; không quay lưng. Sau đoạn chung:
- Cảnh 1 (hook, 2,2s cắt từ clip Flow 4s): nhân vật mặc bộ Base Tối Giản của stylist (${OFF_DUTY_BASE_EN} — TUYỆT ĐỐI không nhắc tới set sản phẩm trong cảnh này), tả MỘT chuyển động mở đầu trong menu ở trên, kết bằng cú mồi dứt khoát trước vết cắt.
- Cảnh 2 (chính diện tôn tỷ lệ, 3,2s cắt từ clip Flow 4s): đã lên trọn set đồ chính + phụ kiện, điểm nhấn là sải bước rồi dừng dứt khoát ("strides forward with two long confident steps and plants her front foot in a crisp stop, hair and fabric swinging past her"), khoe trọn phom mặt trước.
- Cảnh 3 (góc nghiêng nắng xiên & độ rủ vải, 3,2s + 1,5s CTA = 4,7s cắt từ clip Flow 6s): điểm nhấn KHÁC cảnh 2: xoay nghiêng rồi bật lại ("turns sharply to a full side profile, holds it for one beat, then snaps her head and shoulders back to the lens"), hoặc tung vải nếu set có váy dài/áo khoác mở, rồi kết bằng nụ cười đắc ý nhìn thẳng ống kính. Máy khóa cứng không lia không zoom.`;

export type CharacterInfo = {
  id: string; name: string; description: string; inFlow?: boolean;
  /** Ảnh Master (nền ghép bản phối) và Ảnh Base Tối Giản (cảnh mở đầu stylist trước giờ lên đồ) trong phòng Sunlit Atelier. */
  masterId?: string | null; homeId?: string | null;
};
export type ProductInfo = {
  id: string;
  name: string;
  price: string;
  facts: string;
  avoid: string;
  /** Mô tả hình ảnh thuần túy bằng tiếng Anh (màu, chất vải, dáng cổ, số cúc, chiều dài...) để giữ đúng hàng thật khi ghép Try-On và tạo video. */
  visualSpec?: string;
  /** Tên brand: nhãn cạnh hông của kiểu showcase. */
  brand?: string;
};

const clipped = (max: number) => z.string().transform((s) => s.trim().slice(0, max));

export const ScriptSchema = z.object({
  title: z.string().min(1).max(100),
  scenes: z.array(z.object({
    purpose: z.enum(PURPOSES).catch('content'),
    seconds: z.number().min(1).max(10),
    onScreenText: z.string().max(150).catch(''),
    /** Chữ bồi tùy chọn ở nửa sau cảnh Hook (không bắt buộc — mặc định rỗng). */
    subText: z.string().max(120).optional().catch(''),
    videoPrompt: z.string().min(1).max(2000),
    showsProduct: z.boolean(),
    mediaSource: z.enum(MEDIA_SOURCES).optional().catch('flow'),
    /** Gợi ý phối đồ & kiểu tóc/phụ kiện (tiếng Anh ngắn) cho từng bản phối để truyền thẳng vào fullTryOnPrompt. */
    stylingNote: clipped(1000).optional().catch(undefined),
    /** Tóm tắt outfit + phụ kiện bằng tiếng Việt để người dùng duyệt gu nhanh. */
    stylingSummary: clipped(500).optional().catch(undefined),
    /** 2–3 mã màu hex (#RRGGBB) chủ đạo của bản phối. */
    palette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(3).optional().catch([]),
    tag: z.string().max(40).optional().catch(undefined),
  })).min(2).max(10),
  caption: z.string().max(2200),
  captionOptions: z.array(z.string().max(300)).max(5).optional().catch([]),
  hashtags: z.array(z.string().max(60)).max(15),
  ctaText: z.string().max(80).optional().catch(undefined),
  hookOptions: z.array(z.string().max(150)).max(5).optional().catch([]),
});
export type Script = z.infer<typeof ScriptSchema>;

export type { HookMotionId };
export type HookMotionPreset = {
  id: HookMotionId;
  label: string;
  hint: string;
  looksOnly?: boolean;
};

/** 5 chuyển động mở đầu mang phong cách Editorial Stylist riêng của kênh (1 hành động vật lý mượt từ frame 0, không nhảy nhót sao chép). */
export const HOOK_MOTION_PRESETS: readonly HookMotionPreset[] = [
  { id: 'hand_wave', label: 'Sải bước & quét tay qua máy', hint: 'Bước tới rồi quét một tay ngang sát ống kính, che khung hình đúng lúc đổi đồ' },
  { id: 'curtain_open', label: 'Lắc đầu chê & mở màn', hint: 'Nhìn xuống bộ đồ, lắc đầu dứt khoát rồi bật mở hai cẳng tay đón cú đổi đồ' },
  { id: 'heel_kick', label: 'Phơi bày lỗi & hất gót', hint: 'Kéo căng vạt áo cho thấy rộng cỡ nào, thả ra, nhăn mũi rồi hất gót lấy đà' },
  { id: 'garment_play', label: 'Tung vải', hint: 'Tung mạnh mép váy / vạt áo cho vải xòe rộng rồi rơi xuống', looksOnly: true },
  { id: 'quick_wave', label: 'Chồm tới & ngoắc tay', hint: 'Chồm tới ống kính, ngoắc người xem lại gần rồi bật thẳng người dậy' },
];

/** Nhận diện kiểu chuyển động mở đầu đang khớp với videoPrompt. */
export function detectHookMotion(videoPrompt: string): HookMotionId | null {
  const s = videoPrompt.toLowerCase();
  if (!s.trim()) return null;
  if (/hand[- ]?wave|rolling her wrists|wrist[- ]?roll|wave across (?:upper-)?chest/.test(s)) return 'hand_wave';
  if (/curtain[- ]?reveal|crosses her wrists|cross(?:es|ing)? (?:both )?(?:arms|wrists).*open/.test(s)) return 'curtain_open';
  if (/back[- ]?kick|pops one heel|kicks? (?:one )?heel/.test(s)) return 'heel_kick';
  if (/flaring the skirt|swinging her (?:long )?sleeves|interacts with the (?:hero )?garment/.test(s)) return 'garment_play';
  if (/tiktok wave|raises one hand near face|wave.*face height/.test(s)) return 'quick_wave';
  return null;
}

/** Tạo nhanh videoPrompt cho Cảnh 1 (Hook 2,2s) theo đúng ngôn ngữ hình thể Editorial Stylist riêng của kênh. */
export function buildHookVideoPrompt(
  id: HookMotionId,
  opts: { style: Style; setting?: string; productName?: string; stylingNote?: string; seconds?: number },
): string {
  const isShowcase = opts.style === 'showcase';
  const frame = frameEn(opts.setting);
  const outfit = isShowcase
    ? `Wearing ${OFF_DUTY_BASE_EN}.`
    : `Wearing ${opts.productName?.trim() ? `the hero garment (${opts.productName.trim()})` : 'the hero garment'} ${opts.stylingNote?.trim() || 'paired with high-waisted fitted cream ribbed knit lounge shorts showing off her long toned legs, hair effortlessly swept up in a messy-chic tortoiseshell claw clip with soft face-framing strands, minimalist tan leather flat slides, and zero accessories'}.`;

  const motionById: Record<HookMotionId, string> = {
    hand_wave:
      'Already walking forward from frame 0 with her eyes locked on the lens: she takes two quick confident steps toward the camera, raises one eyebrow, then swings one open palm across the frame in a sweeping hand-wave right in front of the lens, almost covering the picture as the clip ends.',
    curtain_open:
      'Already looking down at her outfit from frame 0: she shakes her head once with an unimpressed pout, snaps her eyes up to the lens, then throws both forearms open to the sides in a fast, snappy curtain-reveal gesture with a daring grin.',
    heel_kick:
      'Already moving from frame 0: she pinches one side of the hem at her waist and pulls it far out to show the fit, lets it drop, wrinkles her nose at the lens, then pops one heel and launches her whole body forward toward the camera as the clip ends.',
    garment_play:
      'Already moving from frame 0 with her eyes on the lens: she interacts with the hero garment, sweeping its hem out wide with one hand and letting go so the fabric flares open and falls, her eyebrows shooting up as she steps forward toward the camera.',
    quick_wave:
      'Already leaning in toward the lens from frame 0 with wide curious eyes: she raises one hand near face height and beckons the viewer closer, then springs back upright with a mischievous grin, her hair swinging as she launches forward toward the camera.',
  };

  return `${frame} ${outfit} ${motionById[id]}`.trim();
}

const EXAMPLE: Script = {
  title: 'Cách phối babydoll tôn tỷ lệ',
  hookOptions: [
    'Mặc babydoll *buông xuôi* dễ giống bầu 👀',
    'Babydoll mà mặc vầy là *nuốt dáng* 👀',
    'Áo babydoll *sai ở đâu* mà nhìn rộng? 👀',
  ],
  scenes: [
    {
      purpose: 'hook', seconds: 2.2, onScreenText: 'Mặc babydoll *buông xuôi* dễ giống bầu 👀', subText: '',
      videoPrompt: `${FRAME_EN} Wearing the hero babydoll top hanging completely loose over baggy wide-leg beige trousers that hide the waist, plain flat shoes, hair in a simple low ponytail, no bag and no jewelry. Already moving from frame 0, she pinches one side of the loose hem and pulls it far out to show how wide it is, stares down at it, then lets it drop and wrinkles her nose at the lens. She shakes her head once and pops one heel, her whole body launching forward toward the camera as the clip ends.`,
      showsProduct: true, mediaSource: 'flow', stylingNote: 'worn completely loose and untucked over baggy wide-leg beige trousers that hide the waist, plain flat shoes, simple low ponytail, no bag and no jewelry', stylingSummary: 'Bản sai: áo buông xuôi + quần thụng + giày bệt', palette: [], tag: '',
    },
    {
      purpose: 'content', seconds: 3.4, onScreenText: 'Sơ vin vạt trước + cạp cao: gọn eo', subText: '',
      videoPrompt: `${FRAME_EN} Already moving forward from frame 0, she strides toward the camera with two long confident steps and plants her front foot in a crisp stop, the straight trousers and her loose waves swinging past her. One hand lands on her tucked waist, she raises an eyebrow, then breaks into a wide proud grin, the front of the top unobstructed.`,
      showsProduct: true, mediaSource: 'flow',
      stylingNote: 'front hem half-tucked into high-waisted straight beige trousers with a slim tan leather belt, olive suede loafers, small olive suede bucket bag at her side, hair worn loose in soft waves, delicate gold hoop earrings',
      stylingSummary: 'Áo sơ vin vạt trước + quần be cạp cao + thắt lưng nâu + loafer & túi bucket xanh olive · tóc xõa uốn lơi',
      palette: ['#D8C7B2', '#6B7045', '#B98A5A'],
      tag: 'CAFE SÁNG',
    },
  ],
  caption: 'Đổi mỗi cách sơ vin mà nhìn khác hẳn, mẫu áo tui để ở link nha ✨',
  captionOptions: [
    'Đổi mỗi cách sơ vin mà nhìn khác hẳn, mẫu áo tui để ở link nha ✨',
    'Ai kêu mặc babydoll giống bầu đâu vào xem 3 bản phối này nha 👀',
    'Mấy bà team sơ vin hay team thả vạt? 🫶',
  ],
  hashtags: ['phoido', 'stylisttips', 'capsulewardrobe'],
  ctaText: 'Team sơ vin hay team thả vạt? 👀',
};

const SHOWCASE_EXAMPLE: Script = {
  title: 'Set kem phối phụ kiện xanh navy',
  hookOptions: [
    'Tết *miền Nam* mặc sao sang mà vẫn mát ✨',
    'Bảng màu *nịnh da* nhất mùa lễ năm nay ✨',
    'Đổi đúng *tông phụ kiện* set đồ sang hẳn 👀',
  ],
  scenes: [
    {
      purpose: 'hook', seconds: 2.2, onScreenText: 'Tết *miền Nam* mặc sao sang mà vẫn mát ✨', subText: '',
      videoPrompt: `${FRAME_EN} Wearing ${OFF_DUTY_BASE_EN}. Already moving from frame 0, she leans in toward the lens with wide curious eyes, raises one hand near her face and beckons the viewer closer, then springs back upright with a mischievous grin, her whole body launching forward toward the camera as the clip ends.`,
      showsProduct: false, mediaSource: 'flow', stylingNote: '', stylingSummary: '', palette: [], tag: '',
    },
    {
      purpose: 'content', seconds: 3.2, onScreenText: 'Tông kem chấm navy: sáng và gọn', subText: '',
      videoPrompt: `${FRAME_EN} Wearing the complete hero outfit set, already moving forward from frame 0, she strides toward the camera with two long confident steps and plants her front foot in a crisp stop, hair and fabric swinging past her. Her chin lifts and a surprised smile turns into a proud grin straight at the lens, the front of the outfit unobstructed.`,
      showsProduct: true, mediaSource: 'flow',
      stylingNote: 'paired with navy pointed-toe slingback heels, structured cream top-handle handbag tucked neatly at her side, sleek low bun with minimalist gold hairpin, delicate gold hoop earrings',
      stylingSummary: 'Set chính + slingback mũi nhọn navy + túi xách tay kem · búi thấp cài trâm vàng mảnh',
      palette: ['#F5F0E6', '#22304A', '#C9A97E'],
      tag: 'CHÚC TẾT',
    },
  ],
  caption: 'Tông kem đi cùng phụ kiện navy nhìn sáng mà gọn hẳn ✨',
  captionOptions: [
    'Tông kem đi cùng phụ kiện navy nhìn sáng mà gọn hẳn ✨',
    'Tết miền Nam mà vẫn muốn sang thì thử tông này nè, mẫu tui để ở link nha 🧧',
    'Mùng 1 mấy bà chọn tông sáng hay tông đỏ? 🫶',
  ],
  hashtags: ['phoido', 'setdotet', 'stylisttips'],
  ctaText: 'Mùng 1: team tông sáng hay team đỏ? 🧧',
};

/** Lệnh viết kịch bản theo bản sắc riêng Sunlit Fitting Atelier của kênh. */
export function buildScriptPrompt(o: {
  topic: string; seconds: number; channel: string; style: Style; setting: string;
  character?: CharacterInfo; products: ProductInfo[]; forChat?: boolean; today?: Date;
  /** Bản phối của các video gần nhất trong kênh, để AI không lặp màu và phụ kiện. */
  recentLooks?: string[];
}) {
  const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => `  - ${l}`).join('\n') || '  (không có)';
  const product = o.products.map((p) => [
    `• ${p.name}${p.brand?.trim() ? ` (brand: ${p.brand.trim()})` : ''}${p.price ? ` — giá: ${p.price}` : ''}`,
    p.visualSpec?.trim() ? `  Mô tả hình ảnh gốc (visualSpec): ${p.visualSpec.trim()}` : '',
    `  Điểm được nói:\n${lines(p.facts)}`,
    `  Không được nói:\n${lines(p.avoid)}`,
  ].filter(Boolean).join('\n')).join('\n');
  const walk = o.style === 'walk', looks = o.style === 'looks', showcase = o.style === 'showcase', fixed = isFixedTiming(o.style);
  const lookCount = lookCountFor(o.seconds);
  const totalSec = looks ? looksTotal(lookCount) : showcase ? SHOWCASE_TOTAL : o.seconds;
  const today = o.today ?? new Date();
  const occasions = upcomingOccasions(today);
  const T = LOOKS_TIMING, S = SHOWCASE_TIMING;
  const speaker = o.character?.name.trim() || 'mình';

  const goal = walk ? WALK_GOAL : looks ? LOOKS_GOAL : showcase ? SHOWCASE_GOAL : `MỤC TIÊU: người đang lướt phải dừng lại ngay giây đầu vì nhận được góc nhìn phối đồ có gu của một Personal Stylist. Nếu chủ đề chỉ là tên một sản phẩm, hãy tự tìm bài toán tỷ lệ/dịp mặc mà người mua món đó hay lúng túng nhất rồi giải quyết gọn đẹp.

HOOK (cảnh 1): chọn MỘT kiểu hợp chủ đề nhất.
- Bắt lỗi mặc đại: chỉ thẳng 1 lỗi tỷ lệ hay gặp khiến món đồ bị dìm dáng.
- Câu hỏi đúng dịp: chữ là đúng câu người xem đang phân vân ("Tất niên công ty mặc gì vừa lịch sự vừa trẻ?").
- Con số cụ thể: "1 áo sơ mi, 3 hoàn cảnh diện khác hẳn".
- Kết quả trước: bản phối đắt giá nhất hiện ngay, rồi giải mã từng lớp phối.`;

  const story = walk ? 'Outfit có mặt trọn vẹn ngay từ cảnh 1 và giữ nguyên tới hết.'
    : looks ? 'Hai bản phối liền nhau phải khác dáng (dài rồi ngắn, suông rồi chiết eo) và khác sắc độ (sáng ấm rồi nhấn màu trầm) để tạo hiệu ứng thị giác rõ nét; mỗi bản phối gắn với một hoàn cảnh diện cụ thể.'
    : showcase ? 'Cả 2 cảnh sau cảnh hook là cùng MỘT set đồ (chính diện rồi góc nghiêng hẳn), toàn bộ tạo bằng AI Google Flow.'
    : `Mỗi cảnh phải cho người xem thêm MỘT giá trị phối đồ mới; bỏ cảnh chỉ đứng tạo dáng vô nghĩa. Outfit được chốt phải xuất hiện trước giây ${Math.round(o.seconds * 0.75)}.`;

  const req1 = looks
    ? `Chia ĐÚNG ${lookCount + 1} cảnh (100% clip AI Google Flow, TUYỆT ĐỐI KHÔNG dùng "product", "real_photo" hay "cta" vì kênh làm Affiliate không có sản phẩm thật trên tay): cảnh 1 là hook "Mặc Cơ Bản Chưa Phối" (purpose "hook", seconds là ${T.hook}, mediaSource "flow", showsProduct là true); sau đó là đúng ${lookCount} bản phối nâng tầm (${lookCount} bản phối STYLE 01–03, purpose "content", mediaSource "flow", showsProduct là true; bản phối 1 seconds là ${T.firstLook}, các bản phối sau seconds là ${T.look}).`
    : showcase
    ? `Chia ĐÚNG 3 cảnh theo thứ tự (100% clip AI Google Flow, TUYỆT ĐỐI KHÔNG dùng "product", "real_photo" hay "cta" vì kênh làm Affiliate không có sản phẩm thật trên tay): hook Base Tối Giản (purpose "hook", seconds là ${S.hook}, mediaSource "flow", showsProduct là false); chính diện tôn tỷ lệ (purpose "content", seconds là ${S.content}, mediaSource "flow", showsProduct là true); góc nghiêng nắng xiên & độ rủ (purpose "content", seconds là ${S.content}, mediaSource "flow", showsProduct là true).`
    : `Chia 4–5 cảnh (100% clip AI Google Flow, mediaSource luôn là "flow" cho mọi cảnh, KHÔNG dùng "real_photo"). seconds của mỗi cảnh CHỈ được là 2.5, 3 hoặc 3.5; cảnh 1 dài 2.5–3 giây; cảnh cuối dài 3.5 giây vì 1,5 giây cuối app hiện ctaText đè lên. Tổng seconds gần ${o.seconds} giây (chênh tối đa 2 giây). Mỗi cảnh phải có thông tin MỚI nhìn thấy được (món đồ, cách mặc hoặc dịp khác); hai cảnh cùng bộ đồ cùng một ý thì gộp lại, không lặp lại lỗi đã nói. purpose chỉ được là: "hook" (cảnh 1), "content" (diễn biến), "cta" (cảnh cuối: công thức phối; không kêu gọi mua, không "xem ngay").`;

  return `Bạn là Personal Stylist & đạo diễn sáng tạo cho kênh video ngắn dọc 9:16 làm Affiliate thời trang với bản sắc độc quyền "Sunlit Fitting Atelier" (sang trọng, tinh tế, thực tế, KHÔNG sao chép các kênh mặc đồ ngủ nhảy TikTok).

KÊNH: ${o.channel}
CHỦ ĐỀ: ${o.topic}
ƯU TIÊN CAO NHẤT — BÁM CHỦ ĐỀ: mọi chi tiết người dùng đã tả trong CHỦ ĐỀ (bản sai, món bị loại và lý do, món được chốt, trình tự, chiều cao, dịp mặc) phải thấy được trên hình hoặc chữ. Luật phong cách bên dưới mâu thuẫn với CHỦ ĐỀ thì theo CHỦ ĐỀ, trừ số cảnh, seconds, "Không được nói" và các điều cấm bịa thông tin.
HÌNH KHỚP CHỮ: hình cảnh 1 phải cho thấy đúng điều chữ hook nói. Hook nêu vấn đề thì cảnh 1 đang ở trong vấn đề đó, CHƯA mặc sẵn lời giải; các cảnh sau phải giải quyết đúng vấn đề ấy.
ĐỘ DÀI: khoảng ${totalSec} giây.
MÙA VỤ: hôm nay là ${ddmmyyyy(today)}.${occasions.length ? ` Các dịp sắp tới: ${occasions.join(', ')}. CHỦ ĐỀ không nêu dịp thì ưu tiên dịp gần nhất hợp với món đồ.` : ''}
KHÔNG GIAN CHỮ KÝ: ${o.setting.trim() || (fixed ? DEFAULT_ROOM_VI : 'bạn tự chọn một không gian sáng thoáng có gu, ánh sáng tự nhiên trung tính hợp trang phục')}. Giữ xuyên suốt không gian để khóa nhận diện thương hiệu kênh.${o.setting.trim() ? ' Đây là không gian người dùng đã chọn: tả đúng nơi này bằng tiếng Anh trong MỌI videoPrompt; những chỗ bên dưới nhắc Sunlit Atelier, phòng thay đồ hay vệt nắng thì thay bằng không gian này.' : ''}
NHÂN VẬT: ${o.character ? `${o.character.name} — Personal Stylist ảo do AI tạo với vẻ đẹp tự nhiên, thần thái điềm tĩnh có gu. ${o.character.description}` : 'không có nhân vật; clip chỉ có không gian và trang phục.'}
GIỌNG VĂN: xưng "${speaker}" / "tui" / "mình", gọi người xem là "mấy bà", "bạn" hoặc "cả nhà". Tinh tế, gần gũi, thẳng thắn đúng chất một stylist có gu đang chỉ mẹo mặc đẹp cho bạn thân — KHÔNG viết kiểu AI sách giáo khoa hay sến sẩm quảng cáo. Có thể dùng khẩu ngữ tự nhiên vừa phải ("ổn áp", "đỡ dừ", "nè", "quá trờiii", "Nôn Tết chưaaaa"). Cấm tuyệt đối: "công thức của ${speaker}", "cực xinh", "siêu hot", "must-have", "hack dáng", "sang chảnh", "chanh sả", "siêu phẩm", "đỉnh của chóp", "nàng thơ", "gái xinh", "xem ngay", "mua ngay". Không chê cơ thể thô bạo (viết "nhìn thanh thoát / gọn eo / tôn tỷ lệ chân", không viết "che chân ngắn / béo bụng").
SẢN PHẨM:
${product || '(không có)'}
${o.recentLooks?.length ? `
BẢN PHỐI CỦA CÁC VIDEO GẦN ĐÂY TRONG KÊNH (dữ liệu tham khảo; KHÔNG lặp lại màu nhấn, giày, túi và công thức phối đã dùng ở đây, trừ khi CHỦ ĐỀ yêu cầu):
${o.recentLooks.map((l) => `- ${l}`).join('\n')}
` : ''}
ĐỊNH DẠNG: 100% các cảnh đều là clip video AI tạo bằng Google Flow (tối đa 8 giây/clip — kênh làm Affiliate không có sản phẩm thật trên tay nên KHÔNG BAO GIỜ có cảnh quay/chụp cận sản phẩm thật). ${STYLE_FORMAT[o.style]} Chữ trên màn hình (câu Hook + dòng công thức tỷ lệ ngắn trên từng cảnh) và hình ảnh phải trao đủ giá trị stylist khiến người xem muốn bấm LƯU ngay cả khi tắt tiếng.

${goal}
Cấm câu chung chung kiểu "Gợi ý outfit cực xinh", "Outfit hôm nay", "Set đồ siêu hot".

CÂU CHUYỆN: ${STYLE_STORY[o.style]} ${story}
${looks ? `\n${STYLIST_LOOKS}\n` : showcase ? `\n${STYLIST_SHOWCASE}\n` : ''}
YÊU CẦU:
1. ${req1}
2. onScreenText: tiếng Việt ngắn gọn, sắc sảo như biên tập viên thời trang gõ trên video — đọc lướt 1 giây là hiểu ngay giá trị, không viết hoa toàn bộ, không mùi quảng cáo, có thể kèm 0–1 emoji tinh tế ở cuối cảnh 1. Cảnh 1 tối đa ${fixed ? 8 : 7} từ (kịp đọc trọn trong 2,2 giây), đặt 1 hoặc 2 từ khóa đắt nhất trong dấu sao để app tô màu điểm nhấn (ví dụ "Mặc babydoll *buông xuôi* dễ giống bầu 👀" hoặc "Phối blazer *sai quần* nhìn cứng hẳn"); ${looks ? LOOKS_TEXT : showcase ? SHOWCASE_TEXT : 'các cảnh khác tối đa 10 từ, không dùng dấu sao. Cảnh cuối là gợi ý phối ngắn dạng "món A + món B + món C".'}${fixed ? ' Riêng trường subText (chữ bồi tùy chọn ở nửa sau cảnh 1, tối đa 5 từ, không dấu sao): mặc định để chuỗi rỗng ""; CHỈ điền khi câu Hook thật sự cần 1 nhịp lật ngắn; các cảnh khác luôn để "".' : ''}
3. Chỉ nói về sản phẩm bằng "Điểm được nói". Tuyệt đối không nêu điều trong "Không được nói". Không bịa giá, khuyến mãi, chất liệu, số liệu hay đánh giá, kể cả cảm giác sờ/mặc hàng thật ("vải mát lạnh", "cầm nặng tay", "co giãn 4 chiều") nếu "Điểm được nói" không ghi.
4. TUYỆT ĐỐI không viết rằng nhân vật đã mua, đang cầm trên tay unbox, đã sờ vải hay mặc thử sản phẩm thật ngoài đời (đây là kênh Stylist Affiliate gợi ý cách phối).
5. videoPrompt: tiếng Anh, mô tả MỘT clip với ĐÚNG MỘT điểm nhấn chuyển động, đã lấy đà sẵn từ frame 0 (KHÔNG ghi mốc giây, KHÔNG nhảy TikTok hay quạt cổ tay): góc máy theo định dạng trên, động tác theo LUẬT ĐỘNG TÁC và NỐI CẢNH bên dưới, chi tiết đồ (bám đúng "visualSpec" nếu có và "Điểm được nói"), không gian Sunlit Atelier, ánh sáng cửa sổ trung tính. ${looks
    ? LOOKS_VIDEO.replaceAll(FRAME_EN, frameEn(o.setting))
    : showcase ? SHOWCASE_VIDEO.replaceAll(FRAME_EN, frameEn(o.setting))
    : 'Hành động đã diễn ra ngay từ khung hình đầu tiên (đang bước, đang với lấy món đồ, đang xoay người); không mở bằng tư thế đứng đơ. Mỗi clip tạo riêng nên các cảnh cùng một bộ đồ phải tả trang phục thống nhất. Hai cảnh liền nhau khác cỡ cảnh (toàn thân và trung cảnh — không tạo cảnh cận bàn tay vò vải). Cảnh 1 chừa trống phần tư phía trên khung hình để đặt chữ.'} Gọi nhân vật là "the woman"/"the man", KHÔNG mô tả khuôn mặt hay vóc dáng trong videoPrompt (app tự thêm). Không có chữ trên hình, không lời thoại.
${MOTION_RULE}
${LINK_RULE}
6. showsProduct: true nếu nhân vật mặc sản phẩm trong cảnh.
7. mediaSource, stylingNote, stylingSummary & palette: mediaSource LUÔN là "flow" cho mọi cảnh (không bao giờ dùng "real_photo"). stylingNote là chuỗi tiếng Anh ngắn ${looks ? 'cho cảnh "content" (STYLE 01–03): đủ cả 4 lớp theo LUẬT STYLIST (quần/váy phối kèm + giày + túi đặt bên hông + kiểu tóc mới giữ nguyên màu tóc + 1–2 trang sức/thắt lưng tinh tế không che áo); cho cảnh "hook": tả đủ áo/quần/váy, giày và tóc theo đúng mục ĐỒ MẶC CẢNH 1, khớp với videoPrompt cảnh 1' : showcase ? 'cho cảnh 2 và 3: đủ giày, túi đặt bên hông, kiểu tóc và trang sức nhỏ nâng tầm set đồ (giống nhau ở cảnh 2 và 3); cho cảnh "hook": để chuỗi rỗng "" (dùng thẳng Ảnh Base Model Off-Duty có sẵn)' : 'mô tả các món phối kèm, giày, túi và kiểu tóc/phụ kiện cho cảnh "content"'} để ghép ảnh khung đầu (Try-On); các cảnh khác để "". stylingSummary: tóm tắt bộ phối bằng tiếng Việt ngắn gọn (1 dòng) cho cảnh "content" (cảnh khác để ""). palette: mảng 2–3 mã màu hex "#RRGGBB" chủ đạo của bản phối cho cảnh "content" (cảnh khác để []).
8. caption & captionOptions: viết như một Stylist trẻ đăng TikTok/Reels chia sẻ gu ăn mặc — NGẮN, SẮC SẢO, GẦN GŨI, KHÔNG MÙI VĂN MẪU AI, KHÔNG GIẢ VỜ UNBOX HÀNG THẬT.
   - Độ dài: 1 câu thật ngắn (tối đa 20 từ, 140 ký tự), có thể kèm 0–1 emoji tinh tế.
${product ? '   - caption và ít nhất 1 captionOptions phải chỉ nhẹ chỗ xem sản phẩm bằng lời thường ("mẫu áo tui để ở link nha"); đây không tính là hối mua. Không nêu giá.\n' : ''}   - CẤM viết bài luận dài, CẤM "Công thức của ${speaker}: …", CẤM xin tim/follow hay hối mua.
   - captionOptions: mảng đúng 3 phương án theo 3 sắc thái KHÁC NHAU:
     (1) Nhận xét thẩm mỹ ngắn về bảng màu / tỷ lệ ("Tông kem chấm chút xanh olive nhìn dịu mà vẫn nổi ✨").
     (2) Chỉ nhẹ bí quyết lột xác món đồ ("Chỉ cần sơ vin lệch với đổi dáng quần cái nhìn thanh thoát hẳn 👀").
     (3) Rủ người xem chọn bản phối hợp gu ("Mấy bà hợp vibe thanh lịch của Style 01 hay cá tính kiểu 03 hơn? 🫶").
   - hashtags: 3–8 từ khóa, không dấu, không có ký tự #.
9. title: tên ngắn có gu cho video. hookOptions: mảng đúng 3 phương án chữ mở đầu (cảnh 1) với 3 cách nói KHÁC NHAU, nhưng cả 3 đều phải khớp với đồ mặc và hành động ở cảnh 1 (người dùng có thể đổi hook mà không đổi clip). Mỗi câu tối đa ${fixed ? 8 : 7} từ, có 1–2 từ khóa đắt nhất trong *dấu sao*. Lấy câu sắc nhất làm scenes[0].onScreenText.
${walk ? `${WALK_RULES}\n` : ''}10. ${fixed ? `${TAG_RULE} ` : ''}${ctaRule(speaker)}
${o.forChat ? `\nCHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm. Mẫu chỉ minh họa khuôn và đã rút gọn: số cảnh và seconds theo YÊU CẦU 1, KHÔNG chép lại món đồ, màu hay câu chữ trong mẫu:\n${exampleJson(showcase ? SHOWCASE_EXAMPLE : EXAMPLE, o.setting)}` : ''}`;
}

/** Đọc kết quả dán từ chatbot: chịu được rào \`\`\`json, chữ thừa trước/sau, dấu phẩy thừa cuối mảng/object. */
export function parseScript(text: string): { script: Script } | { error: string } {
  const r = parseAiJson(text, ScriptSchema);
  return 'data' in r ? { script: r.data } : r;
}

export const RestyleSchema = z.object({
  onScreenText: z.string().max(150).catch(''),
  tag: z.string().max(40).optional().catch(''),
  stylingNote: z.string().trim().min(1).transform((s) => s.slice(0, 1000)),
  stylingSummary: z.string().trim().min(1).transform((s) => s.slice(0, 500)),
  palette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(3).optional().catch([]),
  videoPrompt: z.string().min(1).max(2000).optional().catch(undefined),
});
export type RestyleResult = z.infer<typeof RestyleSchema>;

const RESTYLE_EXAMPLE: RestyleResult = {
  onScreenText: 'Váy lụa + boots nhăn: tôn chân',
  tag: 'HẸN HÒ',
  stylingNote: 'paired with cream satin lace-trim midi slip skirt, cognac slouchy knee-high boots, cognac suede bucket bag at her side, hair half-up with thin cream ribbon, delicate gold hoop earrings',
  stylingSummary: 'Chân váy lụa kem viền ren + boots nâu cognac cao cổ nhăn + túi bucket da lộn cùng tông · tóc buộc nửa đầu thắt nơ, khuyên tai vàng',
  palette: ['#F5F0E6', '#9A5B2E', '#C9A97E'],
  videoPrompt: `${FRAME_EN} Already moving from frame 0, she swings one hand down to the side of the satin skirt and sweeps it out wide, then lets go: the fabric flares open and falls against her boots as she plants her feet. She lifts her chin and breaks into a proud grin straight at the lens, the front of the garment fully visible.`,
};

/** Lệnh để AI thiết kế lại MỘT bản phối mới có gu hơn, không trùng các bản phối còn lại trong video. */
export function buildRestylePrompt(o: {
  topic: string; style: Style; setting: string;
  current: Pick<Scene, 'text' | 'stylingSummary' | 'stylingNote' | 'tag'>;
  others: Pick<Scene, 'stylingSummary' | 'stylingNote' | 'tag'>[];
  products: ProductInfo[]; note?: string;
}) {
  const p = o.products[0];
  const productLine = p
    ? `${p.name}${p.visualSpec?.trim() ? ` (${p.visualSpec.trim()})` : ''}${p.facts.trim() ? ` — ${p.facts.replace(/\s+/g, ' ').trim()}` : ''}`
    : o.topic;
  const otherLines = o.others
    .map((x, i) => `  - Bản phối khác ${i + 1}: ${x.stylingSummary || x.stylingNote || '(chưa mô tả)'}${x.tag ? ` [${x.tag}]` : ''}`)
    .join('\n') || '  (không có)';

  return `Bạn là Personal Stylist cho kênh thời trang Editorial 9:16 "Sunlit Fitting Atelier". Hãy thiết kế lại MỘT bản phối mới thật sự đắt mắt, tôn tỷ lệ và có chiều sâu chất liệu hơn để thay thế bản phối hiện tại.

CHỦ ĐỀ VIDEO: ${o.topic}
MÓN CHÍNH (bắt buộc giữ nguyên): ${productLine}
KHÔNG GIAN: ${o.setting.trim() || DEFAULT_ROOM_VI}
BẢN PHỐI HIỆN TẠI (chưa đủ ấn tượng — BỎ HẲN hướng phối này): ${o.current.stylingSummary || o.current.stylingNote || o.current.text || '(trống)'}
CÁC BẢN PHỐI KHÁC TRONG VIDEO (TUYỆT ĐỐI không trùng món phối, dáng đồ dưới hay bảng màu):
${otherLines}
${o.note?.trim() ? `YÊU CẦU RIÊNG CỦA NGƯỜI DÙNG: ${o.note.trim()}\n` : ''}
${o.style === 'showcase' ? STYLIST_SHOWCASE : STYLIST_LOOKS}

YÊU CẦU ĐẦU RA:
- onScreenText: tiếng Việt siêu gọn 4–7 từ, nêu đúng công thức phối / mẹo tỷ lệ đáng bấm LƯU nhìn thấy trên hình (VD: "Váy lụa + boots nhăn: tôn chân", "Sơ vin lệch + quần xếp ly: gọn eo"; KHÔNG ghi "Look N:" hay "Style N:", KHÔNG dấu sao, KHÔNG emoji, KHÔNG bịa cảm giác sờ chất vải thật).
- tag: 1–3 từ VIẾT HOA chỉ hoàn cảnh diện cạnh hông (VD: "HẸN HÒ", "TIỆC TỐI", "CAFE SÁNG", "ĐI LÀM").
- stylingNote: tiếng Anh ngắn, đủ 4 lớp (đồ phối kèm có chất liệu rõ + giày định hình phong cách + túi đặt gọn bên hông + kiểu tóc giữ nguyên màu tóc gốc + 1–2 phụ kiện tinh tế, không che mặt trước món chính).
- stylingSummary: tóm tắt đúng bộ đồ & phụ kiện đó bằng tiếng Việt ngắn gọn (1 dòng).
- palette: mảng 2–3 mã màu hex "#RRGGBB" chủ đạo của bản phối mới.
- videoPrompt: tiếng Anh, mở đầu bằng "${frameEn(o.setting)}" (dịch phần không gian sang tiếng Anh nếu đang là tiếng Việt) rồi tả ĐÚNG MỘT điểm nhấn hợp bộ đồ, chọn trong: ${ACCENT_MENU}. Không che mặt trước áo.
${MOTION_RULE}

CHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:
${exampleJson(RESTYLE_EXAMPLE, o.setting)}`;
}

export function parseRestyle(text: string): { result: RestyleResult } | { error: string } {
  const r = parseAiJson(text, RestyleSchema);
  return 'data' in r ? { result: r.data } : r;
}

/** Lệnh cho Gemini Vision đọc chính ảnh outfit mẫu (shop hoặc Pinterest) để chuyển hóa thành bản phối đúng nhận diện Sunlit Atelier của kênh. */
export function buildDescribeOutfitPrompt(o: {
  topic: string; mode: RefOutfitMode; setting: string; product?: ProductInfo;
}) {
  const p = o.product;
  const productLine = p ? `${p.name}${p.visualSpec?.trim() ? ` (${p.visualSpec.trim()})` : ''}` : o.topic;
  const imageNote = o.mode === 'shop'
    ? 'Ảnh đính kèm là ảnh mẫu của shop đang mặc sẵn sản phẩm chính và đã phối hoàn chỉnh.'
    : 'Ảnh 1 là sản phẩm chính (KHÓA CỨNG đúng màu sắc và kiểu dáng này); Ảnh 2 là ảnh outfit tham khảo (Pinterest/lookbook) dùng để mượn cấu trúc quần/váy, giày, túi, phụ kiện phối cùng Ảnh 1 (nếu màu đồ phối trong Ảnh 2 chọi với màu Ảnh 1, hãy tự điều chỉnh màu đồ phối/giày/túi trong mô tả & palette cho hài hòa với màu thật của Ảnh 1).';

  return `Bạn là biên tập viên thời trang cho kênh Sunlit Fitting Atelier. Hãy NHÌN KỸ ảnh đính kèm để mô tả ĐÚNG NHỮNG GÌ THẤY TRONG ẢNH (không tự bịa món đồ không có trong ảnh).

CHỦ ĐỀ VIDEO: ${o.topic}
SẢN PHẨM CHÍNH: ${productLine}
NGUỒN ẢNH: ${imageNote}
KHÔNG GIAN KHI TẠO VIDEO: ${o.setting.trim() || DEFAULT_ROOM_VI}

YÊU CẦU ĐẦU RA (JSON đúng khuôn):
- onScreenText: 1 dòng công thức phối / tỷ lệ siêu gọn 4–7 từ khớp đúng bộ đồ trong ảnh để người xem bấm LƯU (VD: "Quần suông cạp cao + mũi nhọn: kéo chân"; KHÔNG ghi "Look N:" hay "Style N:", KHÔNG dấu sao, KHÔNG emoji, KHÔNG bịa cảm giác sờ vải).
- tag: 1–3 từ VIẾT HOA chỉ hoàn cảnh diện cạnh hông (VD: "CAFE SÁNG", "HẸN HÒ", "ĐI LÀM", "DẠO PHỐ", "TIỆC TỐI").
- stylingSummary: tóm tắt đúng bộ đồ, giày, túi, kiểu tóc và phụ kiện thấy trong ảnh bằng tiếng Việt ngắn gọn (1 dòng).
- stylingNote: mô tả ngắn bằng tiếng Anh đúng các món phối kèm, giày, túi, phụ kiện thấy trong ảnh.
- palette: mảng 2–3 mã màu hex "#RRGGBB" đại diện chính xác bảng màu chủ đạo của outfit trong ảnh.
- videoPrompt: tiếng Anh cho Google Flow, mở đầu bằng "${frameEn(o.setting)}" (dịch phần không gian sang tiếng Anh nếu đang là tiếng Việt) rồi tả ĐÚNG MỘT điểm nhấn hợp bộ đồ trong ảnh, chọn trong: ${ACCENT_MENU}. Không che mặt trước áo/váy.
${MOTION_RULE}

CHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:
${exampleJson(RESTYLE_EXAMPLE, o.setting)}`;
}

/** Rút gọn tên sản phẩm nhiều chữ quảng cáo thành từ khóa tìm ảnh phối đồ đẹp trên Pinterest / Google Ảnh. */
export function outfitSearchUrls(raw: string) {
  const clean = cleanProductKeyword(raw, 5);
  const q = encodeURIComponent(`phối đồ ${clean || 'outfit'} nữ hàn quốc`.trim());
  return {
    pinterest: `https://www.pinterest.com/search/pins/?q=${q}`,
    google: `https://www.google.com/search?tbm=isch&q=${q}`,
  };
}

/** Đọc một khối JSON trong câu trả lời của AI rồi kiểm bằng `schema`. Lỗi trả bằng lời thường. */
export function parseAiJson<T>(text: string, schema: z.ZodType<T>): { data: T } | { error: string } {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0) return { error: 'Không thấy kết quả dạng JSON. Hãy copy toàn bộ câu trả lời của AI rồi dán lại.' };
  const broken = { error: 'Kết quả bị thiếu hoặc lỗi định dạng (có thể AI trả lời chưa hết). Hãy bảo AI "viết lại, chỉ trả về JSON" rồi dán lại.' };
  if (end <= start) return broken;
  let data: unknown;
  try {
    data = JSON.parse(text.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1'));
  } catch {
    return broken;
  }
  const r = schema.safeParse(data);
  if (!r.success) {
    const where = r.error.issues[0]?.path.join(' → ') || 'kết quả';
    return { error: `Kết quả thiếu hoặc sai ở: ${where}. Hãy bảo AI viết lại đúng khuôn JSON rồi dán lại.` };
  }
  return { data: r.data };
}

/**
 * Thời lượng mỗi cảnh (giây) theo nhịp cố định của kiểu đổi đồ/showcase, không tin số giây AI tự đặt.
 * Cảnh cuối dài thêm CTA_SEC để hiện câu mời bình luận trên chính clip đó.
 */
export function fixedSeconds(style: Style, purposes: Scene['purpose'][]): number[] {
  let contentIdx = 0;
  const secs = purposes.map((p) => {
    if (style === 'showcase') return p === 'hook' ? SHOWCASE_TIMING.hook : p === 'product' ? SHOWCASE_TIMING.product : SHOWCASE_TIMING.content;
    if (p === 'hook') return LOOKS_TIMING.hook;
    if (p === 'product') return LOOKS_TIMING.product;
    return contentIdx++ === 0 ? LOOKS_TIMING.firstLook : LOOKS_TIMING.look;
  });
  if (secs.length) secs[secs.length - 1] += CTA_SEC;
  return secs;
}

/**
 * Áp kịch bản vào bản nháp: thay toàn bộ cảnh bằng cảnh chưa có clip, giữ nhạc và lựa chọn nhân vật/sản phẩm,
 * rồi tự sinh lớp chữ Editorial (hook, STYLE 01..03 / BRAND, mẹo tỷ lệ, CTA).
 */
export function applyScript(d: Draft, s: Script, opts: { brand?: string } = {}): Draft {
  const fixed = isFixedTiming(d.style);
  // Kênh AI Affiliate không có hàng thật: lọc bỏ mọi cảnh 'cta' riêng lẻ, 'product' cận vải và 'real_photo'.
  const filtered = fixed
    ? s.scenes.filter((x) => x.purpose !== 'cta' && x.purpose !== 'product' && x.mediaSource !== 'real_photo')
    : s.scenes.filter((x) => x.mediaSource !== 'real_photo');
  const raw = filtered.length ? filtered : s.scenes;
  const secs = fixed ? fixedSeconds(d.style, raw.map((x) => x.purpose)) : raw.map((x) => Math.round(Math.min(10, Math.max(1.5, x.seconds)) * 2) / 2);
  const scenes: Scene[] = raw.map((x, i) => {
    // Kiểu showcase 1 set: cảnh hook luôn dùng thẳng Ảnh Base Tối Giản (chưa mặc set sản phẩm).
    const pureBaseHook = d.style === 'showcase' && x.purpose === 'hook';
    return {
      ...blankScene(),
      durationFrames: Math.round(secs[i] * FPS),
      text: x.onScreenText,
      subText: x.purpose === 'hook' ? (x.subText?.trim() ?? '') : '',
      hookMotion: x.purpose === 'hook' ? detectHookMotion(x.videoPrompt) : null,
      purpose: x.purpose,
      videoPrompt: x.videoPrompt,
      showsProduct: pureBaseHook ? false : x.showsProduct,
      mediaSource: 'flow',
      stylingNote: pureBaseHook ? '' : (x.stylingNote ?? ''),
      stylingSummary: x.stylingSummary?.trim() ?? '',
      palette: x.palette ?? [],
      tag: fixed ? (x.tag ?? '').trim() : '',
    };
  });
  const ctaText = s.ctaText?.trim() ?? '';
  const hookFirst = scenes[0]?.text.trim();
  const hookOptions = [...new Set([hookFirst, ...(s.hookOptions ?? []).map((h) => h.trim())].filter(Boolean))].slice(0, 4);
  const captionFirst = s.caption.trim();
  const captionOptions = [...new Set([captionFirst, ...(s.captionOptions ?? []).map((c) => c.trim())].filter(Boolean))].slice(0, 4);
  const next: Draft = {
    ...d, scenes, ctaText, hookOptions, caption: s.caption, captionOptions,
    hashtags: s.hashtags.map((h) => h.replace(/^#+/, '').trim()).filter(Boolean),
  };
  return { ...next, textAuto: true, textClips: buildTextClips(next, opts.brand) };
}

/**
 * Phần bối cảnh dùng chung cho mọi prompt ghép đồ.
 * - Trong phòng (mặc định): sửa thẳng trên Image 1, khóa nguyên background của ảnh đó.
 * - Ở ngoài (`outdoorSetting` có chữ): tạo ảnh mới, thay background bằng nơi đã nhập.
 */
function tryOnScene(pronoun: string, outdoorSetting?: string) {
  const place = outdoorSetting?.trim();
  if (place) return {
    open: 'Generate a brand-new candid 9:16 full-body lookbook photograph (create a fresh new image; do NOT return any reference image unchanged). Use Image 1 ONLY for the person\'s identity.',
    background: `Background (REPLACE): completely remove the room of Image 1 and place the person in this location: ${place}. Match the light direction, shadows, and perspective on the person to this location, with a level waist-height camera.`,
    look: `natural light of the location, accurate true-to-life garment colors, full body filling ~80% of frame height with shoes near the bottom edge and compact ~15% uncluttered space above ${pronoun} head`,
  };
  return {
    open: `Edit Image 1: keep it as the base photograph and change ONLY ${pronoun} outfit, shoes, accessories, hairstyle, and pose. Output one vertical 9:16 full-body photo taken in the same spot, by the same camera, at the same moment of the day.`,
    background: 'Background lock (from Image 1 — HIGHEST PRIORITY): keep the background of Image 1 exactly as it is — same walls, floor, windows, curtains, furniture, props, object positions, light direction, and light patterns. Do NOT redraw, restyle, relight, blur, add, remove, or move anything in the room. Same camera position, height, angle, framing, crop, and person scale as Image 1. Only the shadows cast by the person may change to follow the new outfit and pose. Fill any area uncovered by the outfit change with the matching wall or floor of Image 1.',
    look: 'same lighting and exposure as Image 1, accurate true-to-life garment colors',
  };
}

/**
 * Prompt chuyển nguyên outfit từ ảnh mẫu đẹp (Shop / Pinterest) sang nhân vật trên nền ảnh Master (Outfit Transfer).
 * - mode 'shop' (2 ảnh): Image 1 = Ảnh Master nhân vật, Image 2 = Ảnh mẫu của shop mặc sẵn sản phẩm + phối đẹp.
 * - mode 'inspo' (3 ảnh): Image 1 = Ảnh Master nhân vật, Image 2 = Ảnh sản phẩm chính, Image 3 = Ảnh outfit tham khảo Pinterest/lookbook.
 */
export function fullOutfitTransferPrompt(
  mode: RefOutfitMode,
  product?: ProductInfo,
  options?: { outdoorSetting?: string; subject?: 'woman' | 'man'; extraNote?: string },
) {
  const subject = options?.subject === 'man' ? 'man' : 'woman';
  const pronoun = subject === 'man' ? 'his' : 'her';
  const spec = product?.visualSpec?.trim() ? ` (${product.visualSpec.trim()})` : '';
  const productDesc = product ? `${product.name}${spec}` : 'the hero garment';
  const place = tryOnScene(pronoun, options?.outdoorSetting);

  if (mode === 'shop') {
    return [
      `${place.open} Use Image 2 ONLY as the complete outfit reference.`,
      place.background,
      `Complete outfit transfer (from Image 2): completely replace ${pronoun} original base outfit from Image 1 (keep zero clothing items from Image 1) and dress the ${subject} in the EXACT complete outfit and ALL accessories worn by the model in Image 2 — including the hero garment (${productDesc}), bottoms/skirt, layering, shoes, socks, handbag (placed neatly at ${pronoun} side), belt, headwear/hat, hair accessories, eyewear, watch, and jewelry. Faithfully replicate every fabric texture, color shade, neckline, buttons, stitching, hemline length, and silhouette from Image 2. Completely discard the model's face, body, background, lighting, warm/golden color cast, shadows, and any text, price tags, logos, or watermarks from Image 2.`,
      `Identity consistency (from Image 1): keep 100% of the ${subject}'s face, original hair color, exact body proportions, styled with a similar hairstyle vibe to Image 2 while strictly keeping ${pronoun} original hair color from Image 1. Relaxed editorial lookbook stance (weight gently shifted onto one hip with one foot stepped slightly forward, shoulders relaxed, arms loose with natural space from ${pronoun} waist — NOT standing stiffly at attention, keeping the front of the main garment completely uncovered).`,
      options?.extraNote?.trim() && `Additional adjustment: ${options.extraNote.trim()}.`,
      `Natural draping and realistic three-dimensional folds where the fabric meets the body. Candid iPhone smartphone photo texture, authentic natural skin texture matching Image 1 evenly from face to arms and legs (not airbrushed plastic AI skin, zero warm/yellowish cast, zero lighting bleed from Image 2), ${place.look}. No text, no watermark.`,
    ].filter(Boolean).join('\n\n');
  }

  return [
    `${place.open} Use Image 2 ONLY for the exact hero garment, and Image 3 ONLY for the styling silhouette and accessories.`,
    place.background,
    `Hero garment (from Image 2 — STRICT COLOR LOCK): extract ONLY the hero garment shown in Image 2 (${productDesc}) — faithfully replicate its exact color shade, fabric texture, neckline shape, sleeve length, fit, buttons, stitching, hemline length, and pattern/logo with ZERO color shift and zero redesign. Ignore any other clothing items, shoes, bags, or accessories worn in Image 2.`,
    `Co-ordinated styling & full accessories (from Image 3): completely replace ${pronoun} original base outfit from Image 1 and pair the hero garment from Image 2 with the COMPLETE outfit and ALL accessories worn in Image 3 — copy the exact cut, fabric types, proportions, and styling details of the bottoms/skirt, layering (keeping the front of the Image 2 garment fully visible), shoes, socks, handbag (placed neatly at ${pronoun} side so NO strap or scarf covers the hero garment), belt, headwear/hat, hair accessories, eyewear, watch, jewelry, and hairstyle vibe from Image 3. IMPORTANT COLOR HARMONIZATION: NEVER change the color of the hero garment from Image 2; instead, if the colors of the bottoms, shoes, bag, or accessories in Image 3 clash with the hero garment's color in Image 2, automatically recolor those supporting pieces from Image 3 into a chic, harmonious stylist palette (max 3 cohesive colors, e.g. complementary neutrals like cream, charcoal, chocolate brown, black, or denim, with shoes/bag echoing a unifying tone) while keeping their exact silhouette, fabric texture, and styling details from Image 3. Completely discard the person's face, body, background, lighting, warm/golden color cast, outdoor shadows, and any text or watermarks from Image 2 and Image 3.`,
    `Identity consistency (from Image 1): keep 100% of the ${subject}'s face, original hair color, exact body proportions, with a relaxed natural lookbook stance (weight gently shifted onto one hip with one foot stepped slightly forward, shoulders relaxed, arms loose with natural space from ${pronoun} waist — NOT standing stiffly with arms glued to ${pronoun} thighs).`,
    options?.extraNote?.trim() && `Additional adjustment: ${options.extraNote.trim()}.`,
    `Natural draping and realistic three-dimensional folds where the fabric meets the body. Candid iPhone smartphone photo texture, authentic natural skin texture matching Image 1 evenly from face to arms and legs (not airbrushed plastic AI skin, zero warm/yellowish cast, zero lighting bleed from Image 2 or Image 3), ${place.look}. No text, no watermark.`,
  ].filter(Boolean).join('\n\n');
}

/** Prompt ghép ảnh sản phẩm thật (Image 2) vào nhân vật & nền ảnh Master (Image 1) cho cảnh Unstyled Hook hoặc các bản phối STYLE 01–03. */
export function fullTryOnPrompt(
  product: ProductInfo,
  stylingNote = '',
  options?: { outdoorSetting?: string; subject?: 'woman' | 'man'; atHome?: boolean },
) {
  const subject = options?.subject === 'man' ? 'man' : 'woman';
  const pronoun = subject === 'man' ? 'his' : 'her';
  const spec = product.visualSpec?.trim() ? ` (${product.visualSpec.trim()})` : '';
  const place = tryOnScene(pronoun, options?.outdoorSetting);

  // Cảnh mở đầu có ghi rõ đồ mặc (ví dụ bản sai mà hook đang nói) thì mặc đúng như vậy; để trống mới dùng bộ Off-Duty mặc định.
  const beforeStyling = stylingNote.trim()
    ? `in this exact plain "before styling" outfit: ${stylingNote.trim()}. Wear the garment directly on ${pronoun} body (do NOT hold it on a hanger), show the described fit and proportions clearly, and do not make the outfit look more styled than described`
    : `in a chic, tasteful "model off-duty before styling" look — wear it directly on ${pronoun} body (do NOT hold it on a hanger): keep ${pronoun} hair effortlessly swept up in a messy-chic tortoiseshell claw clip with soft face-framing strands, minimalist tan leather flat slides, and zero jewelry or handbag (if Image 2 is a top, pair it with the high-waisted fitted cream ribbed knit lounge shorts from Image 1 showing off her long toned legs; if Image 2 is a bottom or skirt, pair it with the sleek fitted cream ribbed cropped camisole top from Image 1 highlighting her collarbones and slender waist; if Image 2 is a dress or full set, wear it directly with the effortless messy-chic claw-clip hair, flat slides, and zero accessories)`;

  return [
    options?.atHome
      ? `${place.open} Depict the same ${subject} wearing the exact hero garment from Image 2: ${product.name}${spec} ${beforeStyling}.`
      : `${place.open} Completely replace ${pronoun} original base outfit from Image 1 (keep zero clothing items from Image 1), and depict the same ${subject} wearing a completely new elevated stylist outfit centered on the exact hero garment from Image 2: ${product.name}${spec}.`,
    place.background,
    `Identity consistency (from Image 1): keep the exact same ${subject}'s face, original hair color, exact body proportions, ${options?.atHome ? 'with a relaxed natural stance (weight on one hip, shoulders relaxed, hands free at her sides, the whole outfit clearly visible)' : `with a relaxed editorial lookbook stance (weight gently shifted onto one hip with one foot stepped slightly forward, shoulders relaxed, arms loose with natural space from ${pronoun} waist — NOT standing stiffly at attention with arms glued to ${pronoun} thighs)`}.`,
    `Hero garment accuracy (from Image 2 — extract ONLY the hero item): faithfully replicate every detail of the hero garment (${product.name}${spec}) in Image 2 — exact color shade, fabric weave/texture, neckline shape, sleeve length, fit, buttons, stitching, hemline length, and printed pattern/logo without redesigning or adding extra elements. COMPLETELY IGNORE and DO NOT copy any other clothing items, bottoms/skirts, shoes, bags, accessories, face, hairstyle, background, lighting, or warm color cast worn or present in Image 2.`,
    stylingNote.trim() && !options?.atHome && `Complete NEW outfit & accessories for this look (MUST replace any bottoms, shoes, bag, hairstyle, and accessories from BOTH Image 1 and Image 2): ${stylingNote.trim()}. Keep layering neat and natural, keep the ${subject}'s original hair color from Image 1, and place any handbag at the side so NO strap, scarf, or accessory covers the front of the main garment.`,
    `Natural draping and realistic three-dimensional folds where the fabric meets the body. Candid iPhone smartphone photo texture, authentic natural skin texture matching Image 1 evenly from face to arms and legs (not airbrushed plastic AI skin, zero warm/yellowish cast, zero lighting bleed from Image 2), ${place.look}.`,
  ].filter(Boolean).join('\n\n');
}

// Ảnh Master / Ở nhà là gốc nhận diện cho mọi ảnh sau: luôn kèm mô tả, kể cả khi nhân vật đã cài trong Flow (chỉ ghi tên thì Flow tự đoán màu da, tóc, dáng).
const who = (c: CharacterInfo) => [c.name, c.description.trim()].filter(Boolean).join(', ');
const MASTER_FRAME = (setting?: string) => `Vertical 9:16 photo, phone on a tripod placed at waist height (~95cm off the floor), locked off, strictly level horizontal lens with zero downward tilt (straight floor baseboard behind her), full body from head to shoes filling ~80% of the vertical frame height (shoes close to the bottom edge with minimal wasted floor space, leaving a compact ~15% empty wall margin above the head for editorial title text so the face stays large and crisp), the person centered, in a ${setting?.trim() || DEFAULT_ROOM_EN}. Candid editorial smartphone photography, bright, well-exposed natural window daylight with a large soft frontal fill so the face, arms and legs are evenly and brightly lit (never backlit, never in shadow, no tan or orange cast on the skin), smooth, clear, even-toned skin with a fine natural finish (not plastic AI skin), natural facial details with soft eye catchlights, accurate true-to-life colors, no text, no watermark.`;

/** Ảnh Master tạo MỘT lần trong Flow: nhân vật đứng trong phòng Sunlit Atelier với đồ cơ bản gọn dễ thay, làm Image 1 khi ghép các bản phối. */
export function masterPhotoPrompt(c: CharacterInfo, setting?: string) {
  return `${who(c)}, graceful relaxed lookbook stance with body turned very slightly (~10 degrees), weight shifted onto one hip with one foot stepped slightly forward and arms loosely at her sides with a small gap from her waist, warm confident stylist smile, wearing a plain fitted white crew-neck t-shirt neatly tucked into high-waisted tailored light-beige straight trousers and minimalist cream loafers (a clean neutral base outfit that is easy to replace). ${MASTER_FRAME(setting)}`;
}

/** Ảnh Base "Model Off-Duty" tạo MỘT lần trong Flow: set croptop hai dây + quần short ôm len tăm khoe vóc dáng thanh mảnh, hút mắt ở 2 giây đầu cho cảnh Hook. */
export function homePhotoPrompt(c: CharacterInfo, setting?: string) {
  return `${who(c)}, chic off-duty fashion model before dressing up, wearing ${OFF_DUTY_BASE_EN}, confident poised fashion-model stance with weight shifted gracefully onto one hip and one leg extended slightly forward to flatter her slender waist, collarbones, and long toned legs, arms relaxed naturally at her sides (hands free, NOT covering her neck or chest), warm captivating smile looking at the camera. ${MASTER_FRAME(setting)}`;
}

const FLOW_LENGTHS = [4, 6, 8];
/** Độ dài clip Flow cho chọn (4/6/8 giây): mức nhỏ nhất đủ cho cảnh cộng 0,5s khởi động bị cắt bỏ, tối đa 8. */
export const flowSeconds = (sec: number) => FLOW_LENGTHS.find((s) => s >= sec + 0.5) ?? 8;

/** Prompt video hoàn chỉnh để dán vào Flow (chế độ Frames to Video): khóa từ ảnh Start Frame + chuyển động vật lý Editorial mượt. */
export function fullVideoPrompt(scene: Scene, character?: CharacterInfo, products: ProductInfo[] = [], style?: Style, setting = '') {
  const sec = scene.durationFrames / FPS;
  const fixed = !!style && isFixedTiming(style);
  const isProductShot = scene.purpose === 'product';
  // Kiểu showcase 1 set: cảnh hook dùng thẳng Ảnh Base Tối Giản, không khóa Outfit lock lên cảnh này.
  const lockProduct = scene.showsProduct && !(style === 'showcase' && scene.purpose === 'hook');
  const activeProducts = fixed && products.length > 0 ? [products[0]] : products;
  const formatProduct = (p: ProductInfo) => (p.visualSpec?.trim() ? `${p.name} (${p.visualSpec.trim()})` : p.name);

  const isHook = scene.purpose === 'hook';
  const flowSec = flowSeconds(sec);

  // Điểm nhấn phải rơi vào đoạn được giữ lại: hook dồn về sát vết cắt, các cảnh khác ở khoảng giữa.
  const accentAt = ((sec < flowSec ? (isHook ? 0.8 : 0.75) : 0) + Math.min(sec, 3.4) * (isHook ? 0.7 : 0.4)).toFixed(1);
  const lengthLine = sec < flowSec
    ? `Clip length: ${flowSec} seconds (the edit trims up to ~${isHook ? '0.8' : '0.75'}s from the start and keeps the next ${sec} seconds). Already moving on frame 0; the main action hits its peak at about ${accentAt}s, fast and decisive, then the fabric and hair settle.`
    : `Length: ${sec} seconds. All of the action above fits within ${sec} seconds; the main action hits its peak at about ${accentAt}s, fast and decisive.`;

  const custom = !!setting.trim();
  const ATELIER_TRIPOD = `Vertical 9:16 video that looks like candid real iPhone footage shot on a tripod at waist height in ${custom ? 'the exact location of the starting frame' : 'a sunlit home fitting studio'}, not an AI render or commercial. Photorealistic ${custom ? 'lighting matching the starting frame' : 'natural window daylight with soft morning sunbeam depth'}, authentic natural skin texture locked to the starting frame (no plastic smoothing, no yellow color cast), and accurate true-to-life garment colors with realistic fabric folds and weight. Locked-off camera (level lens): no pan, no zoom, no cuts.`;
  const FACE_GUIDE = 'She may turn to a full side profile for a moment, but her face comes back to the camera and stays consistent with the starting frame; never show her back, never spin 360°.';
  const ACCENT = 'The one main action described above is BIG, fast, and clearly readable even on a small phone screen: a real change of pose, not swaying in place. Do NOT replace it with gentle weight shifting, side-to-side rocking, or slow shoulder turns.';
  const ALIVE = 'Alive, not posed: her facial expression visibly changes during the clip, her eyes move first and her head follows, she blinks naturally, and fabric and hair whip and settle a beat behind her body. Hands stay relaxed with softly curved fingers.';
  const NO_TEXT = 'Zero morphing or redesign of clothes. No on-screen text, no subtitles, no watermark, no dialogue.';
  const cameraAndStyleLine = isProductShot
    ? 'Vertical 9:16 close-up shot framing the torso, waist, or fabric detail against the exact plain background and neutral front lighting from the starting frame. Photorealistic smartphone texture with crisp weave, stitching, and button details. Zero color shift, no warm filter, no redesign, no morphing. The hand moves gently along the edge of the fabric without covering logos, buttons, or main patterns. No on-screen text, no subtitles, no watermark, no dialogue.'
    : fixed && isHook
    ? `${ATELIER_TRIPOD} One expressive personal-stylist opening action already underway on frame 0. ${ACCENT} Do NOT perform TikTok wrist-dances or frantic hand waving; keep her whole body in frame from head to shoes (no walking out of frame). ${FACE_GUIDE} ${NO_TEXT}`
    : style === 'looks'
    ? `${ATELIER_TRIPOD} One clean, physics-driven editorial lookbook motion already underway on frame 0. ${ACCENT} NEVER cross arms over the chest or block the front of the garment. Stay centered in the frame from head to shoes. ${FACE_GUIDE} ${NO_TEXT}`
    : style === 'showcase'
    ? `${ATELIER_TRIPOD} One clean, physics-driven editorial lookbook motion already underway on frame 0. ${ACCENT} NEVER cross arms or cover the front of the garment. Stay centered in the frame from head to shoes. ${FACE_GUIDE} ${NO_TEXT}`
    : 'Vertical 9:16 video that looks like real phone footage filmed by a friend, not a commercial. Photorealistic, real-looking person with natural skin texture and natural, fluid body movement. The action is already under way on the very first frame: no standing still, no stiff posing. Accurate true-to-life garment colors, no on-screen text, no subtitles, no watermark, no dialogue.';

  return [
    scene.videoPrompt.trim(),
    lengthLine,
    character && !isProductShot && (character.inFlow
      ? `The main person is ${character.name}.`
      : `The main person is ${character.name}: ${character.description.trim()} Keep the same face and hairstyle from the attached starting frame in every frame.`),
    lockProduct && activeProducts.length > 0 &&
      `Outfit lock: ${activeProducts.map(formatProduct).join(', ')}. Preserve every detail from the starting frame and attached product photos with zero morphing, no color shift, and no redesign: exact color shade, fabric weave, neckline shape, sleeve length, fit, button count/placement, stitching, hemline length, and printed pattern/logo. Do not invent logos or text.`,
    (isHook || (fixed && !isProductShot)) && (fixed
      ? 'Framing: full body from head to shoes filling ~80% of the vertical frame height with compact ~15% empty wall space above the person\'s head (for an editorial title added later) and shoes close to the bottom edge so the face stays as large and clear as possible.'
      : 'Framing: keep the top quarter of the frame empty above the person\'s head (a title is added there later).'),
    cameraAndStyleLine,
    !isProductShot && ALIVE,
  ].filter(Boolean).join('\n\n');
}
