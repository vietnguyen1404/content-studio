// Kịch bản do AI viết: lệnh gửi đi, khuôn kết quả, cách đọc kết quả, prompt ghép đồ thật (Try-On) và prompt video cho Google Flow.
// Dùng chung cho giao diện (copy/dán) và server (gọi Gemini), nên không import module của Node.
import { z } from 'zod';
import { blankScene, type Draft, FPS, type HookMotionId, isFixedTiming, MEDIA_SOURCES, PURPOSES, type RefOutfitMode, type Scene, type Style } from './draft';
import { cleanProductKeyword } from './outfit-query';
import { buildTextClips } from './overlay';

// Bối cảnh mặc định cho kiểu đổi đồ/showcase: góc phòng tối giản sáng thoáng, ánh sáng ban ngày trung tính để da trắng sáng mịn và không sai lệch màu quần áo thật.
const DEFAULT_ROOM_VI =
  'góc phòng tối giản sáng thoáng: tường trắng kem sơn mờ trơn, sàn gỗ sồi nhạt sáng, gương đứng khung gỗ sáng nghiêng nhẹ bên mép trái, ánh sáng ban ngày tự nhiên sáng đều rạng rỡ từ cửa sổ phía trước-trái (cân bằng trắng trung tính chuẩn màu quần áo, không tối mờ, không ám vàng, không bóng gắt)';
export const DEFAULT_ROOM_EN =
  'bright, airy minimalist room corner with a crisp smooth matte pure-white/soft-ivory wall, very light pale-oak wood floor, a slim light-wood full-length mirror leaning slightly against the left wall edge, and bright cool-neutral diffused natural daylight from a large front-left window (clean high-key luminous exposure, neutral white balance for accurate garment colors, no dim areas, no yellow cast, no harsh shadows)';
const HOME_OUTFIT_EN = 'loose pastel pink floral pajama shorts set, clear round glasses, a pink hair roller in her bangs, black slide sandals';

// ---- Nhịp cắt (giây) theo lưới phách nhạc remix ~128 BPM (1 phách ≈ 0,46s). ----
// Kiểu đổi đồ: cảnh 1 (hook) dài 3,7s (~8 phách build-up) để kịp đọc trọn hook và nén kỳ vọng trước cú drop;
// sau khi drop, các look cắt nhanh đều 1,8s/look (~4 phách/look) để xả dồn dập ép xem lại/lưu; 1,5s cuối hiện hộp CTA.
export const LOOKS_TIMING = { hook: 3.7, firstLook: 1.8, look: 1.8, product: 2 } as const;
// Kiểu showcase 1 set (3 clip AI Flow): 3,5s hook + 4,5s chính diện + 6,0s nghiêng nhẹ & CTA (4,5s + 1,5s) = 14,0s (không tốn thêm clip Flow).
export const SHOWCASE_TIMING = { hook: 3.5, content: 4.5, product: 2.5 } as const;
export const CTA_SEC = 1.5;
const MIN_LOOKS = 3, MAX_LOOKS = 3;
/** Số outfit cố định của kiểu looks: 3 outfit (3,7 + 3×1,8 + 1,5 = 10,6 giây — chỉ tốn 4 clip Google Flow: 1 hook + 3 outfit). */
export const lookCountFor = (seconds: number) =>
  Math.min(MAX_LOOKS, Math.max(MIN_LOOKS, Math.round((seconds - LOOKS_TIMING.hook - CTA_SEC - (LOOKS_TIMING.firstLook - LOOKS_TIMING.look)) / LOOKS_TIMING.look)));
const looksTotal = (n: number) => LOOKS_TIMING.hook + LOOKS_TIMING.firstLook + (n - 1) * LOOKS_TIMING.look + CTA_SEC;
const SHOWCASE_TOTAL = SHOWCASE_TIMING.hook + 2 * SHOWCASE_TIMING.content + CTA_SEC;

// ---- Hook theo các sắc thái tự nhiên như người thật đăng TikTok/Reels (từ thả mood đời thường tới nỗi ngại/ngách). ----
const HOOKS = {
  mood: 'Đời thường / Bắt mood tự nhiên như người thật (rất hợp khi muốn cảm giác gần gũi, không mùi quảng cáo): câu ngắn buột miệng theo không khí mùa vụ hoặc tâm trạng trước gương, có thể kéo dài âm nhẹ hoặc kèm 1 emoji duyên ("Nôn *Tết* chưaaaa 🧧", "Sáng nay *lười phối* mà vẫn muốn xinh 🤭", "Đầu năm lên nhẹ cái *vibe* này haaa ✨").',
  pain: 'Nỗi ngại thật của CHÍNH món đồ đó, viết bằng giọng nói chuyện tự nhiên (áo babydoll → sợ giống bầu; blazer → sợ dừ; croptop → sợ lộ eo; váy dài → sợ nuốt dáng). Ví dụ: "Ai kêu mặc babydoll là *giống bầu* 👀", "Mặc blazer sao cho *đỡ dừ*?".',
  savings: 'Đa dụng / tiết kiệm, viết nhẹ nhàng như khoe với bạn thân ("Mua 1 lần mặc từ *Noel qua Tết* luôn 🧧", "1 chiếc áo mà đi đủ *3 dịp* nè").',
  myth: 'Phá định kiến THẬT (cấm bịa định kiến giả kiểu "sơ mi đũi khó phối lắm" khi món đó vốn dễ phối): trích câu ai cũng nói rồi lật nhẹ ("\'Áo hồng chỉ đi với trắng\'… *chưa đủ*", "Áo bánh bèo này *đi làm* ổn áp hong?").',
  niche: 'Ngách thời điểm / đời sống Việt Nam thật cụ thể: vùng miền, thời tiết, đi xe máy, phong thủy ("Tết *miền Nam* mặc vầy mát rượi nè ✨", "Nàng *mệnh Kim*, Tết không mặc áo dài?").',
  loop: 'Bỏ lửng gây tò mò kiểu người thật kể chuyện ("10đ cho em váy này, *vì*…", "Sáng nay *đổi ý 3 lần* vì cái áo này 😂").',
};
const hookMenu = (keys: (keyof typeof HOOKS)[]) => keys.map((k) => `- ${HOOKS[k]}`).join('\n');

const commentTriggers = (speaker: string) => `Chọn MỘT câu ngắn, tự nhiên như buột miệng hỏi mấy đứa bạn (xưng "tui"/"${speaker}", gọi "mấy bà"/"cả nhà"/"bạn", có thể kèm 0–1 emoji; CẤM tuyệt đối giọng marketing/AI kiểu "Team gọn gàng (Look 1) hay team điệu (Look 3)?", "Comment ${speaker} phối tập sau", hay câu khảo sát cứng nhắc):
  1. Hỏi gu thật nhẹ nhàng ("Mấy bà ưng bộ mấy nhất á? 👀", "Tui chấm bộ 2, còn mấy bà? 🫶").
  2. Hỏi ý kiến cho dịp thật ("Mặc set này đi mùng mấy hợp nhất? 🧧", "Đi họp lớp chốt bộ 2 ổn áp chưa mấy bà?").
  3. Tự thắc mắc nhẹ để người xem góp ý ("Bộ 3 có bị hơi dừ hong mấy bà?", "Đổi qua giày trắng ổn hơn hong ta?").
  4. Rủ tương tác đời thường ("Mấy bà chuẩn bị đồ Tết tới đâu rồiii?").`;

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

// Mô tả định dạng cho từng kiểu video: AI dựa vào đây để chọn động tác, góc máy, nhịp.
const STYLE_FORMAT: Record<Style, string> = {
  dance: 'Nhân vật nhảy theo kiểu trend TikTok, nhún theo nhịp, xoay người, bước tới camera, vuốt tóc, tạo dáng để khoe trọn bộ đồ. Góc máy: điện thoại đặt cố định, quay chính diện toàn thân. Nhịp nhanh, năng lượng cao.',
  vlog: 'Daily vlog: nhân vật luôn đang làm dở một việc thường ngày (chọn đồ trước gương, cài nút, xắn tay áo, pha cà phê, khoác túi ra cửa), cử động tự nhiên. Góc máy: cầm tay hơi rung nhẹ, góc gương, hoặc góc nghiêng như bạn bè quay giúp. Nhịp gọn, chân thật.',
  walk: 'Dạo phố mặc gì: nhân vật mặc trọn bộ đồ ở bối cảnh đã chọn và luôn đang làm một việc của người đi chơi thật: kéo lại áo khoác, xắn tay áo, đeo kính râm, chỉnh quai túi, giơ điện thoại chụp cảnh, xem lại ảnh vừa chụp, bước qua bậc đá. Ánh nhìn hướng vào việc đang làm hoặc cảnh vật; nhìn vào ống kính nhiều nhất một lần, ngắn, ở cảnh cuối. Góc máy: ngang tầm ngực như bạn đi cùng quay giúp; toàn thân để thấy trọn bộ đồ cạnh màu nền của nơi đó, xen cận tay chạm vải để thấy họa tiết và chất liệu. Nhịp vừa, tự nhiên.',
  looks: 'Biến hình nhiều look quanh MỘT món chính: nhân vật dùng vũ đạo tối giản tại chỗ (Micro-Choreography) kết hợp tạo dáng lookbook ngay tại tâm khung hình trước góc phòng tối giản, mỗi cảnh mặc một bộ khác nhau (đổi cả tóc, kính, mũ, túi, giày cho đồng bộ). Góc máy: điện thoại trên chân máy, đứng yên, chính diện, toàn thân từ đầu tới giày, giống hệt nhau ở mọi cảnh để khi cắt theo beat trông như biến hình tức thì. Đôi chân gần như đứng cố định một chỗ (Anchor Feet), mỗi look chỉ làm ĐÚNG MỘT động tác tay ngắn hoặc dáng lookbook gọn khớp vibe bộ đồ + nhún gối/nghiêng đầu rất nhẹ và biểu cảm có hồn — CẤM nhảy biên độ lớn, đánh vai/lắc hông mạnh hay bước nhún qua lại gây lố; luôn giữ mặt trước thân áo thoáng để thấy rõ phom đồ. Nhịp nhanh hơn tốc độ ngắm kỹ để người xem phải tạm dừng hoặc xem lại.',
  showcase: 'Showcase MỘT set đồ / MỘT brand (100% clip AI, không dùng ảnh/clip quay thật): nhân vật đứng giữa góc phòng tối giản, máy trên chân máy khóa cứng, chính diện, toàn thân. Cảnh hook (cảnh 1) mặc nguyên bộ đồ ngủ ở nhà (chưa mặc set sản phẩm) để tạo cú biến hình rõ rệt sang trọn bộ set ở cảnh 2; từ cảnh 2 trở đi giữ nguyên một set đồ đó tới hết. Mục đích vừa giữ vẻ tươi vui tự nhiên theo nhịp nhạc, vừa cho người mua online thấy rõ form mặt trước, độ rủ và form nghiêng/sau của set đồ. Giảm nhảy mạnh, ưu tiên chuỗi tạo dáng lookbook sống động (Dynamic Posing) và xoay người chậm mượt để không làm mờ hay che mất phom đồ.',
};

// Khung câu chuyện cho từng kiểu video: lý do để người xem ở lại tới cảnh cuối.
const STYLE_STORY: Record<Style, string> = {
  dance: 'Bốn nhịp: (1) hook ở cảnh 1; (2) khoe trọn outfit theo nhịp nhảy; (3) cận một hoặc hai chi tiết đáng chú ý; (4) kết bằng công thức phối.',
  vlog: 'Bốn nhịp: (1) vấn đề: câu hỏi hoặc tình huống ở cảnh 1; (2) thử và loại: một hoặc hai phương án bị loại, mỗi phương án kèm một lý do ngắn trên màn hình ("Bộ này: quá lố"); (3) chốt: outfit được chọn, thấy trọn bộ; (4) kết bằng công thức phối.',
  walk: 'Ba nhịp: (1) cảnh 1 cho thấy ngay kết quả: trọn bộ đồ nổi bật trên nền đặc trưng nhất của nơi đó; (2) mỗi cảnh giữa là MỘT mẹo nhìn thấy được trên hình, ví dụ màu đồ nổi trên màu tường, giày đế bằng cho đường đá, lớp khoác mỏng để vào chùa, túi nhỏ đeo chéo khi đi bộ cả ngày; (3) cảnh cuối là công thức phối. Mỗi cảnh một việc và một góc khác của cùng nơi đó, không lặp lại cảnh chỉ đi bộ.',
  looks: 'Ba nhịp: (1) cảnh 1 là hook "ở nhà → lên đồ": nhân vật mặc thẳng món chính ghép lôi thôi với đồ ngủ (nếu món chính là áo thì mặc với quần đùi ngủ; là quần/váy thì mặc với áo ngủ; kèm kính cận, lô cuốn mái, dép lê — KHÔNG cầm hay giơ trên móc); (2) mỗi cảnh giữa là một look hoàn chỉnh giữ nguyên món chính, đổi quần/váy, giày, túi, tóc và phụ kiện; (3) tùy chọn 1 cảnh cận chất vải/đường may/nút áo ("product") để tăng độ tin khi bán hàng. App tự giữ look cuối thêm 1,5 giây để hiện câu mời bình luận.',
  showcase: 'Ba cảnh (100% clip AI từ Google Flow, không có cảnh cận ảnh/clip quay thật): (1) hook "ở nhà → lên đồ": nhân vật mặc nguyên bộ đồ ngủ ở nhà (bộ đồ ngủ hoa nhí pastel, kính cận, lô cuốn mái, dép lê — CHƯA mặc hay cầm set sản phẩm, dùng thẳng ảnh ở nhà có sẵn để giữ trọn cú biến hình sang cả set đồ), diễn mở màn toàn thân sống động (vẫy chào nhịp / quạt tay / mở màn bung tay) với mặt luôn hướng chính diện chờ nhạc drop; (2) biến hình hoàn toàn sang trọn set đồ chính (tháo lô, tháo kính, lên trọn set + tóc/giày/túi/phụ kiện), tạo dáng lookbook sống động chính diện toàn thân kết hợp nhún nhịp rất nhẹ để khoe trọn phom mặt trước; (3) xoay nhẹ thân và hông tại chỗ khoảng 20–25° (đầu và khuôn mặt VẪN giữ hướng gần như chính diện về phía ống kính, TUYỆT ĐỐI không xoay lưng hay nghiêng 3/4 ngoái đầu để giữ chuẩn khuôn mặt nhân vật), tay khẽ chạm cạp quần/tà váy để khoe độ rủ và phom nghiêng rồi quay nhẹ về chính diện. App tự giữ cảnh cuối thêm 1,5 giây để hiện câu mời bình luận.',
};

// Kiểu dạo phố: video khoe ngoại hình nhân vật kéo người xem nam rồi mất họ sau 3 giây,
// nên mục tiêu là trả lời câu hỏi "đi nơi này mặc gì" của người xem nữ.
const WALK_GOAL = `MỤC TIÊU: người xem chính là phụ nữ 25–34 đang chuẩn bị đi chơi ở nơi đó và tự hỏi nên mặc gì. Họ dừng lại vì video trả lời đúng câu hỏi ấy, và xem tiếp vì mỗi cảnh có thêm một mẹo dùng được. Đây không phải video khoe ngoại hình hay thần thái của nhân vật, cũng không phải quảng cáo sản phẩm.

HOOK (cảnh 1): ngay khung hình đầu đã thấy trọn bộ đồ trên nền đặc trưng nhất của nơi chốn, nhân vật đang làm dở một việc; trong 2 giây đầu phải có một thay đổi nhìn thấy được (vạt áo khoác bay khi được kéo lại, máy lia từ cảnh vật sang trọn bộ đồ). Chữ nói với người đang chuẩn bị đi, gắn nơi chốn với chuyện mặc, không nhắc tên sản phẩm. Chọn MỘT kiểu: lời khuyên ngược ("Đừng mặc đồ tối đi Hội An"), lợi ích cụ thể ("Mặc gì để ảnh Hội An nào cũng đẹp?"), con số về mẹo ("3 mẹo mặc đẹp ở phố cổ"). Không khen ngoại hình nhân vật, không dùng "nàng thơ", "gái xinh", "POV"; không bịa phản ứng của người khác ("ai cũng hỏi link").`;
const WALK_RULES = '9. Riêng kiểu dạo phố: mỗi cảnh giữa có onScreenText là một mẹo tối đa 10 từ, khớp với điều thấy trên hình ("Tường vàng: chọn đồ màu pastel"). Sản phẩm chỉ là thứ nhân vật đang mặc. videoPrompt tả nơi chốn bằng đặc điểm nhìn thấy được (màu tường, mái ngói, đèn lồng, hàng cây, mặt hồ), không có biển hiệu, logo hay chữ; không có người khác ở gần nhân vật; nhân vật luôn đang làm một việc, không đứng tạo dáng, không vuốt tóc hay ưỡn người nhìn máy; máy ngang tầm ngực, không góc thấp, không quay chậm khoe dáng, không cận vào chân hay thân người; ít nhất một cảnh cận tay chạm vải cho thấy rõ họa tiết và chất liệu; cỡ cảnh xen kẽ toàn thân, trung cảnh và cận.';

const HOOK_MOTIONS_MENU = `CHỌN ĐÚNG MỘT kiểu diễn mở đầu toàn thân (tất cả đều giữ chân gần như cố định ở tâm khung và giữ đầu/khuôn mặt hướng thẳng ống kính ≤ 15° để khóa chặt khuôn mặt nhân vật, CẤM lặp mãi 1 kiểu cho mọi video):
  (1) Quạt tay / Lướt sóng (hợp áo thun, cardigan, set trẻ trung): 0–1s nhún gối có lực rõ nhịp + đưa tay ngang ngực lật cổ tay/quạt tay lướt sóng theo beat; 1–2,5s lắc nhẹ hông & vai cười lém lỉnh; pha chốt trước drop dang rộng 2 tay sang hai bên + nháy mắt.
  (2) Mở màn bung tay vươn lên (hợp đồ thanh lịch, lễ Tết, Showcase): 0–1,2s nhún nhẹ tinh nghịch, nghiêng đầu ra vẻ phân vân (1 ngón tay chạm nhẹ má/cằm); 1,2–2,4s bắt chéo nhẹ hai cổ tay trước bụng dưới/eo lấy đà theo nhịp trống dồn; pha chốt bung rộng hai tay vươn thoáng lên cao sang hai bên + cười rạng rỡ.
  (3) Nhún vai & đá nhẹ gót lấy đà (hợp đồ có quai/vạt/phụ kiện hoặc vibe nhí nhảnh): 0–1,2s nhún vai nghiêng đầu trái–phải theo beat, đầu ngón tay khẽ chạm vai/vạt áo; 1,2–2,4s thu tay gọn về hông nhún gối lấy đà; pha chốt co đá nhẹ 1 gót chân lên phía sau/bên + nháy mắt dứt khoát (chân trụ giữ yên).
  (4) Tương tác phom đồ đang mặc (chỉ dùng cho kiểu looks khi món chính là váy xòe/vải rủ hoặc áo tay dài/rộng): 0–1,2s nếu là váy thì hai tay khẽ cầm 2 mép tà váy lắc hông cho tà váy tung xòe (mặt VẪN hướng thẳng, KHÔNG xoay 360°), nếu là áo tay dài thì vung nhẹ 2 ống tay theo nhịp; 1,2–2,4s thả tay uốn nhẹ cổ tay nhún nhịp; pha chốt nhún gối lấy đà mở lòng bàn tay sang hai bên cười tươi.
  (5) Chào nhịp nhanh ngang mặt (rất hợp Showcase hoặc nhạc vào nhanh): 0–1s giơ 1 tay ngang mặt vẫy chào nhịp dứt khoát, tay kia duỗi nhẹ sang bên + cười tươi; 1–2,4s nhún vai nhịp nhàng tinh nghịch; pha chốt nghiêng đầu nháy mắt mở lòng bàn tay đón cú biến hình.`;

const HOOK_LOOKS = `Nhân vật chưa sửa soạn ở cảnh 1: MẶC SẴN món chính ngay trên người nhưng còn lôi thôi (kính cận, lô cuốn tóc mái, dép lê; nếu món chính là áo thì ghép với quần đùi ngủ hoa nhí, là quần/váy thì ghép với áo ngủ/áo thun ở nhà — KHÔNG cầm hay giơ đồ trên móc), toàn thân từ đầu tới giày, biểu cảm lém lỉnh tự nhiên ngay từ khung hình đầu. ${HOOK_MOTIONS_MENU} Phải chia rõ mốc giây trong videoPrompt (0–1,2s mở màn gây chú ý → 1,2–2,6s nhún nhịp build-up → 2,6–3,5s chốt đà pre-drop) để cú chuyển cảnh sang Look 1 bùng nổ đúng phách nhạc.`;
const HOOK_SHOWCASE = `Nhân vật chưa sửa soạn ở cảnh 1: mặc NGUYÊN BỘ đồ ở nhà (bộ đồ ngủ hoa nhí hồng pastel, kính cận, lô cuốn tóc mái, dép lê đen — CHƯA mặc và KHÔNG cầm set sản phẩm để giữ trọn cú biến hình từ ảnh ở nhà sang trọn set đồ ở cảnh 2; app dùng thẳng ảnh ở nhà có sẵn, không ghép đồ vào cảnh 1), toàn thân từ đầu tới giày, biểu cảm lém lỉnh tự nhiên ngay từ khung hình đầu. ${HOOK_MOTIONS_MENU} Cảnh hook showcase dài 3,5s (cắt từ clip Flow 4s): chia rõ mốc giây trong videoPrompt (0–1,2s mở màn gây chú ý → 1,2–2,5s nhún nhịp build-up → 2,5–3,5s chốt đà pre-drop) để đủ thời gian đọc trọn hook và bùng nổ cú biến hình sang trọn set đồ ở cảnh 2.`;

// Kiểu đổi đồ nhiều look: kéo reach (lưu, xem lại, bình luận).
const LOOKS_GOAL = `MỤC TIÊU: kéo reach, lượt LƯU và BÌNH LUẬN. Người đang lướt phải dừng ngay giây đầu vì thấy đúng nỗi ngại của mình, xem hết vì mỗi look cho thêm một cách phối có gu đáng lưu, và muốn bình luận ở cuối. Đây không phải quảng cáo lộ liễu. Món chính là sản phẩm đầu tiên trong mục SẢN PHẨM; không có sản phẩm thì bạn tự chọn một món cơ bản hợp chủ đề.

HOOK (cảnh 1): viết tự nhiên như NGƯỜI THẬT đăng TikTok, gắn với tâm trạng đời thường, dịp cụ thể hoặc nỗi ngại thật của món đồ (CHỦ ĐỀ có nêu dịp thì bám đúng dịp đó; không nêu thì ưu tiên dịp gần nhất trong MÙA VỤ). Chọn MỘT kiểu:
${hookMenu(['mood', 'pain', 'savings', 'myth', 'loop'])}
Cấm câu nhạt kiểu quảng cáo/bài báo ("Gợi ý outfit đi làm", "Món này phối với gì?").
${HOOK_LOOKS} Đặt showsProduct là true ở cảnh 1 (nhân vật mặc sẵn món chính ghép với đồ ở nhà). Lời đáp là look 1, hiện ra ngay ở cảnh 2 với đầy đủ trang phục, giày, tóc và phụ kiện.`;

// Kiểu showcase 1 set/brand: chốt đơn (100% video affiliate AI, không dùng ảnh/clip quay thật).
const SHOWCASE_GOAL = `MỤC TIÊU: chốt đơn và kéo bình luận cho video affiliate AI. Người xem đã quan tâm tới set đồ này phải thấy rõ cú biến hình "ở nhà → lên đồ", form mặt trước, độ rủ và form nghiêng/sau để tin vào dáng mặc thật. Sản phẩm chính là sản phẩm đầu tiên trong mục SẢN PHẨM (thường là một set hoặc một món của MỘT brand); không có sản phẩm thì bạn tự chọn một set hợp chủ đề.

HOOK (cảnh 1): viết ngắn, đời thường, tự nhiên như người thật (thả mood mùa vụ, ngách vùng miền/thời tiết/dịp trong MÙA VỤ, hoặc nỗi ngại thật về dáng/màu). Chọn MỘT kiểu:
${hookMenu(['mood', 'niche', 'pain', 'loop', 'myth'])}
Không mở đầu bằng tên brand hay giá.
${HOOK_SHOWCASE} Đặt showsProduct là false ở cảnh 1 (cảnh 1 chỉ mặc nguyên bộ đồ ở nhà, chưa mặc set sản phẩm).`;

const LOOKS_TEXT = 'các cảnh look ("content") ĐỂ TRỐNG chuỗi "" (không chèn chữ lên đầu từng look để khung hình sạch và người xem tập trung ngắm trọn bộ đồ — app đã tự gắn nhãn OOTD + LOOK N ở cạnh trái, kèm tag ngắn nếu video có trục chủ đề). Nếu có cảnh cuối "product", để trống "" hoặc ghi cực ngắn 2–4 từ về chi tiết vải/cúc thật có trong "Điểm được nói".';
const SHOWCASE_TEXT = 'cảnh 2 và 3 ("content") ĐỂ TRỐNG chuỗi "" (chỉ giữ chữ hook ở đầu, nhãn OOTD/brand ở cạnh trái và câu mời bình luận ở 1,5 giây cuối để khung hình thoáng sạch, không rối mắt).';
const fixedExtra = (speaker: string) => `tag: nhãn chủ đề tối đa 3 từ VIẾT HOA hiện cạnh hông cho từng cảnh "content", dùng khi video có một trục chủ đề rõ để người xem lướt vẫn hiểu logic phối (mùa: "XUÂN", "HẠ", "THU", "ĐÔNG"; dịp: "ĐI LÀM", "ĐI CHƠI", "TẾT"; chuyển mùa: "THU/ĐÔNG → TẾT"); không có trục thì để chuỗi rỗng. ctaText: 1 câu siêu ngắn tối đa 8 từ hiện ở 1,5 giây cuối ngay trên video, giọng đời thường tự nhiên như nhắn bạn bè (có thể kèm 0–1 emoji, hoặc để chuỗi rỗng "" nếu video kết gọn tự nhiên hơn). ${commentTriggers(speaker)}`;

const ACCESSORIES_SAFE = `Phụ kiện bắt buộc đủ 4 lớp chuẩn lookbook Pinterest / Seoul / Douyin (tôn outfit lên tầm stylist nhưng TUYỆT ĐỐI không che mặt trước món chính):
  - Tóc & phụ kiện đầu: đổi kiểu rõ rệt giữa các look (búi thấp kẹp càng cua bóng, buộc nửa đầu thắt nơ ruy băng mảnh, tóc xõa cài kính râm oval trên đầu, tết lệch thấp, đội mũ beret / mũ lưỡi trai vải washed) — LUÔN giữ đúng màu tóc gốc của nhân vật.
  - Giày có điểm nhấn (tránh sneaker trắng trơn nhàm chán ở mọi look): boots cao cổ nhăn (slouchy knee-high boots), giày Mary Jane mũi vuông + tất cổ ngắn trắng/ren, ballet flats + tất cao, loafer da bóng/da lộn, slingback mũi nhọn, sneaker retro màu điểm nhấn.
  - Túi có form đẹp đặt gọn bên hông: túi da dáng bán nguyệt (hobo/crescent), túi baguette da bóng, túi da lộn (suede), hoặc túi có buộc khăn lụa nhỏ/charm ở quai — CẤM túi đeo chéo cắt ngang ngực che mặt trước món chính.
  - 1–2 chi tiết đắt giá: thắt lưng da mảnh khóa kim loại (khi sơ vin / sơ vin nửa vạt), khuyên tai bản vừa ánh vàng/bạc, tất cổ ngắn phối màu, đồng hồ mặt vuông mảnh — CẤM khăn choàng cổ to hay áo khoác cài kín che mất món chính.`;

const STYLIST_LOOKS = `LUẬT STYLIST CAO CẤP (đây là kênh stylist — outfit PHẢI thật sự có gu, nhìn là muốn bấm LƯU ngay như lookbook Hàn / Douyin / Pinterest; CẤM phối nhạt kiểu người thường ai cũng tự nghĩ ra):
- CẤM combo an toàn nhàm chán: cấm "áo + quần tây đen trơn", cấm "áo thun + quần jean xanh + sneaker trắng" đơn điệu không điểm nhấn. Nếu dùng quần jeans hay quần âu thì PHẢI nâng tầm bằng phom/chất/mẹo phối (jeans ống rộng wash xám/vintage + thắt lưng da khóa kim loại + giày Mary Jane đỏ đô hoặc mũi nhọn + túi dáng bán nguyệt; quần âu xếp ly sâu cạp cao + sơ vin nửa vạt + kính râm cài đầu).
- Chơi TƯƠNG PHẢN CHẤT LIỆU (bí kíp số 1 của stylist): ghép món chính với chất liệu tạo độ "đắt" — chân váy lụa satin viền ren (lace-trim silk midi), chân váy xếp ly nhỏ / tầng bồng nhẹ, chân váy denim dài xẻ tà, chân váy da bóng/da lộn (suede) hoặc tweed, quần ống rộng xếp ly sâu. Một món mềm/rủ đi cùng một món có cấu trúc sẽ sang hơn gấp nhiều lần.
- Phối màu CÓ GU (tối đa 3 màu/look + ít nhất 1 look phối màu bất ngờ): bên cạnh tông trung tính sạch (kem – nâu mocha – đen), PHẢI có ít nhất 1–2 look dùng bảng màu đắt mắt hoặc điểm nhấn màu (pop of color), ví dụ: trắng/kem + đỏ đô (giày/túi) + jeans xám; hồng pastel + nâu chocolate; be + xanh navy + vàng đồng; trắng + bơ nhạt (butter yellow) + da lộn nâu. Áp dụng quy tắc lặp màu (màu giày lặp lại màu túi hoặc phụ kiện tóc/thắt lưng).
- Cân tỷ lệ (rộng–ôm) & Styling Tricks: món rộng/bồng đi đồ dưới gọn/đứng form hoặc sơ vin lộ thắt lưng; món ôm đi cạp cao ống rộng/xòe; có thể tận dụng chi tiết stylist như áo khoác/cardigan vắt hờ trên vai (không che ngực áo), sơ vin nửa vạt (French tuck), hoặc lớp cổ/tay ren mỏng bên trong.
- Trải đều đúng 3 sắc thái rõ rệt (không trùng vibe): (1) Chic đi làm / Smart-casual tinh tế (không cứng kiểu công sở cũ), (2) Nữ tính mềm mại (lụa/ren/xếp ly + Mary Jane/ballet flats) hoặc trẻ trung street-style Seoul/Douyin (denim/da/boots/mũ/kính), (3) Một look "wow" phối màu hoặc chất liệu bất ngờ để ép người xem bấm Lưu & xem lại. Hai look liền nhau phải khác dáng và khác sắc độ.
- ${ACCESSORIES_SAFE}`;

const STYLIST_SHOWCASE = `LUẬT STYLIST CAO CẤP (nâng tầm trọn bộ đồ chính lên chuẩn lookbook Hàn / Pinterest):
- Không để outfit bị "trống": chọn giày, túi và phụ kiện có chất liệu đắt mắt (da bóng, da lộn, kim loại mảnh) lặp lại sắc độ của bộ đồ hoặc thêm 1 điểm nhấn màu tinh tế (tối đa 3 màu).
- ${ACCESSORIES_SAFE}`;

const SHARED_FRAME = 'mở đầu videoPrompt bằng CÙNG một đoạn giống nhau từng chữ: góc máy ("Phone on a tripod, locked off, straight on at waist height with a level lens, full body from head to shoes filling ~80% of the vertical frame height with compact headroom above her head and shoes close to the bottom edge, the woman centered"), bối cảnh (tường trắng kem, sàn gỗ sồi sáng, gương khung gỗ nghiêng bên trái, ánh sáng ban ngày sáng đều trung tính), và câu giữ nguyên trang phục ("Preserve exact garment colors, neckline, buttons, fabric texture, hemline length, and patterns from the starting frame with zero morphing").';
const PRODUCT_SHOT = 'Riêng cảnh "product": chuyển sang góc cận ngang ngực/eo (close-up vertical shot), nền trơn và ánh sáng trung tính giống cảnh trước, tay khẽ chạm/vuốt nhẹ bên rìa mặt vải mà không che cúc/logo/họa tiết chính.';
const LOOKS_VIDEO = `Mỗi clip được tạo riêng bằng Frames to Video từ ảnh khung đầu đã ghép sẵn đồ thật (khi dựng, app sẽ tự cắt bỏ ~0,3–0,4s khởi động đầu để vào thẳng nhịp mượt). Với cảnh "hook" và mọi cảnh "content" (look), ${SHARED_FRAME} Luôn giữ đầu và khuôn mặt nhân vật hướng thẳng về phía ống kính suốt clip (chỉ nghiêng đầu nhẹ tối đa 10–15°, TUYỆT ĐỐI không xoay lưng 360° hay quay góc nghiêng 3/4 làm lệch khuôn mặt). Sau đoạn chung:
- Riêng cảnh "hook" (~3,7s build-up): diễn sống động toàn thân tại chỗ theo ĐÚNG MỘT kiểu trong 5 kiểu mở đầu đã nêu (quạt tay lướt sóng, mở màn bung tay lên cao, nhún vai + đá nhẹ gót lấy đà, tương tác phom đồ đang mặc, hoặc chào nhịp nhanh), chia rõ mốc thời gian 0–1,2s (mở màn hút mắt) → 1,2–2,6s (build-up lém lỉnh) → 2,6–3,5s (pha chốt đà pre-drop rõ nét) để nối sang Look 1 mượt mà.
- Mỗi cảnh "content" (look): dùng **Micro-Choreography tối giản tại chỗ** (chân gần như cố định một chỗ — Anchor Feet, nhún gối/đổi trọng tâm rất nhẹ, CẤM nhảy biên độ lớn, CẤM step-touch qua lại, CẤM đánh vai/lắc hông mạnh gây lố), CHỈ chọn **ĐÚNG MỘT** động tác đơn gọn khớp vibe bộ đồ + 1 điểm rơi biểu cảm (hai look liền nhau KHÔNG lặp động tác): (a) nữ tính/váy mềm: mở nhẹ hai bàn tay ngang eo hoặc 1 tay chạm nhẹ má/cằm + nghiêng đầu cười dịu; (b) tươi vui/năng động: 1 tay chống hông nhẹ + tay kia vẫy chào gọn ngang vai hoặc xoay cổ tay nhẹ + mỉm cười/nháy mắt; (c) cá tính/denim/blazer: đổi trọng tâm nhẹ sang 1 bên hông, 1 tay đút túi/chống hông + tay kia giơ ngón trỏ chỉ nhịp nhẹ hoặc làm dấu chữ V gọn + cười tự tin; (d) thanh lịch/có túi: nhún nhịp cực nhẹ, 1 tay đặt hờ lên quai túi bên hông, tay kia thả lỏng + nghiêng đầu cười tươi; (e) váy xòe/vải rủ: tay khẽ chạm/vén nhẹ mép tà váy kèm xoay hông nhẹ ~15–20° (mặt vẫn hướng camera) để thấy độ rủ. Giữ nhân vật ở đúng tâm khung hình, TUYỆT ĐỐI không bắt chéo tay sát ngực hay che mặt trước món chính/hàng cúc/logo, máy khóa cứng không lia không zoom. ${PRODUCT_SHOT}`;
const SHOWCASE_VIDEO = `Mỗi clip được tạo riêng bằng Frames to Video từ ảnh khung đầu (cảnh 1 dùng thẳng ảnh ở nhà có sẵn; cảnh 2 và 3 dùng ảnh đã ghép sẵn trọn set đồ từ ảnh master). Với cả 3 cảnh (hook và hai cảnh content), ${SHARED_FRAME} Luôn giữ đầu và khuôn mặt nhân vật hướng thẳng về phía ống kính suốt clip (chỉ nghiêng đầu nhẹ tối đa 10–15°, TUYỆT ĐỐI không xoay lưng hay quay góc nghiêng 3/4 ngoái đầu để giữ chuẩn khuôn mặt nhân vật). Sau đoạn chung:
- Cảnh 1 (hook, 3,5s cắt từ clip Flow 4s): mặc nguyên bộ đồ ngủ ở nhà (${HOME_OUTFIT_EN} — TUYỆT ĐỐI không nhắc tới set sản phẩm trong cảnh này), chọn ĐÚNG MỘT kiểu mở màn toàn thân sống động phù hợp nhất (quạt tay lướt sóng V4, mở màn bung tay vươn lên V5, nhún vai đá nhẹ gót V1, hoặc chào nhịp nhanh ngang mặt V7), chia rõ mốc thời gian 0–1,2s (gây chú ý) → 1,2–2,5s (nhún nhịp build-up) → 2,5–3,5s (chốt đà pre-drop đón biến hình).
- Cảnh 2 (chính diện, 4,5s): đã biến hình sang trọn set đồ chính, tạo dáng lookbook liên hoàn sống động (Dynamic Posing) kết hợp nhún nhịp rất nhẹ tại chỗ, chuyển mượt qua 2–3 dáng gọn liên tiếp (ví dụ: đặt nhẹ 1 tay lên hông nghiêng đầu cười dịu → chạm nhẹ đầu ngón tay lên má/cằm nháy mắt nhẹ → thả tay chạm hờ quai túi bên hông) để người mua kịp ngắm trọn phom mặt trước; CẤM nhảy mạnh hay lắc vai/đánh hông lố.
- Cảnh 3 (góc nghiêng nhẹ & độ rủ, 4,5s + 1,5s CTA = 6,0s): xoay nhẹ phần hông và vai tại chỗ khoảng 20–25° trong khi ĐẦU VÀ MẶT vẫn nhìn thẳng về phía ống kính (TUYỆT ĐỐI không quay nghiêng 3/4 ngoái đầu), một tay khẽ chạm cạp quần hoặc vuốt nhẹ bên rìa tà váy/vải áo để lộ độ rủ và form nghiêng, rồi xoay nhẹ thân về chính diện tạo dáng kết tươi tắn (xách túi lắc nhẹ hoặc giơ nhẹ tay mở thoáng hai bên) mỉm cười tươi tới hết clip. Giữ nhân vật ở tâm khung hình, tay thoáng ở hai bên không bắt chéo che mặt trước trang phục, máy khóa cứng không lia không zoom.`;

export type CharacterInfo = {
  id: string; name: string; description: string; inFlow?: boolean;
  /** Ảnh master đứng trong phòng quay (nền để ghép đồ) và ảnh "ở nhà" cho cảnh hook, tạo một lần trong Flow rồi dùng lại. */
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
    purpose: z.enum(PURPOSES).catch('content'), // chỉ là nhãn hiển thị: giá trị lạ không đáng làm hỏng cả kịch bản
    seconds: z.number().min(1).max(10),
    onScreenText: z.string().max(150).catch(''),
    /** Chữ bồi tùy chọn ở nửa sau cảnh Hook (không bắt buộc — mặc định rỗng). */
    subText: z.string().max(120).optional().catch(''),
    videoPrompt: z.string().min(1).max(2000),
    showsProduct: z.boolean(),
    /** 'real_photo' dùng cho cảnh cận chất vải/chi tiết thật (thả ảnh/clip quay thật thay vì tạo bằng AI). */
    mediaSource: z.enum(MEDIA_SOURCES).optional().catch('flow'),
    /** Gợi ý phối đồ & kiểu tóc/phụ kiện (tiếng Anh ngắn) cho từng look để truyền thẳng vào fullTryOnPrompt. */
    stylingNote: clipped(1000).optional().catch(undefined),
    /** Tóm tắt outfit + phụ kiện bằng tiếng Việt để người dùng duyệt gu nhanh. */
    stylingSummary: clipped(500).optional().catch(undefined),
    /** 2–3 mã màu hex (#RRGGBB) chủ đạo của look. */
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

const FRAME_EN = 'Phone on a tripod, locked off, straight on at waist height with a level lens, full body from head to shoes filling ~80% of the vertical frame height with compact headroom above her head and shoes close to the bottom edge, the woman centered in a bright, airy minimalist room corner with a crisp matte off-white wall, pale-oak wood floor, slim light-wood mirror leaning on the left, bright cool-neutral natural daylight from the front-left window. Preserve exact garment colors, neckline, buttons, fabric texture, hemline length, and patterns from the starting frame with zero morphing.';

export type { HookMotionId };
export type HookMotionPreset = {
  id: HookMotionId;
  label: string;
  source: string;
  hint: string;
  looksOnly?: boolean;
};

/** 5 kiểu diễn mở đầu toàn thân rút từ kênh gốc (V1–V7), đều khóa đầu/mặt hướng thẳng camera để giữ nét khuôn mặt nhân vật. */
export const HOOK_MOTION_PRESETS: readonly HookMotionPreset[] = [
  { id: 'hand_wave', label: 'Quạt tay / Lướt sóng', source: 'V3–V4', hint: 'Múa cổ tay lướt sóng ngang ngực → dang tay nháy mắt đón drop' },
  { id: 'curtain_open', label: 'Mở màn bung tay', source: 'V5', hint: 'Nghiêng đầu phân vân → bắt chéo tay trước eo rồi bung rộng lên cao' },
  { id: 'heel_kick', label: 'Nhún vai & đá gót', source: 'V1', hint: 'Nhún vai nghiêng đầu theo beat → thu tay hông & co đá nhẹ 1 gót chân' },
  { id: 'garment_play', label: 'Tương tác phom đồ', source: 'V3–V6', hint: 'Vung nhẹ tay áo / khẽ vén lắc tà váy (giữ mặt thẳng, không xoay 360°)', looksOnly: true },
  { id: 'quick_wave', label: 'Chào nhịp nhanh', source: 'V7', hint: 'Giơ 1 tay ngang mặt vẫy chào dứt khoát → nhún vai nháy mắt đón biến hình' },
];

/** Nhận diện kiểu diễn mở đầu đang khớp với videoPrompt (hỗ trợ cả kịch bản AI mới viết hoặc bản nháp cũ). */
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

/** Tạo nhanh videoPrompt cho Cảnh 1 (Hook) theo 1 trong 5 kiểu diễn toàn thân, khớp đúng thời lượng cảnh (3,7s looks / 3,5s showcase). */
export function buildHookVideoPrompt(
  id: HookMotionId,
  opts: { style: Style; setting?: string; productName?: string; stylingNote?: string; seconds?: number },
): string {
  const isShowcase = opts.style === 'showcase';
  const sec = opts.seconds ?? (isShowcase ? SHOWCASE_TIMING.hook : LOOKS_TIMING.hook);
  const short = sec <= 2.8;
  const frame = opts.setting?.trim()
    ? `Phone on a tripod, locked off, straight on at waist height with a level lens, full body from head to shoes filling ~80% of the vertical frame height with compact headroom above her head and shoes close to the bottom edge, the woman centered in ${opts.setting.trim()}. Preserve exact garment colors, neckline, buttons, fabric texture, hemline length, and patterns from the starting frame with zero morphing.`
    : FRAME_EN;
  const outfit = isShowcase
    ? `Wearing ${HOME_OUTFIT_EN}.`
    : `Wearing ${opts.productName?.trim() ? `the hero garment (${opts.productName.trim()})` : 'the hero garment'} ${opts.stylingNote?.trim() || 'comically paired with loose pastel floral pajama shorts, clear glasses, a pink hair roller in her bangs, and black slide sandals'}.`;
  const tail = short ? 'then hold a light rhythmic bounce and cheeky smile smoothly through the rest of the clip.' : '';

  const motionById: Record<HookMotionId, string> = {
    hand_wave: short
      ? `Feet lightly planted in place with her face oriented straight toward the camera: from 0 to 0.9s she bounces her knees crisply to the beat while rolling her wrists in a fluid TikTok hand-wave across upper-chest level with a playful smile; from 0.9 to 1.8s she adds a light hip-and-shoulder sway; from 1.8 to 2.5s she opens both arms wide to her sides with a quick cheeky wink right on the pre-drop beat, ${tail}`
      : `Feet lightly planted in place with her face oriented straight toward the camera: from 0 to 1.2s she bounces her knees crisply to the beat while rolling her wrists in a fluid TikTok hand-wave across chest level with a playful smile; from 1.2 to 2.6s she sways her shoulders and hips rhythmically to the build-up beat with a cheeky amused expression; from 2.6 to 3.5s she opens both arms wide to her sides with a crisp wink right on the beat drop.`,
    curtain_open: short
      ? `Feet lightly planted in place with her face oriented straight toward the camera: from 0 to 0.9s she bounces lightly and tilts her head in playful curiosity with one fingertip briefly near her chin; from 0.9 to 1.7s she smoothly crosses her wrists low in front of her waist gathering momentum; from 1.7 to 2.5s she sweeps both arms open upward and outward in a crisp curtain-reveal with a bright grin right on the pre-drop beat, ${tail}`
      : `Feet lightly planted in place with her face oriented straight toward the camera: from 0 to 1.2s she bounces lightly to the beat and tilts her head in playful curiosity with one fingertip briefly near her cheek; from 1.2 to 2.5s she smoothly crosses her wrists low in front of her waist while bending her knees slightly to the build-up drumbeat; from 2.5 to 3.5s she sweeps both arms open upward and outward in a crisp curtain-reveal with a bright grin right on the beat drop.`,
    heel_kick: short
      ? `Feet anchored in place with her face oriented straight toward the camera: from 0 to 0.9s she bounces her shoulders playfully left and right to the beat with fingertips lightly tapping near her collar/shoulders and a cheeky smile; from 0.9 to 1.7s she pulls her hands neatly to her hips; from 1.7 to 2.5s she pops one heel up in a quick playful back-kick with a crisp wink right on the pre-drop beat (standing foot stays planted), ${tail}`
      : `Feet anchored in place with her face oriented straight toward the camera: from 0 to 1.2s she bounces her shoulders playfully left and right with a soft head tilt while her fingertips lightly touch her shoulders/hem to the beat; from 1.2 to 2.5s she pulls both hands neatly to her hips with a rhythmic knee bounce building momentum; from 2.5 to 3.5s she pops one heel up in a quick playful back-kick with a crisp wink right on the beat drop (standing foot stays planted).`,
    garment_play: short
      ? `Feet lightly planted in place with her face oriented straight toward the camera (no 360 turn): from 0 to 1.0s she playfully interacts with the garment to the beat—lightly flaring the skirt hem with a soft hip sway or swinging her sleeves in place with an amused grin; from 1.0 to 1.8s she flicks one wrist gently at waist level; from 1.8 to 2.5s she dips slightly and opens both palms outward with a wink right on the pre-drop beat, ${tail}`
      : `Feet lightly planted in place with her face oriented straight toward the camera (no 360 turn): from 0 to 1.3s she playfully interacts with the hero garment to the beat—gently lifting and flaring the skirt sides with a light hip sway (or swinging her long sleeves rhythmically in place) with a bright amused smile; from 1.3 to 2.6s she releases into a rhythmic shoulder bounce and soft wrist wave; from 2.6 to 3.5s she dips her knees slightly and opens both palms outward with a cheeky wink right on the beat drop.`,
    quick_wave: short
      ? `Feet lightly planted in place with her face oriented straight toward the camera: from 0 to 0.9s she immediately raises one hand near face height for a crisp rhythmic TikTok wave while extending her other arm lightly to her side with a bright playful smile; from 0.9 to 1.8s she bounces her shoulders twice to the beat; from 1.8 to 2.5s she lands a quick wink and open-palm beat cue right before the cut, ${tail}`
      : `Feet lightly planted in place with her face oriented straight toward the camera: from 0 to 1.1s she immediately raises one hand near face height for a crisp rhythmic TikTok wave while extending her other arm lightly to her side with a bright playful smile; from 1.1 to 2.5s she transitions into an upbeat in-place knee bounce and shoulder sway with a cheeky grin; from 2.5 to 3.5s she tilts her head with a crisp wink and opens both hands outward right on the beat drop.`,
  };

  return `${frame} ${outfit} ${motionById[id]}`.trim();
}

const EXAMPLE: Script = {
  title: 'Tiêu đề ngắn cho video',
  hookOptions: [
    'Sáng nay *lười phối* mà vẫn muốn xinh 🤭',
    'Ai kêu mặc babydoll là *giống bầu* 👀',
    'Mua 1 lần mặc từ *Noel qua Tết* luôn 🧧',
  ],
  scenes: [
    {
      purpose: 'hook', seconds: 3.7, onScreenText: 'Ai kêu mặc babydoll là *giống bầu* 👀', subText: '',
      videoPrompt: `${FRAME_EN} Wearing the hero babydoll top comically paired with loose pastel floral pajama shorts, clear glasses, a pink hair roller in her bangs, and black slide sandals. Feet lightly planted in place with her face oriented straight toward the camera: from 0 to 1.2s she bounces her knees crisply to the beat while rolling her wrists in a fluid TikTok hand-wave across chest level with a playful smile; from 1.2 to 2.6s she sways her shoulders and hips rhythmically to the build-up beat with a cheeky amused expression; from 2.6 to 3.5s she opens both arms wide to her sides with a crisp wink right on the beat drop.`,
      showsProduct: true, mediaSource: 'flow', stylingNote: 'paired comically with loose pastel pink floral pajama shorts, clear glasses, a pink hair roller in her bangs, and black slide sandals', stylingSummary: '', palette: [], tag: '',
    },
    {
      purpose: 'content', seconds: 1.8, onScreenText: '', subText: '',
      videoPrompt: `${FRAME_EN} Feet lightly planted in place with a gentle rhythmic micro-bounce to the beat: she rests one hand casually on her hip while softly opening her other hand out at waist level, tilts her head slightly, and flashes a warm natural smile at the camera, keeping the front of the top completely unobstructed.`,
      showsProduct: true, mediaSource: 'flow',
      stylingNote: 'paired with a cream satin lace-trim midi slip skirt, cream slouchy knee-high boots, burgundy glossy crescent shoulder bag tucked at her side, hair clipped half-up with a thin burgundy satin ribbon, small gold hoop earrings',
      stylingSummary: 'Chân váy lụa kem viền ren + boots kem cao cổ nhăn + túi bán nguyệt đỏ đô · tóc buộc nửa đầu thắt nơ đỏ đô, khuyên tai vàng',
      palette: ['#F5F0E6', '#7A1F2B', '#C9A97E'],
      tag: 'ĐI CAFE',
    },
  ],
  caption: 'Ai kêu mặc babydoll là giống bầu đâu bước ra đây coi 👀',
  captionOptions: [
    'Ai kêu mặc babydoll là giống bầu đâu bước ra đây coi 👀',
    'Sáng nay thay tới bộ thứ 3 mới chịu ra khỏi nhà 😂',
    'Mấy bà ưng bộ nào nhất á, tui phân vân 1 với 2 quá trờiii',
  ],
  hashtags: ['phoido', 'mixandmatch', 'miamacgi'],
  ctaText: 'Mấy bà ưng bộ mấy nhất á? 👀',
};

const SHOWCASE_EXAMPLE: Script = {
  title: 'Set đồ Tết miền Nam',
  hookOptions: [
    'Nôn *Tết* chưaaaa 🧧',
    'Tết *miền Nam* mặc vầy mát rượi nè ✨',
    '10đ cho set này, *vì*…',
  ],
  scenes: [
    {
      purpose: 'hook', seconds: 3.5, onScreenText: 'Nôn *Tết* chưaaaa 🧧', subText: '',
      videoPrompt: `${FRAME_EN} Wearing ${HOME_OUTFIT_EN}. Feet lightly planted in place with her face oriented straight toward the camera: from 0 to 1.1s she immediately raises one hand near face height for a crisp rhythmic TikTok wave while extending her other arm lightly to her side with a bright playful smile; from 1.1 to 2.5s she transitions into an upbeat in-place knee bounce and shoulder sway with a cheeky grin; from 2.5 to 3.5s she tilts her head with a crisp wink and opens both hands outward right on the beat drop.`,
      showsProduct: false, mediaSource: 'flow', stylingNote: '', stylingSummary: '', palette: [], tag: '',
    },
    {
      purpose: 'content', seconds: 4.5, onScreenText: '', subText: '',
      videoPrompt: `${FRAME_EN} Wearing the complete hero outfit set, feet lightly planted in place with a very light rhythmic sway: she transitions smoothly through three poised lookbook poses—resting one hand lightly on her hip with a soft head tilt, briefly touching fingertips near her cheek with a bright natural smile, then resting her hand gently on her handbag strap at her side—keeping the front of the outfit completely unobstructed.`,
      showsProduct: true, mediaSource: 'flow',
      stylingNote: 'paired with glossy burgundy pointed-toe slingback heels, structured cream crescent handbag tucked neatly at her side, sleek low bun with gold claw clip, delicate gold hoop earrings',
      stylingSummary: 'Set chính + slingback mũi nhọn đỏ đô + túi bán nguyệt kem · búi thấp kẹp càng cua vàng, khuyên tai tròn mảnh',
      palette: ['#F5F0E6', '#7A1F2B', '#C9A97E'],
      tag: 'TẾT',
    },
  ],
  caption: 'Nôn Tết chưaaaa 🧧',
  captionOptions: [
    'Nôn Tết chưaaaa 🧧',
    'Tết miền Nam mặc nhẹ nhàng vầy cho mát nè mấy bà ✨',
    'Đi chúc Tết mặc set này ổn áp chưa cả nhàaa 🫶',
  ],
  hashtags: ['phoido', 'setdo', 'miamacgi'],
  ctaText: 'Mặc set này đi mùng mấy hợp nhất? 🧧',
};

/** Lệnh cho AI. `forChat` thêm mẫu JSON để dán vào chatbot (Gemini API đã nhận khuôn qua schema). */
export function buildScriptPrompt(o: {
  topic: string; seconds: number; channel: string; style: Style; setting: string;
  character?: CharacterInfo; products: ProductInfo[]; forChat?: boolean; today?: Date;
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

  const goal = walk ? WALK_GOAL : looks ? LOOKS_GOAL : showcase ? SHOWCASE_GOAL : `MỤC TIÊU: người đang lướt phải dừng lại ngay giây đầu và xem tới hết. Video trả lời MỘT câu hỏi về chuyện mặc mà người xem đang tự hỏi; đây không phải quảng cáo. Nếu chủ đề chỉ là tên một sản phẩm, hãy tự tìm câu hỏi mà người cần món đó đang tự hỏi rồi xây video quanh câu hỏi ấy.

HOOK (cảnh 1): chọn MỘT kiểu hợp chủ đề nhất.
- Câu hỏi: chữ là đúng câu người xem tự hỏi ("Tất niên công ty mặc gì?"); nhân vật đang phân vân giữa hai món đồ.
- Biến hình: nhân vật chưa sửa soạn bước sát tới che kín ống kính; cảnh 2 bắt đầu từ ống kính bị che rồi nhân vật lùi ra trong outfit hoàn chỉnh.
- Tương phản: hai lựa chọn trái ngược được giơ lên cùng lúc.
- Tình huống: một việc ai cũng gặp đang xảy ra dở ("Đầy tủ. Không có gì mặc.").
- Con số: một con số cụ thể về số món, số cách, số phút ("1 áo sơ mi, 3 cách mặc").
- Kết quả trước: outfit hoàn chỉnh hiện ngay, rồi video quay lại kể từ đầu.`;

  const story = walk ? 'Outfit có mặt trọn vẹn ngay từ cảnh 1 và giữ nguyên tới hết.'
    : looks ? 'Hai look liền nhau phải khác dáng (dài rồi ngắn, rộng rồi ôm) và khác sắc độ (sáng rồi tối) để lướt qua cũng thấy khác; mỗi look hợp với một dịp khác nhau.'
    : showcase ? 'Cả 2 cảnh sau cảnh hook là cùng MỘT bộ đồ (chính diện rồi nghiêng/sau), toàn bộ tạo bằng AI Google Flow.'
    : `Mỗi cảnh phải cho người xem thêm MỘT điều mới (một lý do loại, một chi tiết, một cách mặc); bỏ cảnh nào chỉ để tạo dáng. Outfit được chốt phải xuất hiện trước giây ${Math.round(o.seconds * 0.75)}.`;

  const req1 = looks
    ? `Chia đúng ${lookCount + 1} hoặc ${lookCount + 2} cảnh: cảnh 1 là hook (purpose "hook", seconds là ${T.hook}, mediaSource "flow"); sau đó là đúng ${lookCount} outfit (${lookCount} look, purpose "content", mediaSource "flow", showsProduct là true; look 1 seconds là ${T.firstLook}, các look sau seconds là ${T.look}); nếu có sản phẩm, có thể thêm 1 cảnh cuối cận chất vải/nút áo/chi tiết thật (purpose "product", seconds là ${T.product}, mediaSource "real_photo", showsProduct là true). Không dùng "cta".`
    : showcase
    ? `Chia đúng 3 cảnh theo thứ tự (100% clip AI Google Flow, KHÔNG dùng "product", "real_photo" hay "cta"): hook (purpose "hook", seconds là ${S.hook}, mediaSource "flow", showsProduct là false); chính diện (purpose "content", seconds là ${S.content}, mediaSource "flow", showsProduct là true); nghiêng/sau (purpose "content", seconds là ${S.content}, mediaSource "flow", showsProduct là true).`
    : `Chia 3–6 cảnh. seconds của mỗi cảnh CHỈ được là 4, 6 hoặc 8 (đúng các độ dài clip Flow cho chọn); cảnh 1 dài 4 giây, các cảnh sau ưu tiên 4 hoặc 6 để nhịp nhanh. Tổng seconds phải gần ${o.seconds} giây (chênh tối đa 2 giây). purpose chỉ được là một trong 4 giá trị: "hook" (cảnh 1), "content" (diễn biến: thử, loại, chốt), "product" (cận cảnh chi tiết món đồ đang mặc), "cta" (cảnh cuối: công thức phối; không kêu gọi mua, không "xem ngay"). Đặt mediaSource là "flow" cho mọi cảnh, trừ cảnh "product" cận vải có thể đặt "real_photo" nếu có sản phẩm thật.`;

  return `Bạn là biên kịch video ngắn dọc 9:16 cho TikTok và Facebook Reels, viết tiếng Việt tự nhiên, cuốn hút.

KÊNH: ${o.channel}
CHỦ ĐỀ: ${o.topic}
ĐỘ DÀI: khoảng ${totalSec} giây.
MÙA VỤ: hôm nay là ${ddmmyyyy(today)}.${occasions.length ? ` Các dịp sắp tới: ${occasions.join(', ')}. CHỦ ĐỀ không nêu dịp thì ưu tiên dịp gần nhất hợp với món đồ.` : ''}
BỐI CẢNH: ${o.setting.trim() || (fixed ? DEFAULT_ROOM_VI : 'bạn tự chọn một bối cảnh hợp với chủ đề và trang phục')}. Giữ cùng một bối cảnh (hoặc các góc của cùng một nơi) qua mọi cảnh để video liền mạch.
NHÂN VẬT: ${o.character ? `${o.character.name} — người mẫu ảo do AI tạo, trông như người thật, xuất hiện trong clip. ${o.character.description}` : 'không có nhân vật; clip chỉ có cảnh vật và sản phẩm.'}
GIỌNG VĂN: xưng "${speaker}" / "tui" / "mình", gọi người xem là "mấy bà", "bạn" hoặc "cả nhà". Tự nhiên, đời thường, gần gũi như NGƯỜI THẬT đang đăng TikTok tán gẫu với bạn thân — KHÔNG viết kiểu AI sách giáo khoa, bài báo hay quảng cáo. Khuyến khích khẩu ngữ duyên (kéo dài âm nhẹ khi vui như "Nôn Tết chưaaaa", "ổn áp", "đỡ dừ", "nè", "haaa", "quá trờiii"). Cấm tuyệt đối: "công thức của ${speaker}", "cực xinh", "siêu hot", "must-have", "hack dáng", "sang chảnh", "chanh sả", "siêu phẩm", "đỉnh của chóp", "nàng thơ", "gái xinh", "xem ngay", "mua ngay". Không chê cơ thể (viết "muốn chân trông dài hơn / nhìn gọn eo hơn", không viết "che khuyết điểm chân ngắn / béo bụng").
SẢN PHẨM:
${product || '(không có)'}

ĐỊNH DẠNG: mỗi cảnh là MỘT clip video do AI tạo (Google Flow, tối đa 8 giây/clip) hoặc 1 ảnh/clip quay thật cho cảnh cận chất vải. ${STYLE_FORMAT[o.style]} Nhạc nền được thêm lúc đăng lên TikTok/Reels, nên clip không cần lời thoại; chữ trên màn hình và hình ảnh phải tự kể đủ câu chuyện khi xem không tiếng.

${goal}
Cấm câu chung chung kiểu "Gợi ý outfit cực xinh", "Outfit hôm nay", "Set đồ siêu hot".

CÂU CHUYỆN: ${STYLE_STORY[o.style]} ${story}
${looks ? `\n${STYLIST_LOOKS}\n` : showcase ? `\n${STYLIST_SHOWCASE}\n` : ''}
YÊU CẦU:
1. ${req1}
2. onScreenText: tiếng Việt tự nhiên như NGƯỜI THẬT gõ trực tiếp trên CapCut/TikTok — đọc lướt 1 giây là dính, không viết hoa toàn bộ, không mùi AI hay văn quảng cáo ("cực xinh", "siêu hot", "xem ngay", "mua ngay"), có thể kèm 0–1 emoji duyên ở cuối nếu hợp mood. Cảnh 1 tối đa ${fixed ? 9 : 7} từ, đặt 1 hoặc 2 từ khóa đắt nhất trong dấu sao để app tô màu (ví dụ "Nôn *Tết* chưaaaa 🧧" hoặc "Ai kêu mặc babydoll là *giống bầu* 👀"); ${looks ? LOOKS_TEXT : showcase ? SHOWCASE_TEXT : 'các cảnh khác tối đa 10 từ, không dùng dấu sao. Cảnh cuối là gợi ý phối ngắn dạng "món A + món B + món C". Có thể để trống ở cảnh nhảy.'}${fixed ? ' Riêng trường subText (chữ bồi ở nửa sau cảnh 1, tối đa 6 từ, không dấu sao): KHÔNG phải video nào cũng cần — mặc định để chuỗi rỗng ""; CHỈ điền khi câu Hook là dạng 2 nhịp cần lật/bồi (VD Hook "\'Áo hồng chỉ đi với trắng\'…" → subText "Đúng, nhưng chưa đủ"); các cảnh khác luôn để "".' : ''}
3. Chỉ nói về sản phẩm bằng "Điểm được nói". Tuyệt đối không nêu điều trong "Không được nói". Không bịa giá, khuyến mãi, chất liệu, số liệu hay đánh giá, kể cả tính từ về cảm giác khi mặc ("mát", "mềm", "tôn dáng") nếu "Điểm được nói" không ghi. Có sản phẩm thì sản phẩm là lời giải cho câu hỏi; chữ trên màn hình không mở đầu bằng tên hay giá sản phẩm.
4. Không viết rằng nhân vật đã mua, đã mặc thử hay đã dùng sản phẩm thật. Nhân vật chỉ gợi ý, minh họa cách phối.
5. videoPrompt: tiếng Anh, mô tả MỘT clip theo đúng số giây của cảnh: góc máy theo định dạng trên, động tác cụ thể theo thứ tự, trang phục (bám đúng "visualSpec" nếu có và "Điểm được nói"), bối cảnh, ánh sáng. ${looks
    ? LOOKS_VIDEO
    : showcase ? SHOWCASE_VIDEO
    : 'Hành động đã diễn ra ngay từ khung hình đầu tiên (đang bước, đang cầm, đang cài nút); không mở bằng tư thế đứng yên, không tạo dáng nhìn máy. Mỗi clip được tạo riêng nên Flow không nhớ cảnh trước: các cảnh cùng một bộ đồ phải tả trang phục bằng đúng một câu giống hệt nhau (cùng món, cùng màu); khi sửa một bộ đồ thì vẫn là món cũ, chỉ đổi cách mặc. Hai cảnh liền nhau phải khác cỡ cảnh (toàn thân, trung cảnh, cận tay và vải). Bối cảnh có đồ đạc đời thường, không phải phòng trống như studio. Cảnh 1: toàn thân hoặc trung cảnh, chừa trống phần tư phía trên khung hình, trên đầu nhân vật, để đặt chữ.'} Gọi nhân vật là "the woman"/"the man", KHÔNG mô tả khuôn mặt hay vóc dáng trong videoPrompt (app tự thêm).${fixed ? ' Trong videoPrompt luôn giữ ánh sáng trung tính để không sai lệch màu quần áo thật.' : ''} Không có chữ trên hình, không lời thoại.
6. showsProduct: true nếu nhân vật mặc hoặc cầm sản phẩm trong cảnh.
7. mediaSource, stylingNote, stylingSummary & palette: ${showcase ? 'mediaSource luôn là "flow" cho cả 3 cảnh (không dùng "real_photo").' : 'mediaSource là "flow" cho các cảnh tạo bằng Google Flow, "real_photo" cho cảnh cận chất vải thật.'} stylingNote là chuỗi tiếng Anh ngắn ${looks ? 'cho cảnh "content": đủ cả 4 lớp theo LUẬT STYLIST (quần/váy phối kèm + giày + túi đặt bên hông + kiểu tóc giữ nguyên màu tóc + 1–2 phụ kiện nhỏ không che áo); cho cảnh "hook": tả cách mặc sẵn món chính ghép với đồ ở nhà (kính cận, lô cuốn mái, dép lê, quần/áo ngủ hoa nhí tùy món chính)' : showcase ? 'cho cảnh 2 và 3: đủ giày, túi đặt bên hông, kiểu tóc và phụ kiện nhỏ hợp bảng màu set đồ (giống nhau ở cảnh 2 và 3); cho cảnh "hook": để chuỗi rỗng "" (vì dùng thẳng ảnh ở nhà có sẵn, không ghép set sản phẩm)' : 'mô tả các món phối kèm, giày, túi và kiểu tóc/phụ kiện cho cảnh "content"'} để ghép ảnh khung đầu (Try-On); các cảnh khác để chuỗi rỗng "". stylingSummary: tóm tắt đúng bộ đồ & phụ kiện đó bằng tiếng Việt ngắn gọn (1 dòng) cho mỗi cảnh "content" để người dùng duyệt gu trước khi tạo ảnh (cảnh khác để ""). palette: mảng 2–3 mã màu hex "#RRGGBB" chủ đạo của look đó cho cảnh "content" (cảnh khác để []).
8. caption & captionOptions: viết như NGƯỜI THẬT đăng TikTok/Reels ngẫu hứng — NGẮN, CÓ HỒN, ĐỜI THƯỜNG, KHÔNG MÙI AI.
   - Độ dài: chỉ 1 câu thật ngắn (3–15 từ; tối đa 2 dòng ngắn nếu kể chuyện đời thường), tối đa 140 ký tự. Có thể dùng khẩu ngữ tự nhiên của người Việt trẻ (kéo dài âm nhẹ như "Nôn Tết chưaaaa", "quá trờiii", "haaa", xưng "tui"/"mình", gọi "mấy bà"/"cả nhà"/"bạn", kèm 0–1 emoji duyên nếu hợp).
   - CẤM TUYỆT ĐỐI giọng AI rập khuôn: CẤM viết 3 đoạn kiểu bài luận, CẤM "Công thức của ${speaker}: …", CẤM phân tích dài dòng ("[Món X] chỉ cần chọn sai… là dễ bị…"), CẤM tóm tắt lại video, CẤM câu hỏi khảo sát cứng nhắc, CẤM xin tim/follow hay hối mua.
   - captionOptions: mảng đúng 3 phương án theo 3 màu sắc KHÁC NHAU để không bị 1 màu:
     (1) Siêu ngắn thả mood / bắt cảm xúc (3–7 từ, VD: "Nôn Tết chưaaaa 🧧", "Mê cái màu này xỉu ✨", "Mùa này mặc vầy là vừa đẹp nè").
     (2) Đời thường / tự thú lém lỉnh (VD: "Sáng nay thay tới bộ thứ 3 mới chịu ra khỏi nhà 😂", "Ai kêu mặc babydoll giống bầu đâu bước ra đây coi 👀").
     (3) Hỏi chuyện tự nhiên như nhắn bạn thân (VD: "Chấm điểm hộ tui set này với mấy bà ơi 🫶", "Phân vân 2 với 3 quá trờiii, mấy bà chọn bộ nào?").
   - Lấy câu tự nhiên, bắt cảm xúc nhất trong 3 câu làm caption chính.
   - hashtags: 3–8 từ khóa, không dấu, không có ký tự #.
9. title: tên ngắn cho video. hookOptions: mảng đúng 3 phương án chữ mở đầu trong video (cảnh 1) theo 3 sắc thái KHÁC NHAU để người dùng chọn (1: siêu ngắn thả mood / đời thường như người thật, VD "Nôn *Tết* chưaaaa 🧧"; 2: đánh trúng nỗi ngại thật hoặc phá định kiến bằng giọng bạn bè; 3: đa dụng / ngách thời điểm hoặc bỏ lửng gây tò mò). Mỗi câu tối đa ${fixed ? 9 : 7} từ, có 1–2 từ khóa đắt nhất trong *dấu sao*, có thể kèm 0–1 emoji duyên. Lấy câu tự nhiên, cuốn nhất làm scenes[0].onScreenText.
${walk ? `${WALK_RULES}\n` : ''}${fixed ? `10. ${fixedExtra(speaker)}\n` : ''}${o.forChat ? `\nCHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:\n${JSON.stringify(showcase ? SHOWCASE_EXAMPLE : EXAMPLE, null, 2)}` : ''}`;
}

/** Đọc kết quả dán từ chatbot: chịu được rào ```json, chữ thừa trước/sau, dấu phẩy thừa cuối mảng/object. */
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
  onScreenText: '',
  tag: 'HẸN HÒ',
  stylingNote: 'paired with cream satin lace-trim midi slip skirt, cream slouchy knee-high boots, burgundy glossy crescent shoulder bag at her side, hair half-up with thin burgundy ribbon, delicate gold hoop earrings',
  stylingSummary: 'Chân váy lụa kem viền ren + boots kem cao cổ nhăn + túi bán nguyệt đỏ đô · tóc buộc nửa đầu thắt nơ, khuyên tai vàng',
  palette: ['#F5F0E6', '#7A1F2B', '#C9A97E'],
  videoPrompt: `${FRAME_EN} Feet lightly planted in place with a subtle hip sway to the beat: she lightly touches her fingertips near her cheek with one hand while her other hand rests relaxed at her side, tilts her head gently, and gives a bright natural smile at the camera, keeping the front of the garment fully visible.`,
};

/** Lệnh để AI thiết kế lại MỘT look khác đẹp và có gu hơn, không trùng các look còn lại trong video. */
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
    .map((x, i) => `  - Look khác ${i + 1}: ${x.stylingSummary || x.stylingNote || '(chưa mô tả)'}${x.tag ? ` [${x.tag}]` : ''}`)
    .join('\n') || '  (không có)';

  return `Bạn là stylist thời trang Hàn / Douyin / Pinterest cho kênh video ngắn 9:16. Hãy thiết kế lại MỘT look mới thật sự có gu, nổi bật và đẹp mắt hơn để thay thế look hiện tại.

CHỦ ĐỀ VIDEO: ${o.topic}
MÓN CHÍNH (bắt buộc giữ nguyên): ${productLine}
BỐI CẢNH: ${o.setting.trim() || DEFAULT_ROOM_VI}
LOOK HIỆN TẠI (đang bị chê chưa đẹp / quá bình thường — BỎ HẲN hướng phối này): ${o.current.stylingSummary || o.current.stylingNote || o.current.text || '(trống)'}
CÁC LOOK KHÁC TRONG VIDEO (TUYỆT ĐỐI không trùng món phối, dáng đồ dưới hay bảng màu):
${otherLines}
${o.note?.trim() ? `YÊU CẦU RIÊNG CỦA NGƯỜI DÙNG: ${o.note.trim()}\n` : ''}
${o.style === 'showcase' ? STYLIST_SHOWCASE : STYLIST_LOOKS}

YÊU CẦU ĐẦU RA:
- onScreenText: ${isFixedTiming(o.style) ? 'để chuỗi rỗng "" (để khung hình trên đầu sạch, tập trung ngắm bộ đồ — app đã tự gắn nhãn OOTD + LOOK N và tag ở cạnh trái).' : 'tiếng Việt tối đa 8 từ, ghi dịp mặc hoặc mẹo tỷ lệ/chất liệu đáng lưu (không ghi "Look N:", không dấu sao, không emoji).'}
- tag: 1–2 từ VIẾT HOA chỉ dịp/vibe cạnh hông nếu video có trục chủ đề rõ (VD: "HẸN HÒ", "ĐI TIỆC", "DẠO PHỐ", "ĐI LÀM"); không có trục thì để chuỗi rỗng "".
- stylingNote: tiếng Anh ngắn, đủ 4 lớp (đồ phối kèm có chất liệu rõ + giày có điểm nhấn + túi đặt bên hông + kiểu tóc giữ nguyên màu tóc gốc + 1–2 phụ kiện đắt giá, không che mặt trước món chính).
- stylingSummary: tóm tắt đúng bộ đồ & phụ kiện đó bằng tiếng Việt ngắn gọn (1 dòng) để người dùng duyệt gu ngay.
- palette: mảng 2–3 mã màu hex "#RRGGBB" chủ đạo của look mới.
- videoPrompt: tiếng Anh, mở đầu bằng "${FRAME_EN}" rồi tả ĐÚNG MỘT động tác Micro-Choreography tối giản tại chỗ hợp vibe bộ đồ (chân đứng cố định với nhịp nhún cực nhẹ + 1 cử chỉ tay gọn thoáng hai bên như chống hông, mở nhẹ tay ngang eo, vẫy nhẹ ngang vai, giơ ngón trỏ/chữ V gọn, chạm nhẹ má, đặt tay hờ lên quai túi hoặc khẽ vén nhẹ tà váy + 1 điểm rơi biểu cảm tự nhiên như nghiêng đầu cười/nháy mắt; CẤM nhảy mạnh, đánh vai/lắc hông lố, bước nhún qua lại, hoặc bắt chéo tay che mặt trước áo).

CHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:
${JSON.stringify(RESTYLE_EXAMPLE, null, 2)}`;
}

export function parseRestyle(text: string): { result: RestyleResult } | { error: string } {
  const r = parseAiJson(text, RestyleSchema);
  return 'data' in r ? { result: r.data } : r;
}

/** Lệnh cho Gemini Vision đọc chính ảnh outfit mẫu (shop hoặc Pinterest) để viết chữ, bảng màu và tóm tắt khớp 100% ảnh thật. */
export function buildDescribeOutfitPrompt(o: {
  topic: string; mode: RefOutfitMode; setting: string; product?: ProductInfo;
}) {
  const p = o.product;
  const productLine = p ? `${p.name}${p.visualSpec?.trim() ? ` (${p.visualSpec.trim()})` : ''}` : o.topic;
  const imageNote = o.mode === 'shop'
    ? 'Ảnh đính kèm là ảnh mẫu của shop đang mặc sẵn sản phẩm chính và đã phối hoàn chỉnh.'
    : 'Ảnh 1 là sản phẩm chính (KHÓA CỨNG đúng màu sắc và kiểu dáng này); Ảnh 2 là ảnh outfit mẫu (Pinterest/shop khác) dùng để mượn dáng quần/váy, giày, túi, phụ kiện phối cùng Ảnh 1 (nếu màu đồ phối trong Ảnh 2 chọi với màu Ảnh 1, hãy tự điều chỉnh màu đồ phối/giày/túi trong mô tả & palette cho hài hòa với màu thật của Ảnh 1).';

  return `Bạn là biên tập viên thời trang cho kênh Mia (giọng gần gũi, thẳng thắn, tự nhiên). Hãy NHÌN KỸ ảnh đính kèm để mô tả ĐÚNG NHỮNG GÌ THẤY TRONG ẢNH (không tự bịa món đồ không có trong ảnh).

CHỦ ĐỀ VIDEO: ${o.topic}
SẢN PHẨM CHÍNH: ${productLine}
NGUỒN ẢNH: ${imageNote}
BỐI CẢNH KHI TẠO VIDEO: ${o.setting.trim() || DEFAULT_ROOM_VI}

YÊU CẦU ĐẦU RA (JSON đúng khuôn):
- onScreenText: để chuỗi rỗng "" (để khung hình trên đầu sạch, tập trung ngắm bộ đồ — app đã tự gắn nhãn OOTD + LOOK N và tag ở cạnh trái).
- tag: 1–2 từ VIẾT HOA chỉ dịp/vibe cạnh hông nếu hợp trục chủ đề (VD: "ĐI CAFE", "HẸN HÒ", "ĐI LÀM", "DẠO PHỐ", "ĐI TIỆC"); không cần thì để chuỗi rỗng "".
- stylingSummary: tóm tắt đúng bộ đồ, giày, túi, kiểu tóc và phụ kiện thấy trong ảnh bằng tiếng Việt ngắn gọn (1 dòng).
- stylingNote: mô tả ngắn bằng tiếng Anh đúng các món phối kèm, giày, túi, phụ kiện thấy trong ảnh.
- palette: mảng 2–3 mã màu hex "#RRGGBB" đại diện chính xác bảng màu chủ đạo của outfit trong ảnh.
- videoPrompt: tiếng Anh cho Google Flow, mở đầu bằng "${FRAME_EN}" rồi tả ĐÚNG MỘT động tác Micro-Choreography tối giản tại chỗ hợp vibe bộ đồ trong ảnh (chân đứng cố định với nhịp nhún cực nhẹ + 1 cử chỉ tay gọn thoáng hai bên như chống hông, mở nhẹ tay ngang eo, vẫy nhẹ ngang vai, giơ ngón trỏ/chữ V gọn, chạm nhẹ má, đặt tay hờ lên quai túi hoặc khẽ vén nhẹ tà váy + 1 điểm rơi biểu cảm tự nhiên như nghiêng đầu cười/nháy mắt; CẤM nhảy mạnh, đánh vai/lắc hông lố, bước nhún qua lại, hoặc bắt chéo tay che mặt trước áo/váy).

CHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:
${JSON.stringify(RESTYLE_EXAMPLE, null, 2)}`;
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
 * Cảnh cuối dài thêm CTA_SEC để hiện câu mời bình luận trên chính clip đó (clip Flow 4 giây còn dư).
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
 * rồi tự sinh lớp chữ (hook, nhãn OOTD/LOOK, CTA) theo bố cục của kiểu video. `brand` là nhãn cạnh hông kiểu showcase.
 */
export function applyScript(d: Draft, s: Script, opts: { brand?: string } = {}): Draft {
  const fixed = isFixedTiming(d.style);
  // Kiểu đổi đồ/showcase: CTA là chữ đè lên cảnh cuối, không phải một clip riêng.
  // Riêng showcase 1 set (video affiliate AI): bỏ hẳn cảnh cận ảnh/clip quay thật ('product' / 'real_photo').
  const filtered = d.style === 'showcase'
    ? s.scenes.filter((x) => x.purpose !== 'cta' && x.purpose !== 'product' && x.mediaSource !== 'real_photo')
    : fixed ? s.scenes.filter((x) => x.purpose !== 'cta') : s.scenes;
  const raw = filtered.length ? filtered : s.scenes;
  const secs = fixed ? fixedSeconds(d.style, raw.map((x) => x.purpose)) : raw.map((x) => Math.round(Math.min(10, Math.max(1.5, x.seconds)) * 2) / 2);
  const scenes: Scene[] = raw.map((x, i) => {
    // Kiểu showcase 1 set: cảnh hook luôn giữ nguyên ảnh ở nhà (chưa mặc set sản phẩm) để tạo cú biến hình trọn vẹn sang cảnh 2.
    const pureHomeHook = d.style === 'showcase' && x.purpose === 'hook';
    return {
      ...blankScene(),
      durationFrames: Math.round(secs[i] * FPS),
      text: x.onScreenText,
      subText: x.purpose === 'hook' ? (x.subText?.trim() ?? '') : '',
      hookMotion: x.purpose === 'hook' ? detectHookMotion(x.videoPrompt) : null,
      purpose: x.purpose,
      videoPrompt: x.videoPrompt,
      showsProduct: pureHomeHook ? false : x.showsProduct,
      mediaSource: d.style === 'showcase' ? 'flow' : (x.mediaSource ?? 'flow'),
      stylingNote: pureHomeHook ? '' : (x.stylingNote ?? ''),
      stylingSummary: x.stylingSummary?.trim() ?? '',
      palette: x.palette ?? [],
      tag: fixed ? (x.tag ?? '').trim() : '',
    };
  });
  const ctaText = fixed ? (s.ctaText?.trim() ?? '') : '';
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
 * Prompt chuyển nguyên outfit từ ảnh mẫu đẹp (Shop / Pinterest) sang Mia trong góc phòng cố định (Outfit Transfer).
 * - mode 'shop' (2 ảnh): Image 1 = Ảnh master Mia, Image 2 = Ảnh mẫu của shop mặc sẵn sản phẩm + phối đẹp.
 * - mode 'inspo' (3 ảnh): Image 1 = Ảnh master Mia, Image 2 = Ảnh sản phẩm chính, Image 3 = Ảnh outfit mẫu Pinterest/shop khác.
 */
export function fullOutfitTransferPrompt(
  mode: RefOutfitMode,
  product?: ProductInfo,
  options?: { setting?: string; subject?: 'woman' | 'man'; extraNote?: string },
) {
  const subject = options?.subject === 'man' ? 'man' : 'woman';
  const pronoun = subject === 'man' ? 'his' : 'her';
  const spec = product?.visualSpec?.trim() ? ` (${product.visualSpec.trim()})` : '';
  const productDesc = product ? `${product.name}${spec}` : 'the hero garment';
  const settingNote = options?.setting?.trim() || DEFAULT_ROOM_EN;

  if (mode === 'shop') {
    return [
      `Generate a brand-new candid 9:16 full-body lookbook photograph (create a fresh new image; do NOT modify or return Image 1 or Image 2 unchanged). Use Image 1 ONLY for the person's identity and room setting, and use Image 2 ONLY as the complete outfit reference.`,
      `Complete outfit transfer (from Image 2): completely replace ${pronoun} original base outfit from Image 1 (keep zero clothing items from Image 1) and dress the ${subject} in the EXACT complete outfit and ALL accessories worn by the model in Image 2 — including the hero garment (${productDesc}), bottoms/skirt, layering, shoes, socks, handbag (placed neatly at ${pronoun} side), belt, headwear/hat, hair accessories, eyewear, watch, and jewelry. Faithfully replicate every fabric texture, color shade, neckline, buttons, stitching, hemline length, and silhouette from Image 2. Completely discard the model's face, body, background, lighting, warm/golden color cast, shadows, and any text, price tags, logos, or watermarks from Image 2.`,
      `Identity & room consistency (from Image 1): keep 100% of the ${subject}'s face, original hair color, slender graceful body proportions, waist-height level locked-off tripod framing (straight floor baseboard, zero downward tilt), camera distance, and minimalist room corner (${settingNote}), styled with a similar hairstyle vibe to Image 2 while strictly keeping ${pronoun} original hair color from Image 1. Relaxed natural lookbook stance (weight gently shifted onto one hip in a soft natural curve with one foot stepped slightly forward, shoulders relaxed, arms loose with natural space from ${pronoun} waist — NOT standing stiffly at attention with arms glued to ${pronoun} thighs, keeping the front of the main garment completely uncovered).`,
      options?.extraNote?.trim() && `Additional adjustment: ${options.extraNote.trim()}.`,
      `Natural draping and realistic shadows where the fabric meets the body. Sharp focus, bright even cool-neutral diffused daylight (soft cool studio-clean lighting), fair bright milky-ivory porcelain skin tone matching Image 1 evenly from face to arms and legs (zero warm/yellowish cast, zero lighting bleed from Image 2, zero dark knee shadows), accurate true-to-life smartphone photo colors, full body filling ~80% of frame height with shoes near the bottom edge and compact ~15% empty wall space above ${pronoun} head. No text, no watermark.`,
    ].filter(Boolean).join('\n\n');
  }

  return [
    `Generate a brand-new candid 9:16 full-body lookbook photograph (create a fresh new image; do NOT modify or return Image 1 unchanged). Combine three references cleanly: Image 1 for identity & room, Image 2 for the exact hero garment, and Image 3 for the styling silhouette and accessories.`,
    `Hero garment (from Image 2 — STRICT COLOR LOCK): extract ONLY the hero garment shown in Image 2 (${productDesc}) — faithfully replicate its exact color shade, fabric texture, neckline shape, sleeve length, fit, buttons, stitching, hemline length, and pattern/logo with ZERO color shift and zero redesign. Ignore any other clothing items, shoes, bags, or accessories worn in Image 2.`,
    `Co-ordinated styling & full accessories (from Image 3): completely replace ${pronoun} original base outfit from Image 1 and pair the hero garment from Image 2 with the COMPLETE outfit and ALL accessories worn in Image 3 — copy the exact cut, fabric types, proportions, and styling details of the bottoms/skirt, layering (keeping the front of the Image 2 garment fully visible), shoes, socks, handbag (placed neatly at ${pronoun} side so NO strap or scarf covers the hero garment), belt, headwear/hat, hair accessories, eyewear, watch, jewelry, and hairstyle vibe from Image 3. IMPORTANT COLOR HARMONIZATION: NEVER change the color of the hero garment from Image 2; instead, if the colors of the bottoms, shoes, bag, or accessories in Image 3 clash with the hero garment's color in Image 2, automatically recolor those supporting pieces from Image 3 into a chic, harmonious stylist palette (max 3 cohesive colors, e.g. complementary neutrals like cream, charcoal, chocolate brown, black, or denim, with shoes/bag echoing a unifying tone) while keeping their exact silhouette, fabric texture, and styling details from Image 3. Completely discard the person's face, body, background, lighting, warm/golden color cast, outdoor shadows, and any text or watermarks from Image 2 and Image 3.`,
    `Identity & room consistency (from Image 1): keep 100% of the ${subject}'s face, original hair color, slender graceful body proportions, waist-height level locked-off tripod framing (straight floor baseboard, zero downward tilt), camera distance, and minimalist room corner (${settingNote}), with a relaxed natural lookbook stance (weight gently shifted onto one hip with one foot stepped slightly forward, shoulders relaxed, arms loose with natural space from ${pronoun} waist — NOT standing stiffly with arms glued to ${pronoun} thighs).`,
    options?.extraNote?.trim() && `Additional adjustment: ${options.extraNote.trim()}.`,
    `Natural draping and realistic shadows where the fabric meets the body. Sharp focus, bright even cool-neutral diffused daylight (soft cool studio-clean lighting), fair bright milky-ivory porcelain skin tone matching Image 1 evenly from face to arms and legs (zero warm/yellowish cast, zero lighting bleed from Image 2 or Image 3, zero dark knee shadows), accurate true-to-life smartphone photo colors, full body filling ~80% of frame height with shoes near the bottom edge and compact ~15% empty wall space above ${pronoun} head. No text, no watermark.`,
  ].filter(Boolean).join('\n\n');
}

/** Prompt ghép ảnh sản phẩm thật (Image 2) với nhân vật & bối cảnh tham chiếu (Image 1) để tạo ảnh khung đầu MỚI cho Flow. */
export function fullTryOnPrompt(
  product: ProductInfo,
  stylingNote = '',
  options?: { setting?: string; subject?: 'woman' | 'man'; atHome?: boolean },
) {
  const subject = options?.subject === 'man' ? 'man' : 'woman';
  const pronoun = subject === 'man' ? 'his' : 'her';
  const spec = product.visualSpec?.trim() ? ` (${product.visualSpec.trim()})` : '';
  const settingNote = options?.setting?.trim() || DEFAULT_ROOM_EN;

  return [
    options?.atHome
      ? `Generate a brand-new candid 9:16 full-body photograph (create a fresh new image; do NOT modify or return Image 1 unchanged). Use Image 1 ONLY as the identity and room reference, and depict the same ${subject} wearing the exact hero garment from Image 2: ${product.name}${spec}, paired playfully with ${pronoun} "not dressed up yet at home" details from Image 1 — keep ${pronoun} clear glasses, pink hair roller in the bangs, and black slide sandals (do NOT hold the garment on a hanger; wear it directly on ${pronoun} body: if Image 2 is a top, replace only the pajama top with Image 2 while keeping the pastel floral pajama shorts; if Image 2 is a bottom or skirt, replace only the pajama shorts with Image 2 while keeping the pastel floral pajama top; if Image 2 is a full set or dress, replace the pajamas with Image 2 while keeping the glasses, hair roller, and slide sandals).`
      : `Generate a brand-new candid 9:16 full-body lookbook photograph (create a fresh new image; do NOT modify or return Image 1 unchanged). Use Image 1 ONLY as the identity and room reference, completely replace ${pronoun} original base outfit from Image 1 (keep zero clothing items from Image 1), and depict the same ${subject} wearing a completely new styled outfit centered on the exact hero garment from Image 2: ${product.name}${spec}.`,
    `Identity & setting consistency (from Image 1 reference): keep the exact same ${subject}'s face, original hair color, slender graceful body proportions, waist-height level locked-off tripod framing (straight floor baseboard, zero downward tilt), camera distance, and minimalist room corner (${settingNote}), ${options?.atHome ? 'with a relaxed playful stance (weight gently shifted onto one hip with one foot stepped slightly forward, shoulders relaxed, hands free at her sides — do NOT glue a hand to her glasses)' : `with a relaxed natural lookbook stance (weight gently shifted onto one hip with one foot stepped slightly forward, shoulders relaxed, arms loose with natural space from ${pronoun} waist — NOT standing stiffly at attention with arms glued to ${pronoun} thighs)`}.`,
    `Hero garment accuracy (from Image 2 — extract ONLY the hero item): faithfully replicate every detail of the hero garment (${product.name}${spec}) in Image 2 — exact color shade, fabric weave/texture, neckline shape, sleeve length, fit, buttons, stitching, hemline length, and printed pattern/logo without redesigning or adding extra elements. COMPLETELY IGNORE and DO NOT copy any other clothing items, bottoms/skirts, shoes, bags, accessories, face, hairstyle, background, lighting, or warm color cast worn or present in Image 2.`,
    stylingNote.trim() && (options?.atHome
      ? `At-home hook styling: ${stylingNote.trim()}. Keep the ${subject}'s original hair color from Image 1.`
      : `Complete NEW outfit & accessories for this look (MUST replace any bottoms, shoes, bag, hairstyle, and accessories from BOTH Image 1 and Image 2): ${stylingNote.trim()}. Keep layering neat and natural, keep the ${subject}'s original hair color from Image 1, and place any handbag at the side so NO strap, scarf, or accessory covers the front of the main garment.`),
    `Natural draping and realistic shadows where the fabric meets the body. Sharp focus, bright even cool-neutral diffused daylight (soft cool studio-clean lighting), fair bright milky-ivory porcelain skin tone matching Image 1 evenly from face to arms and legs (zero warm/yellowish cast, zero lighting bleed from Image 2, zero dark knee shadows), accurate true-to-life smartphone photo colors, full body filling ~80% of frame height with shoes near the bottom edge and compact ~15% empty wall space above ${pronoun} head.`,
  ].filter(Boolean).join('\n\n');
}

const who = (c: CharacterInfo) => (c.inFlow ? c.name : `${c.name}, ${c.description.trim()}`);
const MASTER_FRAME = (setting?: string) => `Vertical 9:16 photo, phone on a tripod placed at waist height (~95cm off the floor), locked off, strictly level horizontal lens with zero downward tilt (straight floor baseboard behind her), full body from head to shoes filling ~80% of the vertical frame height (shoes close to the bottom edge with minimal wasted floor space, leaving a compact ~15% empty wall margin above the head for title text so the face stays large and crisp), the person centered, in a ${setting?.trim() || DEFAULT_ROOM_EN}. Clean luminous Seoul lookbook photography, bright cool-neutral diffused natural daylight (never dim or underexposed), fair smooth evenly toned milky-ivory porcelain skin from face to arms and legs (no dullness or dark knee shadows), sharp facial details with bright eye catchlights, accurate true-to-life colors, no text, no watermark.`;

/** Ảnh master tạo MỘT lần trong Flow: nhân vật đứng trong phòng quay với bộ đồ trơn dễ thay, làm Image 1 cho mọi lần ghép đồ. */
export function masterPhotoPrompt(c: CharacterInfo, setting?: string) {
  return `${who(c)}, graceful relaxed lookbook stance with body turned very slightly (~10 degrees), weight shifted onto one hip with one foot stepped slightly forward and arms loosely at her sides with a small gap from her waist, bright warm charming smile, wearing a plain fitted white crew-neck t-shirt neatly tucked into high-waisted tailored light-grey straight trousers and white sneakers (a neutral base outfit that is easy to replace). ${MASTER_FRAME(setting)}`;
}

/** Ảnh "ở nhà" tạo MỘT lần trong Flow: khung đầu cho mọi cảnh hook (không cần ghép đồ nếu nhân vật không cầm sản phẩm). */
export function homePhotoPrompt(c: CharacterInfo, setting?: string) {
  return `${who(c)}, not dressed up yet, wearing ${HOME_OUTFIT_EN}, graceful relaxed playful stance with weight lightly on one hip and one foot stepped slightly forward, arms relaxed naturally at her sides (hands free, NOT covering her neck or chest), bright playful amused smile looking at the camera. ${MASTER_FRAME(setting)}`;
}

const FLOW_LENGTHS = [4, 6, 8];
/** Độ dài clip Flow cho chọn (4/6/8 giây): lấy mức nhỏ nhất đủ dài cho cảnh, tối đa 8. */
export const flowSeconds = (sec: number) => FLOW_LENGTHS.find((s) => s >= sec) ?? 8;

/** Prompt video hoàn chỉnh để dán vào Flow (chế độ Frames to Video): khóa từ ảnh Start Frame + bảo toàn đồ thật. */
export function fullVideoPrompt(scene: Scene, character?: CharacterInfo, products: ProductInfo[] = [], style?: Style) {
  const sec = scene.durationFrames / FPS;
  const fixed = !!style && isFixedTiming(style);
  const isProductShot = scene.purpose === 'product';
  // Kiểu showcase 1 set: cảnh hook dùng thẳng ảnh ở nhà, không khóa Outfit lock lên cảnh này kể cả với bản nháp cũ.
  const lockProduct = scene.showsProduct && !(style === 'showcase' && scene.purpose === 'hook');
  // Kiểu đổi đồ/showcase xoay quanh món chính: khóa theo sản phẩm đầu tiên để tránh trộn chi tiết món khác.
  const activeProducts = fixed && products.length > 0 ? [products[0]] : products;
  const formatProduct = (p: ProductInfo) => (p.visualSpec?.trim() ? `${p.name} (${p.visualSpec.trim()})` : p.name);

  const isHook = scene.purpose === 'hook';
  // Cảnh cắt ngắn hơn clip Flow: app tự cắt bỏ ~0,3–0,4s khởi động đầu để vào thẳng nhịp mượt mà không mất cử chỉ/biểu cảm chính.
  const flowSec = flowSeconds(sec);
  const lengthLine = fixed && sec < flowSec
    ? isHook
      ? `Clip length: ${flowSec} seconds (the edit trims ~0.3s from the start and keeps the next ${sec} seconds — complete the main hook choreography and pre-drop cue by second ${Math.min(flowSec - 0.1, Number((sec + 0.2).toFixed(1)))} so the beat-drop climax lands right before the cut, then hold a light rhythmic bounce smoothly to the end).`
      : `Clip length: ${flowSec} seconds (the edit trims ~0.4s from the start and uses a clean ${sec}-second slice). Keep the gentle rhythmic flow smooth and continuous from frame 0 through the final frame with no sudden jumps or awkward resets.`
    : `Length: ${sec} seconds. All of the action above fits within ${sec} seconds at a natural, unhurried pace.`;

  const HOME_TRIPOD = 'Vertical 9:16 video that looks like bright, clean real phone footage shot on a tripod at waist height at home, not a commercial. Photorealistic, bright even cool-neutral natural daylight (soft cool studio-clean lighting) from the front-left window with clean luminous exposure, fair bright milky-ivory porcelain skin tone locked to the starting frame with zero darkening or warm cast, and accurate true-to-life garment colors (no dim shadows, no warm/cinematic color grading, no harsh shadows). Locked-off camera (level lens): no pan, no zoom, no cuts.';
  const FACE_LOCK = 'Keep the person\'s head and face oriented steadily forward toward the camera throughout (subtle playful tilts, smiles, and winks only — NEVER turn into side profile, never turn 3/4 away, and never look back over the shoulder) so facial features stay strictly locked to the starting frame and character reference.';
  const NO_TEXT = 'Zero morphing or redesign of clothes. No on-screen text, no subtitles, no watermark, no dialogue.';
  const cameraAndStyleLine = isProductShot
    ? 'Vertical 9:16 close-up shot framing the torso, waist, or fabric detail against the exact plain background and neutral front lighting from the starting frame. Photorealistic smartphone texture with crisp weave, stitching, and button details. Zero color shift, no warm filter, no redesign, no morphing. The hand moves gently along the edge of the fabric without covering logos, buttons, or main patterns. No on-screen text, no subtitles, no watermark, no dialogue.'
    : fixed && isHook
    ? `${HOME_TRIPOD} Lively, expressive in-place full-body TikTok opening choreography (hook build-up + crisp pre-drop cue), already underway on frame 0: clear rhythmic knee bounce, expressive shoulder/hand gestures (waist-to-face height), and playful facial expression shifts leading into a crisp beat-drop cue. Keep standing feet anchored near center (NO walking off-center, NO jumping out of frame, NO 360 spin); whole body stays in frame from head to shoes. ${FACE_LOCK} ${NO_TEXT}`
    : style === 'looks'
    ? `${HOME_TRIPOD} Subtle, effortless TikTok micro-choreography and natural lookbook posing in place, already gently underway on frame 0: small, restrained, graceful movements with relaxed shoulders and a natural facial expression beat. Keep feet lightly planted in place (anchor feet); NO jumping, NO side-to-side step-touch, NO exaggerated hip thrusts, NO wild shoulder shaking, and NO frantic arm waving. Keep arms open and graceful; NEVER cross arms tightly over the chest or block the front of the garment. Stay centered in the frame (no walking off-center, no full 360 turn), whole body stays in frame from head to shoes. ${FACE_LOCK} ${NO_TEXT}`
    : style === 'showcase'
    ? `${HOME_TRIPOD} Natural, poised lookbook dynamic posing with a very light rhythmic sway in place, already gently underway on frame 0—movements stay slow, clean, and controlled so the garment silhouette, drape, and fit remain crisp and easy to inspect. Keep feet lightly planted in place; NO energetic dancing, NO jumping, NO side-to-side step-touch, NO exaggerated hip pops or shoulder shaking. Keep arms open and graceful; NEVER cross arms or cover the front of the garment. Stay centered in the frame, whole body stays in frame from head to shoes. ${FACE_LOCK} ${NO_TEXT}`
    : 'Vertical 9:16 video that looks like real phone footage filmed by a friend, not a commercial. Photorealistic, real-looking person with natural skin texture and natural, fluid body movement. The action is already under way on the very first frame: no standing still, no stiff posing. Accurate true-to-life garment colors, no on-screen text, no subtitles, no watermark, no dialogue.';

  return [
    scene.videoPrompt.trim(),
    lengthLine,
    character && !isProductShot && (character.inFlow
      ? `The main person is ${character.name}.`
      : `The main person is ${character.name}: ${character.description.trim()} Keep the same face and hairstyle from the attached starting frame in every frame.`),
    lockProduct && activeProducts.length > 0 &&
      `Outfit lock: ${activeProducts.map(formatProduct).join(', ')}. Preserve every detail from the starting frame and attached product photos with zero morphing, no color shift, and no redesign: exact color shade, fabric weave, neckline shape, sleeve length, fit, button count/placement, stitching, hemline length, and printed pattern/logo. Do not invent logos or text.`,
    // Chỉ giữ khoảng trống trên đầu cho cảnh Hook hoặc cảnh toàn thân của kiểu cố định; KHÔNG áp vào cảnh cận chất vải (product).
    (isHook || (fixed && !isProductShot)) && (fixed
      ? 'Framing: full body from head to shoes filling ~80% of the vertical frame height with compact ~15% empty wall space above the person\'s head (for a title added later) and shoes close to the bottom edge so the face stays as large and clear as possible.'
      : 'Framing: keep the top quarter of the frame empty above the person\'s head (a title is added there later).'),
    cameraAndStyleLine,
  ].filter(Boolean).join('\n\n');
}
