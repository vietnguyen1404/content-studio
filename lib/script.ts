// Kịch bản do AI viết: lệnh gửi đi, khuôn kết quả, cách đọc kết quả, và ghép prompt video cho Google Flow.
// Dùng chung cho giao diện (copy/dán) và server (gọi Gemini), nên không import module của Node.
import { z } from 'zod';
import { blankScene, type Draft, FPS, PURPOSES, type Scene, type Style } from './draft';

// Mô tả định dạng cho từng kiểu video: AI dựa vào đây để chọn động tác, góc máy, nhịp.
const STYLE_FORMAT: Record<Style, string> = {
  dance: 'Nhân vật nhảy theo kiểu trend TikTok, nhún theo nhịp, xoay người, bước tới camera, vuốt tóc, tạo dáng để khoe trọn bộ đồ. Góc máy: điện thoại đặt cố định, quay chính diện toàn thân. Nhịp nhanh, năng lượng cao.',
  vlog: 'Daily vlog: nhân vật luôn đang làm dở một việc thường ngày (chọn đồ trước gương, cài nút, xắn tay áo, pha cà phê, khoác túi ra cửa), cử động tự nhiên. Góc máy: cầm tay hơi rung nhẹ, góc gương, hoặc góc nghiêng như bạn bè quay giúp. Nhịp gọn, chân thật.',
  walk: 'Dạo phố mặc gì: nhân vật mặc trọn bộ đồ ở bối cảnh đã chọn và luôn đang làm một việc của người đi chơi thật: kéo lại áo khoác, xắn tay áo, đeo kính râm, chỉnh quai túi, giơ điện thoại chụp cảnh, xem lại ảnh vừa chụp, bước qua bậc đá. Ánh nhìn hướng vào việc đang làm hoặc cảnh vật; nhìn vào ống kính nhiều nhất một lần, ngắn, ở cảnh cuối. Góc máy: ngang tầm ngực như bạn đi cùng quay giúp; toàn thân để thấy trọn bộ đồ cạnh màu nền của nơi đó, xen cận tay chạm vải để thấy họa tiết và chất liệu. Nhịp vừa, tự nhiên.',
  looks: 'Một món, nhiều cách phối: nhân vật đứng nguyên một chỗ trước tường trơn, mỗi cảnh mặc một bộ khác nhau quanh cùng MỘT món chính. Góc máy: điện thoại trên chân máy, đứng yên, chính diện, toàn thân từ đầu tới giày, giống hệt nhau ở mọi cảnh để mỗi lần cắt cảnh trông như đổi đồ tức thì. Nhân vật nhún nhảy theo nhạc tại chỗ suốt video: nhún gối theo nhịp, lắc nhẹ vai và hông, tay múa các động tác đơn giản, mắt nhìn ống kính, vui vẻ. Đây là video nhảy đổi đồ, không phải video giới thiệu quần áo: không chỉnh áo, không chỉ vào món đồ, không tạo dáng khoe từng món. Nhịp nhanh và đều.',
};

// Khung câu chuyện cho từng kiểu video: lý do để người xem ở lại tới cảnh cuối.
const STYLE_STORY: Record<Style, string> = {
  dance: 'Bốn nhịp: (1) hook ở cảnh 1; (2) khoe trọn outfit theo nhịp nhảy; (3) cận một hoặc hai chi tiết đáng chú ý; (4) kết bằng công thức phối.',
  vlog: 'Bốn nhịp: (1) vấn đề: câu hỏi hoặc tình huống ở cảnh 1; (2) thử và loại: một hoặc hai phương án bị loại, mỗi phương án kèm một lý do ngắn trên màn hình ("Bộ này: quá lố"); (3) chốt: outfit được chọn, thấy trọn bộ; (4) kết bằng công thức phối.',
  walk: 'Ba nhịp: (1) cảnh 1 cho thấy ngay kết quả: trọn bộ đồ nổi bật trên nền đặc trưng nhất của nơi đó; (2) mỗi cảnh giữa là MỘT mẹo nhìn thấy được trên hình, ví dụ màu đồ nổi trên màu tường, giày đế bằng cho đường đá, lớp khoác mỏng để vào chùa, túi nhỏ đeo chéo khi đi bộ cả ngày; (3) cảnh cuối là công thức phối. Mỗi cảnh một việc và một góc khác của cùng nơi đó, không lặp lại cảnh chỉ đi bộ.',
  looks: 'Hai nhịp: (1) cảnh 1 đặt câu hỏi, nhân vật chưa sửa soạn xong; (2) mỗi cảnh sau là một look hoàn chỉnh trả lời câu hỏi đó: giữ nguyên món chính, đổi cùng lúc quần hoặc váy, giày và phụ kiện. Không có cảnh kết: hết look cuối là hết video, để video tự lặp lại.',
};

// Kiểu dạo phố: video khoe ngoại hình nhân vật kéo người xem nam rồi mất họ sau 3 giây,
// nên mục tiêu là trả lời câu hỏi "đi nơi này mặc gì" của người xem nữ.
const WALK_GOAL = `MỤC TIÊU: người xem chính là phụ nữ 25–34 đang chuẩn bị đi chơi ở nơi đó và tự hỏi nên mặc gì. Họ dừng lại vì video trả lời đúng câu hỏi ấy, và xem tiếp vì mỗi cảnh có thêm một mẹo dùng được. Đây không phải video khoe ngoại hình hay thần thái của nhân vật, cũng không phải quảng cáo sản phẩm.

HOOK (cảnh 1): ngay khung hình đầu đã thấy trọn bộ đồ trên nền đặc trưng nhất của nơi chốn, nhân vật đang làm dở một việc; trong 2 giây đầu phải có một thay đổi nhìn thấy được (vạt áo khoác bay khi được kéo lại, máy lia từ cảnh vật sang trọn bộ đồ). Chữ nói với người đang chuẩn bị đi, gắn nơi chốn với chuyện mặc, không nhắc tên sản phẩm. Chọn MỘT kiểu: lời khuyên ngược ("Đừng mặc đồ tối đi Hội An"), lợi ích cụ thể ("Mặc gì để ảnh Hội An nào cũng đẹp?"), con số về mẹo ("3 mẹo mặc đẹp ở phố cổ"). Không khen ngoại hình nhân vật, không dùng "nàng thơ", "gái xinh", "POV"; không bịa phản ứng của người khác ("ai cũng hỏi link").`;
const WALK_RULES = '9. Riêng kiểu dạo phố: mỗi cảnh giữa có onScreenText là một mẹo tối đa 10 từ, khớp với điều thấy trên hình ("Tường vàng: chọn đồ màu pastel"). Sản phẩm chỉ là thứ nhân vật đang mặc. videoPrompt tả nơi chốn bằng đặc điểm nhìn thấy được (màu tường, mái ngói, đèn lồng, hàng cây, mặt hồ), không có biển hiệu, logo hay chữ; không có người khác ở gần nhân vật; nhân vật luôn đang làm một việc, không đứng tạo dáng, không vuốt tóc hay ưỡn người nhìn máy; máy ngang tầm ngực, không góc thấp, không quay chậm khoe dáng, không cận vào chân hay thân người; ít nhất một cảnh cận tay chạm vải cho thấy rõ họa tiết và chất liệu; cỡ cảnh xen kẽ toàn thân, trung cảnh và cận.';

// Kiểu một món nhiều cách phối (khuôn rút từ một reel phối đồ 13 giây, 1,1 triệu lượt xem, phân tích 2026-12-15):
// câu hỏi được trả lời ngay sau 1,5 giây, rồi cứ 3 giây một look; máy và chỗ đứng không đổi.
// Clip Flow ngắn nhất là 4 giây nên app chỉ lấy phần đầu của mỗi clip.
const LOOKS_HOOK_SEC = 1.5, LOOK_SEC = 3;
const LOOKS_GOAL = `MỤC TIÊU: người đang lướt phải dừng lại ngay giây đầu và xem tới hết. Video trả lời MỘT câu hỏi về chuyện mặc bằng MỘT món chính phối được nhiều kiểu; người xem lưu lại vì thấy mua một món mà mặc được nhiều dịp. Đây không phải quảng cáo. Món chính là sản phẩm đầu tiên trong mục SẢN PHẨM; không có sản phẩm thì bạn tự chọn một món cơ bản hợp chủ đề.

HOOK (cảnh 1): chữ chỉ hiện hơn 1 giây nên phải ngắn và làm người xem thấy ngay đây là chuyện của mình: gắn với MỘT dịp hoặc MỘT tình huống cụ thể (CHỦ ĐỀ có nêu dịp thì dùng đúng dịp đó; không nêu thì tự chọn một dịp người ta hay mặc món này). Chọn MỘT kiểu:
- Tình huống: nói thay điều người xem đang kẹt ("Mùng 1 vẫn chưa biết mặc gì?").
- Lời khuyên ngược: ("Đừng mua thêm đồ đi chơi Tết").
- Con số kèm dịp: ("1 áo, 4 bộ đi chơi Tết").
Cấm câu chỉ hỏi về món đồ mà không có dịp hay tình huống, kiểu "món này mặc được mấy kiểu", "món này phối với gì".
Nhân vật đã mặc món chính nhưng phần còn lại vẫn là đồ ở nhà (quần ngủ, dép lê), và đã nhún nhảy theo nhạc y như các cảnh sau. Lời đáp là look 1, hiện ra ngay ở cảnh 2.`;
const LOOKS_TEXT = 'mỗi look ghi "Look N: " rồi tới các món phối cùng món chính, tối đa 8 từ, không dùng dấu sao (ví dụ "Look 2: chân váy ngắn + giày búp bê"); riêng look 1 nêu cả món chính.';
const LOOKS_VIDEO = 'Mỗi clip được tạo riêng nên Flow không nhớ cảnh trước: mọi videoPrompt phải mở đầu bằng CÙNG một đoạn, giống nhau từng chữ, gồm góc máy ("Phone on a tripod, locked off, straight on at chest height, full body from head to shoes, the woman centered"), bối cảnh (tường, sàn, ánh sáng) và món chính tả bằng đúng một câu (món, màu, chi tiết). Sau đoạn chung mới tả phần riêng của cảnh: các món phối cùng (quần hoặc váy, giày, phụ kiện) và điệu nhún nhảy. Ở mọi cảnh nhân vật đã đang nhún nhảy theo nhạc từ khung hình đầu tiên, tả bằng cùng một câu ("She is already dancing lightly on the spot to an upbeat pop beat: knees bouncing in rhythm, shoulders and hips swaying, smiling at the camera"), rồi thêm MỘT động tác tay khác nhau cho mỗi cảnh (hai tay đưa lên ngang vai rồi hạ theo nhịp, hai nắm tay lắc cạnh má, bắt chéo tay trước ngực rồi mở ra, hai ngón trỏ chỉ sang hai bên theo nhịp). Không tả động tác giới thiệu đồ (chỉnh áo, vuốt ve áo, đút tay túi quần, giơ túi xách). Chân không rời vị trí, không bước đi, không xoay lưng; máy không lia, không zoom.';

export type CharacterInfo = { id: string; name: string; description: string; inFlow?: boolean };
export type ProductInfo = { id: string; name: string; price: string; facts: string; avoid: string };

export const ScriptSchema = z.object({
  title: z.string().min(1).max(100),
  scenes: z.array(z.object({
    purpose: z.enum(PURPOSES).catch('content'), // chỉ là nhãn hiển thị: giá trị lạ không đáng làm hỏng cả kịch bản
    seconds: z.number().min(1.5).max(10),
    onScreenText: z.string().max(150),
    videoPrompt: z.string().min(1).max(2000),
    showsProduct: z.boolean(),
  })).min(2).max(8),
  caption: z.string().max(2200),
  hashtags: z.array(z.string().max(60)).max(15),
});
export type Script = z.infer<typeof ScriptSchema>;

const EXAMPLE: Script = {
  title: 'Tiêu đề ngắn cho video',
  scenes: [{
    purpose: 'hook', seconds: 4, onScreenText: 'Chữ hook, tối đa 7 từ',
    videoPrompt: 'Phone leaning against a mirror, full body, with empty wall in the top quarter of the frame above her head. The woman is already mid-step toward a clothing rack; she lifts two hangers to shoulder height, a sequin dress and a white shirt, and looks from one to the other, undecided. Lived-in bedroom with a clothing rack and a rumpled bed, soft afternoon daylight.',
    showsProduct: false,
  }],
  caption: 'Caption tiếng Việt…', hashtags: ['phoidoi', 'blazer'],
};

/** Lệnh cho AI. `forChat` thêm mẫu JSON để dán vào chatbot (Gemini API đã nhận khuôn qua schema). */
export function buildScriptPrompt(o: {
  topic: string; seconds: number; channel: string; style: Style; setting: string;
  character?: CharacterInfo; products: ProductInfo[]; forChat?: boolean;
}) {
  const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => `  - ${l}`).join('\n') || '  (không có)';
  const product = o.products.map((p) => [
    `• ${p.name}${p.price ? ` — giá: ${p.price}` : ''}`,
    `  Điểm được nói:\n${lines(p.facts)}`,
    `  Không được nói:\n${lines(p.avoid)}`,
  ].join('\n')).join('\n');
  const walk = o.style === 'walk', looks = o.style === 'looks';
  // Số look suy từ độ dài đã chọn (12 giây: 4 look). Quá 6 look cho một món thì lặp và tốn credit Flow.
  const lookCount = Math.min(6, Math.max(3, Math.round((o.seconds - LOOKS_HOOK_SEC) / LOOK_SEC)));
  return `Bạn là biên kịch video ngắn dọc 9:16 cho TikTok và Facebook Reels, viết tiếng Việt tự nhiên, cuốn hút.

KÊNH: ${o.channel}
CHỦ ĐỀ: ${o.topic}
ĐỘ DÀI: khoảng ${looks ? LOOKS_HOOK_SEC + lookCount * LOOK_SEC : o.seconds} giây.
BỐI CẢNH: ${o.setting.trim() || (looks ? 'góc phòng có tường trơn sáng màu và sàn gỗ, ánh sáng đều' : 'bạn tự chọn một bối cảnh hợp với chủ đề và trang phục')}. Giữ cùng một bối cảnh (hoặc các góc của cùng một nơi) qua mọi cảnh để video liền mạch.
NHÂN VẬT: ${o.character ? `${o.character.name} — người mẫu ảo do AI tạo, trông như người thật, xuất hiện trong clip. ${o.character.description}` : 'không có nhân vật; clip chỉ có cảnh vật và sản phẩm.'}
SẢN PHẨM:
${product || '(không có)'}

ĐỊNH DẠNG: mỗi cảnh là MỘT clip video do AI tạo (Google Flow, tối đa 8 giây/clip). ${STYLE_FORMAT[o.style]} Nhạc nền được thêm sau, nên clip không cần lời thoại.

${walk ? WALK_GOAL : looks ? LOOKS_GOAL : `MỤC TIÊU: người đang lướt phải dừng lại ngay giây đầu và xem tới hết. Video trả lời MỘT câu hỏi về chuyện mặc mà người xem đang tự hỏi; đây không phải quảng cáo. Nếu chủ đề chỉ là tên một sản phẩm, hãy tự tìm câu hỏi mà người cần món đó đang tự hỏi rồi xây video quanh câu hỏi ấy.

HOOK (cảnh 1): chọn MỘT kiểu hợp chủ đề nhất.
- Câu hỏi: chữ là đúng câu người xem tự hỏi ("Tất niên công ty mặc gì?"); nhân vật đang phân vân giữa hai món đồ.
- Biến hình: nhân vật chưa sửa soạn bước sát tới che kín ống kính; cảnh 2 bắt đầu từ ống kính bị che rồi nhân vật lùi ra trong outfit hoàn chỉnh.
- Tương phản: hai lựa chọn trái ngược được giơ lên cùng lúc.
- Tình huống: một việc ai cũng gặp đang xảy ra dở ("Đầy tủ. Không có gì mặc.").
- Con số: một con số cụ thể về số món, số cách, số phút ("1 áo sơ mi, 3 cách mặc").
- Kết quả trước: outfit hoàn chỉnh hiện ngay, rồi video quay lại kể từ đầu.`}
Cấm câu chung chung kiểu "Gợi ý outfit cực xinh", "Outfit hôm nay", "Set đồ siêu hot".

CÂU CHUYỆN: ${STYLE_STORY[o.style]} ${walk ? 'Outfit có mặt trọn vẹn ngay từ cảnh 1 và giữ nguyên tới hết.' : looks ? 'Hai look liền nhau phải khác dáng (dài rồi ngắn, rộng rồi ôm) và khác sắc độ (sáng rồi tối) để lướt qua cũng thấy khác; mỗi look hợp với một dịp khác nhau.' : `Mỗi cảnh phải cho người xem thêm MỘT điều mới (một lý do loại, một chi tiết, một cách mặc); bỏ cảnh nào chỉ để tạo dáng. Outfit được chốt phải xuất hiện trước giây ${Math.round(o.seconds * 0.75)}.`}

YÊU CẦU:
1. ${looks ? `Chia đúng ${lookCount + 1} cảnh: cảnh 1 là hook, seconds là ${LOOKS_HOOK_SEC}; sau đó là ${lookCount} look, mỗi look một cảnh, seconds là ${LOOK_SEC} (Flow tạo clip 4 giây, app chỉ lấy phần đầu, nên động tác phải gọn trong số giây đó). purpose là "hook" cho cảnh 1 và "content" cho mọi look; không dùng "product" hay "cta".` : `Chia 3–6 cảnh. seconds của mỗi cảnh CHỈ được là 4, 6 hoặc 8 (đúng các độ dài clip Flow cho chọn); cảnh 1 dài 4 giây, các cảnh sau ưu tiên 4 hoặc 6 để nhịp nhanh. Tổng seconds phải gần ${o.seconds} giây (chênh tối đa 2 giây). purpose chỉ được là một trong 4 giá trị: "hook" (cảnh 1), "content" (diễn biến: thử, loại, chốt), "product" (cận cảnh chi tiết món đồ đang mặc), "cta" (cảnh cuối: công thức phối; không kêu gọi mua, không "xem ngay").`}
2. onScreenText: tiếng Việt, đọc nhanh được, không viết hoa toàn bộ, giọng nói chuyện với bạn, không dùng giọng quảng cáo ("cực xinh", "siêu hot", "xem ngay", "mua ngay"). Cảnh 1 tối đa 7 từ, đặt 1 hoặc 2 từ khóa đắt nhất trong dấu sao để app tô vàng (ví dụ "3 góc *sống ảo* ở Hội An"); ${looks ? LOOKS_TEXT : 'các cảnh khác tối đa 10 từ, không dùng dấu sao. Cảnh cuối là công thức phối viết dạng "món A + món B + món C". Có thể để trống ở cảnh nhảy.'}
3. Chỉ nói về sản phẩm bằng "Điểm được nói". Tuyệt đối không nêu điều trong "Không được nói". Không bịa giá, khuyến mãi, chất liệu, số liệu hay đánh giá, kể cả tính từ về cảm giác khi mặc ("mát", "mềm", "tôn dáng") nếu "Điểm được nói" không ghi. Có sản phẩm thì sản phẩm là lời giải cho câu hỏi; chữ trên màn hình không mở đầu bằng tên hay giá sản phẩm.
4. Không viết rằng nhân vật đã mua, đã mặc thử hay đã dùng sản phẩm thật. Nhân vật chỉ gợi ý, minh họa cách phối.
5. videoPrompt: tiếng Anh, mô tả MỘT clip theo đúng số giây của cảnh: góc máy theo định dạng trên, động tác cụ thể theo thứ tự, trang phục (mô tả đúng sản phẩm theo "Điểm được nói"), bối cảnh, ánh sáng. ${looks ? LOOKS_VIDEO : 'Hành động đã diễn ra ngay từ khung hình đầu tiên (đang bước, đang cầm, đang cài nút); không mở bằng tư thế đứng yên, không tạo dáng nhìn máy. Mỗi clip được tạo riêng nên Flow không nhớ cảnh trước: các cảnh cùng một bộ đồ phải tả trang phục bằng đúng một câu giống hệt nhau (cùng món, cùng màu); khi sửa một bộ đồ thì vẫn là món cũ, chỉ đổi cách mặc. Hai cảnh liền nhau phải khác cỡ cảnh (toàn thân, trung cảnh, cận tay và vải). Bối cảnh có đồ đạc đời thường, không phải phòng trống như studio. Cảnh 1: toàn thân hoặc trung cảnh, chừa trống phần tư phía trên khung hình, trên đầu nhân vật, để đặt chữ.'} Gọi nhân vật là "the woman"/"the man", KHÔNG mô tả khuôn mặt, tóc, vóc dáng (app tự thêm). Không có chữ trên hình, không lời thoại.
6. showsProduct: true nếu nhân vật mặc hoặc cầm sản phẩm trong cảnh.
7. caption: tiếng Việt, tối đa 300 ký tự, viết thành các dòng ngắn (xuống dòng bằng \\n). Dòng đầu là câu giật tít tối đa 12 từ, vì người xem chỉ thấy dòng này trước chữ "xem thêm": dùng một quan điểm rõ, một sự thật bất ngờ hoặc nói trúng nỗi lo của người xem, có sẵn từ khóa người ta hay gõ khi tìm kiếm (ví dụ "Đi Hội An mà mặc đồ tối là phí cả phố vàng"). Không mở bằng câu tả lại video ("Cùng Mia dạo…", "Outfit hôm nay…", "X mặc gì?"). Dòng hai thêm một mẹo cụ thể người xem chưa thấy trong video. Dòng ba là một câu hỏi dễ trả lời để người xem bình luận, ví dụ bắt chọn một trong hai (không xin thả tim, không hối mua). hashtags: 3–8 từ khóa, không dấu, không có ký tự #.
8. title: tên ngắn cho video.
${walk ? `${WALK_RULES}\n` : ''}${o.forChat ? `\nCHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:\n${JSON.stringify(EXAMPLE, null, 2)}` : ''}`;
}

/** Đọc kết quả dán từ chatbot: chịu được rào ```json, chữ thừa trước/sau, dấu phẩy thừa cuối mảng/object. */
export function parseScript(text: string): { script: Script } | { error: string } {
  const r = parseAiJson(text, ScriptSchema);
  return 'data' in r ? { script: r.data } : r;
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

/** Áp kịch bản vào bản nháp: thay toàn bộ cảnh bằng cảnh chưa có clip, giữ nhạc và lựa chọn nhân vật/sản phẩm. */
export function applyScript(d: Draft, s: Script): Draft {
  const scenes: Scene[] = s.scenes.map((x) => ({
    ...blankScene(),
    durationFrames: Math.round(Math.min(10, Math.max(1.5, x.seconds)) * 2) / 2 * FPS,
    text: x.onScreenText,
    purpose: x.purpose,
    videoPrompt: x.videoPrompt,
    showsProduct: x.showsProduct,
  }));
  return { ...d, scenes, caption: s.caption, hashtags: s.hashtags.map((h) => h.replace(/^#+/, '').trim()).filter(Boolean) };
}

/** Prompt video hoàn chỉnh để dán vào Flow: cảnh + nhân vật + yêu cầu mặc đúng sản phẩm thật + chuẩn video dọc. */
export function fullVideoPrompt(scene: Scene, character?: CharacterInfo, products: ProductInfo[] = [], style?: Style) {
  const sec = scene.durationFrames / FPS, looks = style === 'looks';
  return [
    scene.videoPrompt.trim(),
    // Độ dài clip chọn ở ô thời lượng của Flow; câu này để model dàn động tác vừa đúng số giây đó.
    `Length: ${sec} seconds. All of the action above fits within ${sec} seconds at a natural pace.`,
    character && (character.inFlow
      ? `The main person is ${character.name}.` // đã cài trong Flow: Flow tự giữ khuôn mặt
      : `The main person is ${character.name}: ${character.description.trim()} Keep the same face and hair in every frame, as in the attached reference photos.`),
    scene.showsProduct && products.length > 0 &&
      `Outfit: ${products.map((p) => p.name).join(', ')}. Match the attached product photos exactly: same color, pattern, fabric, cut, length and details, consistent in every frame. Do not invent logos or text.`,
    // Chữ hook được app đặt ở phía trên khung hình của cảnh mở đầu: cần khoảng trống trên đầu nhân vật.
    // Kiểu "looks": mọi cảnh phải cùng khung hình, nếu không người sẽ nhảy vị trí mỗi lần cắt cảnh.
    (scene.purpose === 'hook' || looks) && 'Framing: keep the top quarter of the frame empty above the person\'s head (a title is added there later).',
    looks ? 'Vertical 9:16 video that looks like real phone footage shot on a tripod at home, not a commercial. Photorealistic, real-looking person with natural skin texture and natural, fluid movement. Locked-off camera: no pan, no zoom, no cuts. The person dances lightly on the spot to an upbeat pop beat for the whole clip, already dancing on the very first frame: knees bouncing in rhythm, shoulders and hips swaying, playful hand moves, smiling at the camera. The feet stay on the same spot (no walking, no turning around) and the whole body stays in frame from head to shoes. No on-screen text, no subtitles, no watermark, no dialogue.' :
    'Vertical 9:16 video that looks like real phone footage filmed by a friend, not a commercial. Photorealistic, real-looking person with natural skin texture and natural, fluid body movement. The action is already under way on the very first frame: no standing still, no stiff posing. No on-screen text, no subtitles, no watermark, no dialogue.',
  ].filter(Boolean).join('\n\n');
}
