// Kịch bản do AI viết: lệnh gửi đi, khuôn kết quả, cách đọc kết quả, prompt ghép đồ thật (Try-On) và prompt video cho Google Flow.
// Dùng chung cho giao diện (copy/dán) và server (gọi Gemini), nên không import module của Node.
import { z } from 'zod';
import { blankScene, type Draft, FPS, isFixedTiming, MEDIA_SOURCES, PURPOSES, type RefOutfitMode, type Scene, type Style } from './draft';
import { cleanProductKeyword } from './outfit-query';
import { buildTextClips } from './overlay';

// Bối cảnh mặc định cho kiểu đổi đồ/showcase: góc phòng tối giản, ánh sáng trung tính để không sai lệch màu quần áo thật.
const DEFAULT_ROOM_VI =
  'góc phòng tối giản: tường xám nhạt sơn mờ trơn, thảm xám đậm, gương đứng khung gỗ nghiêng nhẹ bên mép trái, ánh sáng mềm phẳng từ phía trước (không ám vàng, không bóng gắt)';
export const DEFAULT_ROOM_EN =
  'minimalist room corner with a plain smooth matte light-grey wall, dark grey low-pile carpet floor, a wooden-frame full-length mirror leaning slightly against the left wall edge, and soft even neutral front lighting (no warm cast, no harsh shadows)';
const HOME_OUTFIT_EN = 'loose pastel pink floral pajama shorts set, clear round glasses, a pink hair roller in her bangs, black slide sandals';

// ---- Nhịp cắt (giây) theo lưới phách nhạc remix ~128 BPM (1 phách ≈ 0,46s). ----
// Kiểu đổi đồ: cảnh 1 (hook) dài 3,7s (~8 phách build-up) để kịp đọc trọn hook và nén kỳ vọng trước cú drop;
// sau khi drop, các look cắt nhanh đều 1,8s/look (~4 phách/look) để xả dồn dập ép xem lại/lưu; 1,5s cuối hiện hộp CTA.
export const LOOKS_TIMING = { hook: 3.7, firstLook: 1.8, look: 1.8, product: 2 } as const;
export const SHOWCASE_TIMING = { hook: 2.5, content: 3, product: 2.5 } as const;
export const CTA_SEC = 1.5;
const MIN_LOOKS = 3, MAX_LOOKS = 3;
/** Số outfit cố định của kiểu looks: 3 outfit (3,7 + 3×1,8 + 1,5 = 10,6 giây — chỉ tốn 4 clip Google Flow: 1 hook + 3 outfit). */
export const lookCountFor = (seconds: number) =>
  Math.min(MAX_LOOKS, Math.max(MIN_LOOKS, Math.round((seconds - LOOKS_TIMING.hook - CTA_SEC - (LOOKS_TIMING.firstLook - LOOKS_TIMING.look)) / LOOKS_TIMING.look)));
const looksTotal = (n: number) => LOOKS_TIMING.hook + LOOKS_TIMING.firstLook + (n - 1) * LOOKS_TIMING.look + CTA_SEC;
const SHOWCASE_TOTAL = SHOWCASE_TIMING.hook + 2 * SHOWCASE_TIMING.content + SHOWCASE_TIMING.product + CTA_SEC;

// ---- Hook theo các nhóm tâm lý mạnh (rút từ phân tích kênh viral & hành vi lưu/bình luận). ----
const HOOKS = {
  pain: 'Nỗi ngại thật của CHÍNH món đồ đó: tự tìm điều người mua hay sợ nhất khi mặc món này (áo babydoll → sợ giống bầu/quá bánh bèo; blazer → sợ già như đi họp; croptop → sợ lộ eo; váy dài → sợ nuốt dáng; màu nổi → sợ kén da). Ví dụ: "Mặc áo babydoll hay bị *giống bầu*?", "Mặc blazer đi làm sao cho *đỡ già*?".',
  savings: 'Đa dụng / tiết kiệm: một món mặc được nhiều dịp để người xem bấm LƯU ("Mua 1 áo mà đi đủ *3 dịp*?", "Mua gì mặc cả *Noel lẫn Tết*?").',
  myth: 'Phá định kiến THẬT (cấm bịa định kiến giả kiểu "sơ mi đũi khó phối lắm" khi món đó vốn dễ phối): trích một "luật" ai cũng tin rồi lật lại ("\'Áo hồng chỉ đi với trắng\'… *chưa đủ*", "Áo bánh bèo này *đi làm* được không?").',
  niche: 'Ngách thời điểm / đời sống Việt Nam thật cụ thể: vùng miền, thời tiết, đi xe máy, phong thủy, hoặc dịp có áp lực xã hội ("Tết *miền Nam* mặc gì với quần jean?", "Nàng *mệnh Kim*, Tết không mặc áo dài?").',
  loop: 'Bỏ lửng gây tò mò: câu chưa nói hết, lời giải nằm ở nửa sau ("10 điểm cho chân váy này, *vì*…", "Sáng nay Mia *đổi ý 3 lần* vì món này").',
};
const hookMenu = (keys: (keyof typeof HOOKS)[]) => keys.map((k) => `- ${HOOKS[k]}`).join('\n');

const commentTriggers = (speaker: string) => `Chọn MỘT trong 4 mồi bình luận mạnh (xưng "${speaker}", gọi "bạn"; CẤM tuyệt đối câu hỏi khảo sát nhạt kiểu "Bạn chọn túi A hay túi B?", "Mỗi sáng bạn mất mấy phút?", "Bạn thích tiệc chiều hay tối?", hoặc "Bạn chọn Look 1 hay Look 3?" trơ trọi không có tình huống):
  1. Nhờ làm quân sư cho tình huống thật có áp lực xã hội ("Đi họp lớp / ra mắt: chốt Look 2 hay Look 3?").
  2. Tự đặt nghi vấn nhẹ vào 1 look để kéo tranh luận gu ("Look 3 có bị hơi dừ không, hay đổi giày trắng?").
  3. Chia 2 phe gu rõ rệt ("Team gọn gàng (Look 1) hay team điệu (Look 3)?").
  4. Đặt hàng tập sau ("Bạn kẹt dịp nào? Comment ${speaker} phối tập sau").`;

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
  showcase: 'Showcase MỘT set đồ / MỘT brand: nhân vật đứng giữa góc phòng tối giản, máy trên chân máy khóa cứng, chính diện, toàn thân. Không đổi đồ (trừ cảnh hook còn mặc đồ ở nhà). Mục đích vừa giữ vẻ tươi vui tự nhiên theo nhịp nhạc, vừa cho người mua online thấy rõ form trước, form nghiêng/sau và chất liệu thật để hết sợ "lên hình đẹp nhưng vải xấu". Giảm nhảy mạnh, ưu tiên chuỗi tạo dáng lookbook sống động (Dynamic Posing), xoay người chậm mượt và chạm/vuốt nhẹ vải để không làm mờ hay che mất phom đồ.',
};

// Khung câu chuyện cho từng kiểu video: lý do để người xem ở lại tới cảnh cuối.
const STYLE_STORY: Record<Style, string> = {
  dance: 'Bốn nhịp: (1) hook ở cảnh 1; (2) khoe trọn outfit theo nhịp nhảy; (3) cận một hoặc hai chi tiết đáng chú ý; (4) kết bằng công thức phối.',
  vlog: 'Bốn nhịp: (1) vấn đề: câu hỏi hoặc tình huống ở cảnh 1; (2) thử và loại: một hoặc hai phương án bị loại, mỗi phương án kèm một lý do ngắn trên màn hình ("Bộ này: quá lố"); (3) chốt: outfit được chọn, thấy trọn bộ; (4) kết bằng công thức phối.',
  walk: 'Ba nhịp: (1) cảnh 1 cho thấy ngay kết quả: trọn bộ đồ nổi bật trên nền đặc trưng nhất của nơi đó; (2) mỗi cảnh giữa là MỘT mẹo nhìn thấy được trên hình, ví dụ màu đồ nổi trên màu tường, giày đế bằng cho đường đá, lớp khoác mỏng để vào chùa, túi nhỏ đeo chéo khi đi bộ cả ngày; (3) cảnh cuối là công thức phối. Mỗi cảnh một việc và một góc khác của cùng nơi đó, không lặp lại cảnh chỉ đi bộ.',
  looks: 'Ba nhịp: (1) cảnh 1 là hook "ở nhà → lên đồ": nhân vật mặc thẳng món chính ghép lôi thôi với đồ ngủ (nếu món chính là áo thì mặc với quần đùi ngủ; là quần/váy thì mặc với áo ngủ; kèm kính cận, lô cuốn mái, dép lê — KHÔNG cầm hay giơ trên móc); (2) mỗi cảnh giữa là một look hoàn chỉnh giữ nguyên món chính, đổi quần/váy, giày, túi, tóc và phụ kiện; (3) tùy chọn 1 cảnh cận chất vải/đường may/nút áo ("product") để tăng độ tin khi bán hàng. App tự giữ look cuối thêm 1,5 giây để hiện câu mời bình luận.',
  showcase: 'Bốn cảnh: (1) hook "ở nhà → lên đồ": nhân vật mặc sẵn món/set chính nhưng còn chưa sửa soạn (đeo kính cận, kẹp lô cuốn mái, đi dép lê; nếu chỉ là áo hoặc quần/váy thì ghép với quần/áo ngủ hoa nhí — KHÔNG cầm trên móc), nhún nhẹ tại chỗ chờ nhạc drop với biểu cảm lém lỉnh; (2) lột xác hoàn toàn (tháo lô, tháo kính, lên tóc/giày/túi/phụ kiện), tạo dáng lookbook sống động chính diện toàn thân kết hợp nhún nhịp rất nhẹ để khoe trọn phom mặt trước; (3) xoay người chậm, mượt tại chỗ sang nghiêng 3/4, ngoái lại cười nhìn máy rồi xoay nhẹ về để thấy form nghiêng/sau (chỉ quay hẳn lưng khi visualSpec có tả mặt sau); (4) cận chất vải / cúc / cạp / họa tiết thật. App tự giữ cảnh cuối thêm 1,5 giây để hiện câu mời bình luận.',
};

// Kiểu dạo phố: video khoe ngoại hình nhân vật kéo người xem nam rồi mất họ sau 3 giây,
// nên mục tiêu là trả lời câu hỏi "đi nơi này mặc gì" của người xem nữ.
const WALK_GOAL = `MỤC TIÊU: người xem chính là phụ nữ 25–34 đang chuẩn bị đi chơi ở nơi đó và tự hỏi nên mặc gì. Họ dừng lại vì video trả lời đúng câu hỏi ấy, và xem tiếp vì mỗi cảnh có thêm một mẹo dùng được. Đây không phải video khoe ngoại hình hay thần thái của nhân vật, cũng không phải quảng cáo sản phẩm.

HOOK (cảnh 1): ngay khung hình đầu đã thấy trọn bộ đồ trên nền đặc trưng nhất của nơi chốn, nhân vật đang làm dở một việc; trong 2 giây đầu phải có một thay đổi nhìn thấy được (vạt áo khoác bay khi được kéo lại, máy lia từ cảnh vật sang trọn bộ đồ). Chữ nói với người đang chuẩn bị đi, gắn nơi chốn với chuyện mặc, không nhắc tên sản phẩm. Chọn MỘT kiểu: lời khuyên ngược ("Đừng mặc đồ tối đi Hội An"), lợi ích cụ thể ("Mặc gì để ảnh Hội An nào cũng đẹp?"), con số về mẹo ("3 mẹo mặc đẹp ở phố cổ"). Không khen ngoại hình nhân vật, không dùng "nàng thơ", "gái xinh", "POV"; không bịa phản ứng của người khác ("ai cũng hỏi link").`;
const WALK_RULES = '9. Riêng kiểu dạo phố: mỗi cảnh giữa có onScreenText là một mẹo tối đa 10 từ, khớp với điều thấy trên hình ("Tường vàng: chọn đồ màu pastel"). Sản phẩm chỉ là thứ nhân vật đang mặc. videoPrompt tả nơi chốn bằng đặc điểm nhìn thấy được (màu tường, mái ngói, đèn lồng, hàng cây, mặt hồ), không có biển hiệu, logo hay chữ; không có người khác ở gần nhân vật; nhân vật luôn đang làm một việc, không đứng tạo dáng, không vuốt tóc hay ưỡn người nhìn máy; máy ngang tầm ngực, không góc thấp, không quay chậm khoe dáng, không cận vào chân hay thân người; ít nhất một cảnh cận tay chạm vải cho thấy rõ họa tiết và chất liệu; cỡ cảnh xen kẽ toàn thân, trung cảnh và cận.';

const HOOK_SHARED = `Nhân vật chưa sửa soạn ở cảnh 1: MẶC SẴN món/set chính ngay trên người nhưng còn lôi thôi (kính cận, lô cuốn tóc mái, dép lê; nếu món chính là áo thì ghép với quần đùi ngủ hoa nhí, là quần/váy thì ghép với áo ngủ/áo thun ở nhà — KHÔNG cầm hay giơ đồ trên móc), biểu cảm lém lỉnh tự nhiên, đứng cố định một chỗ nhún nhẹ theo nhịp nhạc build-up ngay từ khung hình đầu (đầu gối nhún nhẹ, vai nghiêng trái–phải mềm mại, kèm 1 cử chỉ tay gọn như xoay cổ tay/mở lòng bàn tay — KHÔNG đứng đơ, KHÔNG giữ tay dính trên gọng kính suốt cảnh, và CẤM nhảy giật cục hay lắc hông/vai quá lố), và ở nửa giây cuối chốt bằng một động tác dẫn chuyển cảnh gọn (bắt chéo nhẹ hai cổ tay trước eo rồi mở thoáng ra hai bên, hoặc nghiêng đầu nháy mắt kèm nhún nhẹ đúng nhịp drop). Hình ảnh "ở nhà lôi thôi nhưng vẫn mặc sẵn món đồ đó nhún nhịp duyên dáng suốt ~3,7 giây build-up" vừa đủ thời gian đọc trọn chữ hook, vừa nén tò mò để bung nổ tương phản khi nhạc drop sang loạt look phía sau.`;

// Kiểu đổi đồ nhiều look: kéo reach (lưu, xem lại, bình luận).
const LOOKS_GOAL = `MỤC TIÊU: kéo reach, lượt LƯU và BÌNH LUẬN. Người đang lướt phải dừng ngay giây đầu vì thấy đúng nỗi ngại của mình, xem hết vì mỗi look cho thêm một cách phối có gu đáng lưu, và muốn bình luận ở cuối. Đây không phải quảng cáo lộ liễu. Món chính là sản phẩm đầu tiên trong mục SẢN PHẨM; không có sản phẩm thì bạn tự chọn một món cơ bản hợp chủ đề.

HOOK (cảnh 1): gắn với MỘT nỗi ngại thật của chính món đồ hoặc MỘT dịp cụ thể (CHỦ ĐỀ có nêu dịp thì dùng đúng dịp đó; không nêu thì chọn dịp trong MÙA VỤ hoặc tình huống đời sống thật). Chọn MỘT kiểu:
${hookMenu(['pain', 'savings', 'myth', 'loop'])}
Cấm câu chung chung kiểu "Đi làm cả tuần mặc gì?", "Cuối tuần đi cà phê mặc gì?", "Món này mặc được mấy kiểu?", "Món này phối với gì?". Chỉ được hỏi "mặc gì?" khi kèm ngách hoặc ràng buộc thật cụ thể.
${HOOK_SHARED} Đặt showsProduct là true ở cảnh 1 (nhân vật mặc sẵn món chính ghép với đồ ở nhà). Lời đáp là look 1, hiện ra ngay ở cảnh 2 với đầy đủ trang phục, giày, tóc và phụ kiện.`;

// Kiểu showcase 1 set/brand: chốt đơn (tin vào form và chất liệu thật).
const SHOWCASE_GOAL = `MỤC TIÊU: chốt đơn và kéo bình luận. Người xem đã quan tâm tới món này phải thấy rõ form trước, form nghiêng/sau và chất liệu thật, để hết sợ "lên hình đẹp nhưng vải xấu". Sản phẩm chính là sản phẩm đầu tiên trong mục SẢN PHẨM (thường là một set hoặc một món của MỘT brand); không có sản phẩm thì bạn tự chọn một set hợp chủ đề.

HOOK (cảnh 1): ngách càng hẹp càng tốt (nỗi ngại thật về dáng/màu, vùng miền, thời tiết, dịp trong MÙA VỤ, phong thủy, hoặc dáng người nếu "Điểm được nói" có ghi). Chọn MỘT kiểu:
${hookMenu(['niche', 'pain', 'loop', 'myth'])}
Không mở đầu bằng tên brand hay giá.
${HOOK_SHARED} Đặt showsProduct là true ở cảnh 1.`;

const LOOKS_TEXT = 'các cảnh look ("content") ĐỂ TRỐNG chuỗi "" (không chèn chữ lên đầu từng look để khung hình sạch và người xem tập trung ngắm trọn bộ đồ — app đã tự gắn nhãn OOTD + LOOK N ở cạnh trái, kèm tag ngắn nếu video có trục chủ đề). Nếu có cảnh cuối "product", để trống "" hoặc ghi cực ngắn 2–4 từ về chi tiết vải/cúc thật có trong "Điểm được nói".';
const SHOWCASE_TEXT = 'cảnh 2 và 3 ("content") ĐỂ TRỐNG chuỗi "" (chỉ giữ chữ hook ở đầu và nhãn OOTD/brand ở cạnh trái để khung hình thoáng sạch, không rối mắt); cảnh 4 ("product") để trống "" hoặc ghi cực ngắn 2–4 từ về chi tiết thật (cúc, đường may, họa tiết) có trong "Điểm được nói".';
const fixedExtra = (speaker: string) => `tag: nhãn chủ đề tối đa 3 từ VIẾT HOA hiện cạnh hông cho từng cảnh "content", dùng khi video có một trục chủ đề rõ để người xem lướt vẫn hiểu logic phối (mùa: "XUÂN", "HẠ", "THU", "ĐÔNG"; dịp: "ĐI LÀM", "ĐI CHƠI", "TẾT"; chuyển mùa: "THU/ĐÔNG → TẾT"); không có trục thì để chuỗi rỗng. ctaText: tối đa 9 từ, hiện ở 1,5 giây cuối ngay trên video (vì đa số người xem không đọc caption), không emoji. ${commentTriggers(speaker)}`;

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

const SHARED_FRAME = 'mở đầu videoPrompt bằng CÙNG một đoạn giống nhau từng chữ: góc máy ("Phone on a tripod, locked off, straight on at chest height, full body from head to shoes, the woman centered"), bối cảnh (tường, thảm, gương, ánh sáng phẳng trung tính), và câu giữ nguyên trang phục ("Preserve exact garment colors, neckline, buttons, fabric texture, hemline length, and patterns from the starting frame with zero morphing").';
const PRODUCT_SHOT = 'Riêng cảnh "product": chuyển sang góc cận ngang ngực/eo (close-up vertical shot), nền trơn và ánh sáng trung tính giống cảnh trước, tay khẽ chạm/vuốt nhẹ bên rìa mặt vải mà không che cúc/logo/họa tiết chính.';
const LOOKS_VIDEO = `Mỗi clip được tạo riêng bằng Frames to Video từ ảnh khung đầu đã ghép sẵn đồ thật (khi dựng, app sẽ tự cắt bỏ ~0,4s khởi động đầu của các clip look để vào thẳng nhịp mượt). Với cảnh "hook" và mọi cảnh "content" (look), ${SHARED_FRAME} Sau đoạn chung tả chuyển động **Micro-Choreography tối giản tại chỗ** (chân gần như cố định một chỗ — Anchor Feet, nhún gối/đổi trọng tâm rất nhẹ, CẤM nhảy biên độ lớn, CẤM step-touch qua lại, CẤM đánh vai/lắc hông mạnh gây lố): riêng cảnh "hook" (~3,7s build-up) nhún nhẹ tinh nghịch tại chỗ theo nhịp chờ drop rồi chốt 1 cử chỉ mở màn gọn ở 0,5s cuối (bắt chéo nhẹ hai cổ tay rồi mở thoáng ra hai bên, hoặc nghiêng đầu nháy mắt); mỗi cảnh "content" (look) CHỈ chọn **ĐÚNG MỘT** động tác đơn gọn khớp vibe bộ đồ + 1 điểm rơi biểu cảm (hai look liền nhau KHÔNG lặp động tác): (a) nữ tính/váy mềm: mở nhẹ hai bàn tay ngang eo hoặc 1 tay chạm nhẹ má/cằm + nghiêng đầu cười dịu; (b) tươi vui/năng động: 1 tay chống hông nhẹ + tay kia vẫy chào gọn ngang vai hoặc xoay cổ tay nhẹ + mỉm cười/nháy mắt; (c) cá tính/denim/blazer: đổi trọng tâm nhẹ sang 1 bên hông, 1 tay đút túi/chống hông + tay kia giơ ngón trỏ chỉ nhịp nhẹ hoặc làm dấu chữ V gọn + cười tự tin; (d) thanh lịch/có túi: nhún nhịp cực nhẹ, 1 tay đặt hờ lên quai túi bên hông, tay kia thả lỏng + nghiêng đầu cười tươi; (e) váy xòe/vải rủ: tay khẽ chạm/vén nhẹ mép tà váy kèm xoay hông nhẹ ~20° để thấy độ rủ. Giữ nhân vật ở đúng tâm khung hình (không đi lệch tâm, không xoay lưng 360 độ), TUYỆT ĐỐI không bắt chéo tay sát ngực hay che mặt trước món chính/hàng cúc/logo, máy khóa cứng không lia không zoom. ${PRODUCT_SHOT}`;
const SHOWCASE_VIDEO = `Mỗi clip được tạo riêng bằng Frames to Video từ ảnh khung đầu đã ghép sẵn đồ thật. Với cảnh "hook" và hai cảnh "content", ${SHARED_FRAME} Sau đoạn chung tả chuyển động **tạo dáng lookbook sống động (Dynamic Posing) kết hợp nhún nhịp rất nhẹ** (chân gần như đứng cố định, CẤM nhảy mạnh hay lắc vai/đánh hông lố để khách ngắm trọn phom đồ): cảnh 1 (hook) nhún nhẹ tinh nghịch tại chỗ trong đồ ở nhà rồi chốt bằng cử chỉ mở nhẹ hai tay sang hai bên đón nhạc drop; cảnh 2 (chính diện) chuyển mượt giữa 2 dáng lookbook gọn tại chỗ (ví dụ đặt nhẹ 1 tay lên hông, nghiêng đầu cười dịu rồi thả tay chạm nhẹ quai túi/cạp quần, giữ nhịp nhún cực nhẹ) để khoe trọn phom mặt trước; cảnh 3 (nghiêng/sau) xoay người chậm và mượt tại chỗ sang góc nghiêng 3/4, tay khẽ chạm cạp quần/tà váy, ngoái đầu mỉm cười nhìn ống kính rồi xoay nhẹ về chính diện (không nhảy/lắc vai khi xoay). Giữ nhân vật ở tâm khung hình, tay thoáng ở hai bên không bắt chéo che mặt trước trang phục, máy khóa cứng không lia không zoom. ${PRODUCT_SHOT}`;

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
  hashtags: z.array(z.string().max(60)).max(15),
  ctaText: z.string().max(80).optional().catch(undefined),
  hookOptions: z.array(z.string().max(150)).max(5).optional().catch([]),
});
export type Script = z.infer<typeof ScriptSchema>;

const FRAME_EN = 'Phone on a tripod, locked off, straight on at chest height, full body from head to shoes, the woman centered in a minimalist room corner with plain smooth matte light-grey wall, dark grey carpet, wooden mirror leaning on the left, soft neutral front lighting. Preserve exact garment colors, neckline, buttons, fabric texture, hemline length, and patterns from the starting frame with zero morphing.';
const EXAMPLE: Script = {
  title: 'Tiêu đề ngắn cho video',
  hookOptions: [
    'Mặc áo babydoll hay bị *giống bầu*?',
    'Mua gì mặc cả *Noel lẫn Tết*?',
    '10 điểm cho chiếc áo này, *vì*…',
  ],
  scenes: [
    {
      purpose: 'hook', seconds: 3.7, onScreenText: 'Mặc áo babydoll hay bị *giống bầu*?',
      videoPrompt: `${FRAME_EN} Wearing the hero babydoll top comically paired with loose pastel floral pajama shorts, clear glasses, a pink hair roller in her bangs, and black slide sandals. Feet lightly planted in place with a gentle rhythmic micro-bounce and subtle shoulder sway to the build-up beat, giving a playful cheeky smile; in the final half-second she lightly crosses her wrists near her waist and opens both hands out to her sides with a quick wink right on the beat drop.`,
      showsProduct: true, mediaSource: 'flow', stylingNote: 'paired comically with loose pastel pink floral pajama shorts, clear glasses, a pink hair roller in her bangs, and black slide sandals', stylingSummary: '', palette: [], tag: '',
    },
    {
      purpose: 'content', seconds: 1.8, onScreenText: '',
      videoPrompt: `${FRAME_EN} Feet lightly planted in place with a gentle rhythmic micro-bounce to the beat: she rests one hand casually on her hip while softly opening her other hand out at waist level, tilts her head slightly, and flashes a warm natural smile at the camera, keeping the front of the top completely unobstructed.`,
      showsProduct: true, mediaSource: 'flow',
      stylingNote: 'paired with a cream satin lace-trim midi slip skirt, cream slouchy knee-high boots, burgundy glossy crescent shoulder bag tucked at her side, hair clipped half-up with a thin burgundy satin ribbon, small gold hoop earrings',
      stylingSummary: 'Chân váy lụa kem viền ren + boots kem cao cổ nhăn + túi bán nguyệt đỏ đô · tóc buộc nửa đầu thắt nơ đỏ đô, khuyên tai vàng',
      palette: ['#F5F0E6', '#7A1F2B', '#C9A97E'],
      tag: 'ĐI CAFE',
    },
  ],
  caption: 'Áo dáng babydoll chỉ cần chọn sai quần là dễ bị phồng ngay.\nCông thức của Mia: thả vạt với quần ống đứng để cân lại phần thân dưới.\nĐi gặp bạn cũ cuối tuần: chốt Look 1 hay Look 2 cho đỡ sến?',
  hashtags: ['phoido', 'mixandmatch', 'miamacgi'],
  ctaText: 'Team gọn gàng (Look 1) hay team điệu (Look 2)?',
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
    : showcase ? 'Cả 3 cảnh sau cảnh hook là cùng MỘT bộ đồ, mỗi cảnh cho thấy thêm một mặt của sản phẩm.'
    : `Mỗi cảnh phải cho người xem thêm MỘT điều mới (một lý do loại, một chi tiết, một cách mặc); bỏ cảnh nào chỉ để tạo dáng. Outfit được chốt phải xuất hiện trước giây ${Math.round(o.seconds * 0.75)}.`;

  const req1 = looks
    ? `Chia đúng ${lookCount + 1} hoặc ${lookCount + 2} cảnh: cảnh 1 là hook (purpose "hook", seconds là ${T.hook}, mediaSource "flow"); sau đó là đúng ${lookCount} outfit (${lookCount} look, purpose "content", mediaSource "flow", showsProduct là true; look 1 seconds là ${T.firstLook}, các look sau seconds là ${T.look}); nếu có sản phẩm, có thể thêm 1 cảnh cuối cận chất vải/nút áo/chi tiết thật (purpose "product", seconds là ${T.product}, mediaSource "real_photo", showsProduct là true). Không dùng "cta".`
    : showcase
    ? `Chia đúng 4 cảnh theo thứ tự: hook (purpose "hook", seconds là ${S.hook}, mediaSource "flow", showsProduct là true); chính diện (purpose "content", seconds là ${S.content}, mediaSource "flow", showsProduct là true); nghiêng/sau (purpose "content", seconds là ${S.content}, mediaSource "flow", showsProduct là true); cận chất liệu (purpose "product", seconds là ${S.product}, mediaSource "${o.products.length ? 'real_photo' : 'flow'}", showsProduct là true). Không dùng "cta".`
    : `Chia 3–6 cảnh. seconds của mỗi cảnh CHỈ được là 4, 6 hoặc 8 (đúng các độ dài clip Flow cho chọn); cảnh 1 dài 4 giây, các cảnh sau ưu tiên 4 hoặc 6 để nhịp nhanh. Tổng seconds phải gần ${o.seconds} giây (chênh tối đa 2 giây). purpose chỉ được là một trong 4 giá trị: "hook" (cảnh 1), "content" (diễn biến: thử, loại, chốt), "product" (cận cảnh chi tiết món đồ đang mặc), "cta" (cảnh cuối: công thức phối; không kêu gọi mua, không "xem ngay"). Đặt mediaSource là "flow" cho mọi cảnh, trừ cảnh "product" cận vải có thể đặt "real_photo" nếu có sản phẩm thật.`;

  return `Bạn là biên kịch video ngắn dọc 9:16 cho TikTok và Facebook Reels, viết tiếng Việt tự nhiên, cuốn hút.

KÊNH: ${o.channel}
CHỦ ĐỀ: ${o.topic}
ĐỘ DÀI: khoảng ${totalSec} giây.
MÙA VỤ: hôm nay là ${ddmmyyyy(today)}.${occasions.length ? ` Các dịp sắp tới: ${occasions.join(', ')}. CHỦ ĐỀ không nêu dịp thì ưu tiên dịp gần nhất hợp với món đồ.` : ''}
BỐI CẢNH: ${o.setting.trim() || (fixed ? DEFAULT_ROOM_VI : 'bạn tự chọn một bối cảnh hợp với chủ đề và trang phục')}. Giữ cùng một bối cảnh (hoặc các góc của cùng một nơi) qua mọi cảnh để video liền mạch.
NHÂN VẬT: ${o.character ? `${o.character.name} — người mẫu ảo do AI tạo, trông như người thật, xuất hiện trong clip. ${o.character.description}` : 'không có nhân vật; clip chỉ có cảnh vật và sản phẩm.'}
GIỌNG VĂN: xưng "${speaker}", gọi người xem là "bạn" hoặc "tụi mình". Gần gũi, thẳng thắn, hơi lém lỉnh như cô bạn có gu đang đứng trước tủ đồ — KHÔNG viết giọng quảng cáo hay bài báo. Nên dùng: "công thức", "phối", "chốt", "đổi ý", "mặc lại". Cấm tuyệt đối: "cực xinh", "siêu hot", "must-have", "hack dáng", "sang chảnh", "chanh sả", "siêu phẩm", "đỉnh của chóp", "nàng thơ", "gái xinh", "xem ngay", "mua ngay". Không chê cơ thể (viết "muốn chân trông dài hơn / nhìn gọn eo hơn", không viết "che khuyết điểm chân ngắn / béo bụng").
SẢN PHẨM:
${product || '(không có)'}

ĐỊNH DẠNG: mỗi cảnh là MỘT clip video do AI tạo (Google Flow, tối đa 8 giây/clip) hoặc 1 ảnh/clip quay thật cho cảnh cận chất vải. ${STYLE_FORMAT[o.style]} Nhạc nền được thêm lúc đăng lên TikTok/Reels, nên clip không cần lời thoại; chữ trên màn hình và hình ảnh phải tự kể đủ câu chuyện khi xem không tiếng.

${goal}
Cấm câu chung chung kiểu "Gợi ý outfit cực xinh", "Outfit hôm nay", "Set đồ siêu hot".

CÂU CHUYỆN: ${STYLE_STORY[o.style]} ${story}
${looks ? `\n${STYLIST_LOOKS}\n` : showcase ? `\n${STYLIST_SHOWCASE}\n` : ''}
YÊU CẦU:
1. ${req1}
2. onScreenText: tiếng Việt, đọc nhanh được, không viết hoa toàn bộ, giọng nói chuyện với bạn, không dùng giọng quảng cáo ("cực xinh", "siêu hot", "xem ngay", "mua ngay"), không dùng emoji (app không in được emoji lên video). Cảnh 1 tối đa ${fixed ? 9 : 7} từ, đặt 1 hoặc 2 từ khóa đắt nhất trong dấu sao để app tô màu (ví dụ "3 góc *sống ảo* ở Hội An"); ${looks ? LOOKS_TEXT : showcase ? SHOWCASE_TEXT : 'các cảnh khác tối đa 10 từ, không dùng dấu sao. Cảnh cuối là công thức phối viết dạng "món A + món B + món C". Có thể để trống ở cảnh nhảy.'}
3. Chỉ nói về sản phẩm bằng "Điểm được nói". Tuyệt đối không nêu điều trong "Không được nói". Không bịa giá, khuyến mãi, chất liệu, số liệu hay đánh giá, kể cả tính từ về cảm giác khi mặc ("mát", "mềm", "tôn dáng") nếu "Điểm được nói" không ghi. Có sản phẩm thì sản phẩm là lời giải cho câu hỏi; chữ trên màn hình không mở đầu bằng tên hay giá sản phẩm.
4. Không viết rằng nhân vật đã mua, đã mặc thử hay đã dùng sản phẩm thật. Nhân vật chỉ gợi ý, minh họa cách phối.
5. videoPrompt: tiếng Anh, mô tả MỘT clip theo đúng số giây của cảnh: góc máy theo định dạng trên, động tác cụ thể theo thứ tự, trang phục (bám đúng "visualSpec" nếu có và "Điểm được nói"), bối cảnh, ánh sáng. ${looks
    ? LOOKS_VIDEO
    : showcase ? SHOWCASE_VIDEO
    : 'Hành động đã diễn ra ngay từ khung hình đầu tiên (đang bước, đang cầm, đang cài nút); không mở bằng tư thế đứng yên, không tạo dáng nhìn máy. Mỗi clip được tạo riêng nên Flow không nhớ cảnh trước: các cảnh cùng một bộ đồ phải tả trang phục bằng đúng một câu giống hệt nhau (cùng món, cùng màu); khi sửa một bộ đồ thì vẫn là món cũ, chỉ đổi cách mặc. Hai cảnh liền nhau phải khác cỡ cảnh (toàn thân, trung cảnh, cận tay và vải). Bối cảnh có đồ đạc đời thường, không phải phòng trống như studio. Cảnh 1: toàn thân hoặc trung cảnh, chừa trống phần tư phía trên khung hình, trên đầu nhân vật, để đặt chữ.'} Gọi nhân vật là "the woman"/"the man", KHÔNG mô tả khuôn mặt hay vóc dáng trong videoPrompt (app tự thêm).${fixed ? ' Trong videoPrompt luôn giữ ánh sáng trung tính để không sai lệch màu quần áo thật.' : ''} Không có chữ trên hình, không lời thoại.
6. showsProduct: true nếu nhân vật mặc hoặc cầm sản phẩm trong cảnh.
7. mediaSource, stylingNote, stylingSummary & palette: mediaSource là "flow" cho các cảnh tạo bằng Google Flow, "real_photo" cho cảnh cận chất vải thật. stylingNote là chuỗi tiếng Anh ngắn ${looks ? 'cho cảnh "content": đủ cả 4 lớp theo LUẬT STYLIST (quần/váy phối kèm + giày + túi đặt bên hông + kiểu tóc giữ nguyên màu tóc + 1–2 phụ kiện nhỏ không che áo); cho cảnh "hook": tả cách mặc sẵn món chính ghép với đồ ở nhà (kính cận, lô cuốn mái, dép lê, quần/áo ngủ hoa nhí tùy món chính)' : showcase ? 'cho cảnh 2 và 3: đủ giày, túi đặt bên hông, kiểu tóc và phụ kiện nhỏ hợp bảng màu set đồ (giống nhau ở cảnh 2 và 3); cho cảnh "hook": tả mặc sẵn set/món chính nhưng chưa sửa soạn (kính cận, lô cuốn mái, dép lê, tóc chưa làm)' : 'mô tả các món phối kèm, giày, túi và kiểu tóc/phụ kiện cho cảnh "content"'} để ghép ảnh khung đầu (Try-On); các cảnh khác để chuỗi rỗng "". stylingSummary: tóm tắt đúng bộ đồ & phụ kiện đó bằng tiếng Việt ngắn gọn (1 dòng) cho mỗi cảnh "content" để người dùng duyệt gu trước khi tạo ảnh (cảnh khác để ""). palette: mảng 2–3 mã màu hex "#RRGGBB" chủ đạo của look đó cho cảnh "content" (cảnh khác để []).
8. caption: tiếng Việt, tối đa 300 ký tự, viết 2–3 dòng ngắn (xuống dòng bằng \\n) đúng giọng ${speaker} / bạn. Dòng đầu (tối đa 12 từ, phần hiện trước chữ "xem thêm"): một nhận định thẳng thắn, nỗi ngại thật ai cũng gặp, hoặc từ khóa người ta hay tìm (ví dụ "Áo babydoll chỉ cần chọn sai quần là dễ bị phồng ngay"). Cấm mở bằng câu tả lại video ("Cùng ${speaker} dạo…", "Outfit hôm nay…", "Đi X mặc gì?"). Dòng hai: MỘT công thức/mẹo tỷ lệ dùng được ngay hoặc thông tin thật từ "Điểm được nói" (tuyệt đối không tự bịa số đo, chất liệu hay bảng size). Dòng ba: ${commentTriggers(speaker)} Không xin thả tim/follow, không hối mua. hashtags: 3–8 từ khóa, không dấu, không có ký tự #.
9. title: tên ngắn cho video. hookOptions: mảng đúng 3 phương án chữ mở đầu (cảnh 1) theo 3 hướng tâm lý KHÁC NHAU (1: nỗi ngại thật của chính món đồ hoặc phá định kiến; 2: đa dụng / ngách thời điểm; 3: bỏ lửng gây tò mò). Mỗi câu tối đa ${fixed ? 9 : 7} từ, có 1–2 từ khóa đắt nhất trong *dấu sao*, không emoji. Lấy câu mạnh nhất làm scenes[0].onScreenText.
${walk ? `${WALK_RULES}\n` : ''}${fixed ? `10. ${fixedExtra(speaker)}\n` : ''}${o.forChat ? `\nCHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:\n${JSON.stringify(EXAMPLE, null, 2)}` : ''}`;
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
  const raw = fixed ? s.scenes.filter((x) => x.purpose !== 'cta') : s.scenes;
  const secs = fixed ? fixedSeconds(d.style, raw.map((x) => x.purpose)) : raw.map((x) => Math.round(Math.min(10, Math.max(1.5, x.seconds)) * 2) / 2);
  const scenes: Scene[] = raw.map((x, i) => ({
    ...blankScene(),
    durationFrames: Math.round(secs[i] * FPS),
    text: x.onScreenText,
    purpose: x.purpose,
    videoPrompt: x.videoPrompt,
    showsProduct: x.showsProduct,
    mediaSource: x.mediaSource ?? 'flow',
    stylingNote: x.stylingNote ?? '',
    stylingSummary: x.stylingSummary?.trim() ?? '',
    palette: x.palette ?? [],
    tag: fixed ? (x.tag ?? '').trim() : '',
  }));
  const ctaText = fixed ? (s.ctaText?.trim() || (d.style === 'looks' ? 'Team gọn gàng hay team điệu? Comment số look nhé' : 'Đi dịp nào hợp set này nhất? Comment nhé')) : '';
  const hookFirst = scenes[0]?.text.trim();
  const hookOptions = [...new Set([hookFirst, ...(s.hookOptions ?? []).map((h) => h.trim())].filter(Boolean))].slice(0, 4);
  const next: Draft = {
    ...d, scenes, ctaText, hookOptions, caption: s.caption,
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
      `Complete outfit transfer (from Image 2): completely replace ${pronoun} original base outfit from Image 1 (keep zero clothing items from Image 1) and dress the ${subject} in the EXACT complete outfit and ALL accessories worn by the model in Image 2 — including the hero garment (${productDesc}), bottoms/skirt, layering, shoes, socks, handbag (placed neatly at ${pronoun} side), belt, headwear/hat, hair accessories, eyewear, watch, and jewelry. Faithfully replicate every fabric texture, color shade, neckline, buttons, stitching, hemline length, and silhouette from Image 2. Completely discard the model's face, body, background, lighting, and any text, price tags, logos, or watermarks from Image 2.`,
      `Identity & room consistency (from Image 1): keep 100% of the ${subject}'s face, original hair color, body proportions, chest-height locked-off tripod framing, camera distance, and minimalist room corner (${settingNote}), styled with a similar hairstyle vibe to Image 2 while strictly keeping ${pronoun} original hair color from Image 1. Relaxed natural lookbook stance (weight gently shifted onto one hip in a soft natural curve, shoulders relaxed, arms loose and effortless at ${pronoun} sides — NOT standing stiffly at attention with arms glued to ${pronoun} thighs, keeping the front of the main garment completely uncovered).`,
      options?.extraNote?.trim() && `Additional adjustment: ${options.extraNote.trim()}.`,
      `Natural draping and realistic shadows where the fabric meets the body. Sharp focus, accurate true-to-life smartphone photo colors, leave empty wall space in the top quarter above ${pronoun} head. No text, no watermark.`,
    ].filter(Boolean).join('\n\n');
  }

  return [
    `Generate a brand-new candid 9:16 full-body lookbook photograph (create a fresh new image; do NOT modify or return Image 1 unchanged). Combine three references cleanly: Image 1 for identity & room, Image 2 for the exact hero garment, and Image 3 for the styling silhouette and accessories.`,
    `Hero garment (from Image 2 — STRICT COLOR LOCK): extract ONLY the hero garment shown in Image 2 (${productDesc}) — faithfully replicate its exact color shade, fabric texture, neckline shape, sleeve length, fit, buttons, stitching, hemline length, and pattern/logo with ZERO color shift and zero redesign. Ignore any other clothing items, shoes, bags, or accessories worn in Image 2.`,
    `Co-ordinated styling & full accessories (from Image 3): completely replace ${pronoun} original base outfit from Image 1 and pair the hero garment from Image 2 with the COMPLETE outfit and ALL accessories worn in Image 3 — copy the exact cut, fabric types, proportions, and styling details of the bottoms/skirt, layering (keeping the front of the Image 2 garment fully visible), shoes, socks, handbag (placed neatly at ${pronoun} side so NO strap or scarf covers the hero garment), belt, headwear/hat, hair accessories, eyewear, watch, jewelry, and hairstyle vibe from Image 3. IMPORTANT COLOR HARMONIZATION: NEVER change the color of the hero garment from Image 2; instead, if the colors of the bottoms, shoes, bag, or accessories in Image 3 clash with the hero garment's color in Image 2, automatically recolor those supporting pieces from Image 3 into a chic, harmonious stylist palette (max 3 cohesive colors, e.g. complementary neutrals like cream, charcoal, chocolate brown, black, or denim, with shoes/bag echoing a unifying tone) while keeping their exact silhouette, fabric texture, and styling details from Image 3. Completely discard the person's face, background, and any text or watermarks from Image 2 and Image 3.`,
    `Identity & room consistency (from Image 1): keep 100% of the ${subject}'s face, original hair color, body proportions, chest-height locked-off tripod framing, camera distance, and minimalist room corner (${settingNote}), with a relaxed natural lookbook stance (weight gently shifted onto one hip, shoulders relaxed, arms loose and effortless at ${pronoun} sides — NOT standing stiffly with arms glued to ${pronoun} thighs).`,
    options?.extraNote?.trim() && `Additional adjustment: ${options.extraNote.trim()}.`,
    `Natural draping and realistic shadows where the fabric meets the body. Sharp focus, accurate true-to-life smartphone photo colors, leave empty wall space in the top quarter above ${pronoun} head. No text, no watermark.`,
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
    `Identity & setting consistency (from Image 1 reference): keep the exact same ${subject}'s face, original hair color, body proportions, chest-height locked-off tripod framing, camera distance, and minimalist room corner (${settingNote}), ${options?.atHome ? 'with a relaxed playful stance (weight gently shifted onto one hip, shoulders relaxed, hands free at her sides — do NOT glue a hand to her glasses)' : `with a relaxed natural lookbook stance (weight gently shifted onto one hip, shoulders relaxed, arms loose and effortless at ${pronoun} sides — NOT standing stiffly at attention with arms glued to ${pronoun} thighs)`}.`,
    `Hero garment accuracy (from Image 2 — extract ONLY the hero item): faithfully replicate every detail of the hero garment (${product.name}${spec}) in Image 2 — exact color shade, fabric weave/texture, neckline shape, sleeve length, fit, buttons, stitching, hemline length, and printed pattern/logo without redesigning or adding extra elements. COMPLETELY IGNORE and DO NOT copy any other clothing items, bottoms/skirts, shoes, bags, accessories, face, hairstyle, or background worn by the model in Image 2.`,
    stylingNote.trim() && (options?.atHome
      ? `At-home hook styling: ${stylingNote.trim()}. Keep the ${subject}'s original hair color from Image 1.`
      : `Complete NEW outfit & accessories for this look (MUST replace any bottoms, shoes, bag, hairstyle, and accessories from BOTH Image 1 and Image 2): ${stylingNote.trim()}. Keep layering neat and natural, keep the ${subject}'s original hair color from Image 1, and place any handbag at the side so NO strap, scarf, or accessory covers the front of the main garment.`),
    `Natural draping and realistic shadows where the fabric meets the body. Sharp focus, accurate true-to-life smartphone photo colors, leave empty wall space in the top quarter above ${pronoun} head.`,
  ].filter(Boolean).join('\n\n');
}

const who = (c: CharacterInfo) => (c.inFlow ? c.name : `${c.name}, ${c.description.trim()}`);
const MASTER_FRAME = (setting?: string) => `Vertical 9:16 photo, phone on a tripod at chest height, locked off, straight on, full body from head to shoes, the person centered, in a ${setting?.trim() || DEFAULT_ROOM_EN}. Leave empty wall space in the top quarter above the head. Candid photorealistic smartphone photo, natural skin texture, accurate true-to-life colors, no text, no watermark.`;

/** Ảnh master tạo MỘT lần trong Flow: nhân vật đứng trong phòng quay với bộ đồ trơn dễ thay, làm Image 1 cho mọi lần ghép đồ. */
export function masterPhotoPrompt(c: CharacterInfo, setting?: string) {
  return `${who(c)}, standing relaxed with arms loosely at her sides, gentle natural smile, wearing a plain fitted white crew-neck t-shirt, light-grey straight trousers and white sneakers (a neutral base outfit that is easy to replace). ${MASTER_FRAME(setting)}`;
}

/** Ảnh "ở nhà" tạo MỘT lần trong Flow: khung đầu cho mọi cảnh hook (không cần ghép đồ nếu nhân vật không cầm sản phẩm). */
export function homePhotoPrompt(c: CharacterInfo, setting?: string) {
  return `${who(c)}, not dressed up yet, wearing ${HOME_OUTFIT_EN}, playful amused expression, one hand adjusting her glasses. ${MASTER_FRAME(setting)}`;
}

const FLOW_LENGTHS = [4, 6, 8];
/** Độ dài clip Flow cho chọn (4/6/8 giây): lấy mức nhỏ nhất đủ dài cho cảnh, tối đa 8. */
export const flowSeconds = (sec: number) => FLOW_LENGTHS.find((s) => s >= sec) ?? 8;

/** Prompt video hoàn chỉnh để dán vào Flow (chế độ Frames to Video): khóa từ ảnh Start Frame + bảo toàn đồ thật. */
export function fullVideoPrompt(scene: Scene, character?: CharacterInfo, products: ProductInfo[] = [], style?: Style) {
  const sec = scene.durationFrames / FPS;
  const fixed = !!style && isFixedTiming(style);
  const isProductShot = scene.purpose === 'product';
  // Kiểu đổi đồ/showcase xoay quanh món chính: khóa theo sản phẩm đầu tiên để tránh trộn chi tiết món khác.
  const activeProducts = fixed && products.length > 0 ? [products[0]] : products;
  const formatProduct = (p: ProductInfo) => (p.visualSpec?.trim() ? `${p.name} (${p.visualSpec.trim()})` : p.name);

  // Cảnh cắt ngắn hơn clip Flow: app tự cắt bỏ ~0,4s khởi động đầu để vào thẳng nhịp mượt mà không mất cử chỉ/biểu cảm chính.
  const flowSec = flowSeconds(sec);
  const lengthLine = fixed && sec < flowSec
    ? `Clip length: ${flowSec} seconds (the edit trims ~0.4s from the start and uses a clean ${sec}-second slice). Keep the gentle rhythmic flow smooth and continuous from frame 0 through the final frame with no sudden jumps or awkward resets.`
    : `Length: ${sec} seconds. All of the action above fits within ${sec} seconds at a natural, unhurried pace.`;

  const HOME_TRIPOD = 'Vertical 9:16 video that looks like real phone footage shot on a tripod at home, not a commercial. Photorealistic, natural skin texture, soft neutral front lighting with accurate true-to-life garment colors (no warm/cinematic color grading, no harsh shadows). Locked-off camera: no pan, no zoom, no cuts.';
  const NO_TEXT = 'Zero morphing or redesign of clothes. No on-screen text, no subtitles, no watermark, no dialogue.';
  const cameraAndStyleLine = isProductShot
    ? 'Vertical 9:16 close-up shot framing the torso, waist, or fabric detail against the exact plain background and neutral front lighting from the starting frame. Photorealistic smartphone texture with crisp weave, stitching, and button details. Zero color shift, no warm filter, no redesign, no morphing. The hand moves gently along the edge of the fabric without covering logos, buttons, or main patterns. No on-screen text, no subtitles, no watermark, no dialogue.'
    : style === 'looks'
    ? `${HOME_TRIPOD} Subtle, effortless TikTok micro-choreography and natural lookbook posing in place, already gently underway on frame 0: small, restrained, graceful movements with relaxed shoulders and a natural facial expression beat. Keep feet lightly planted in place (anchor feet); NO jumping, NO side-to-side step-touch, NO exaggerated hip thrusts, NO wild shoulder shaking, and NO frantic arm waving. Keep arms open and graceful; NEVER cross arms tightly over the chest or block the front of the garment. Stay centered in the frame (no walking off-center, no full 360 turn), whole body stays in frame from head to shoes. ${NO_TEXT}`
    : style === 'showcase'
    ? `${HOME_TRIPOD} Natural, poised lookbook dynamic posing with a very light rhythmic sway in place, already gently underway on frame 0—movements stay slow, clean, and controlled so the garment silhouette, drape, and fit remain crisp and easy to inspect. Keep feet lightly planted in place; NO energetic dancing, NO jumping, NO side-to-side step-touch, NO exaggerated hip pops or shoulder shaking. Keep arms open and graceful; NEVER cross arms or cover the front of the garment. Stay centered in the frame, whole body stays in frame from head to shoes. ${NO_TEXT}`
    : 'Vertical 9:16 video that looks like real phone footage filmed by a friend, not a commercial. Photorealistic, real-looking person with natural skin texture and natural, fluid body movement. The action is already under way on the very first frame: no standing still, no stiff posing. Accurate true-to-life garment colors, no on-screen text, no subtitles, no watermark, no dialogue.';

  return [
    scene.videoPrompt.trim(),
    lengthLine,
    character && !isProductShot && (character.inFlow
      ? `The main person is ${character.name}.`
      : `The main person is ${character.name}: ${character.description.trim()} Keep the same face and hairstyle from the attached starting frame in every frame.`),
    scene.showsProduct && activeProducts.length > 0 &&
      `Outfit lock: ${activeProducts.map(formatProduct).join(', ')}. Preserve every detail from the starting frame and attached product photos with zero morphing, no color shift, and no redesign: exact color shade, fabric weave, neckline shape, sleeve length, fit, button count/placement, stitching, hemline length, and printed pattern/logo. Do not invent logos or text.`,
    // Chỉ giữ khoảng trống trên đầu cho cảnh Hook hoặc cảnh toàn thân của kiểu cố định; KHÔNG áp vào cảnh cận chất vải (product).
    (scene.purpose === 'hook' || (fixed && !isProductShot)) &&
      'Framing: keep the top quarter of the frame empty above the person\'s head (a title is added there later).',
    cameraAndStyleLine,
  ].filter(Boolean).join('\n\n');
}
