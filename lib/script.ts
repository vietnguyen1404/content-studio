// Kịch bản do AI viết: lệnh gửi đi, khuôn kết quả, cách đọc kết quả, và ghép prompt video cho Google Flow.
// Dùng chung cho giao diện (copy/dán) và server (gọi Gemini), nên không import module của Node.
import { z } from 'zod';
import { blankScene, type Draft, FPS, PURPOSES, type Scene, type Style } from './draft';

// Mô tả định dạng cho từng kiểu video: AI dựa vào đây để chọn động tác, góc máy, nhịp.
const STYLE_FORMAT: Record<Style, string> = {
  dance: 'Nhân vật nhảy theo kiểu trend TikTok, nhún theo nhịp, xoay người, bước tới camera, vuốt tóc, tạo dáng để khoe trọn bộ đồ. Góc máy: điện thoại đặt cố định, quay chính diện toàn thân. Nhịp nhanh, năng lượng cao.',
  vlog: 'Daily vlog: nhân vật luôn đang làm dở một việc thường ngày (chọn đồ trước gương, cài nút, xắn tay áo, pha cà phê, khoác túi ra cửa), cử động tự nhiên. Góc máy: cầm tay hơi rung nhẹ, góc gương, hoặc góc nghiêng như bạn bè quay giúp. Nhịp gọn, chân thật.',
};

// Khung câu chuyện cho từng kiểu video: lý do để người xem ở lại tới cảnh cuối.
const STYLE_STORY: Record<Style, string> = {
  dance: 'Bốn nhịp: (1) hook ở cảnh 1; (2) khoe trọn outfit theo nhịp nhảy; (3) cận một hoặc hai chi tiết đáng chú ý; (4) kết bằng công thức phối.',
  vlog: 'Bốn nhịp: (1) vấn đề: câu hỏi hoặc tình huống ở cảnh 1; (2) thử và loại: một hoặc hai phương án bị loại, mỗi phương án kèm một lý do ngắn trên màn hình ("Bộ này: quá lố"); (3) chốt: outfit được chọn, thấy trọn bộ; (4) kết bằng công thức phối.',
};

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
  return `Bạn là biên kịch video ngắn dọc 9:16 cho TikTok và Facebook Reels, viết tiếng Việt tự nhiên, cuốn hút.

KÊNH: ${o.channel}
CHỦ ĐỀ: ${o.topic}
ĐỘ DÀI: khoảng ${o.seconds} giây.
BỐI CẢNH: ${o.setting.trim() || 'bạn tự chọn một bối cảnh hợp với chủ đề và trang phục'}. Giữ cùng một bối cảnh (hoặc các góc của cùng một nơi) qua mọi cảnh để video liền mạch.
NHÂN VẬT: ${o.character ? `${o.character.name} — người mẫu ảo do AI tạo, trông như người thật, xuất hiện trong clip. ${o.character.description}` : 'không có nhân vật; clip chỉ có cảnh vật và sản phẩm.'}
SẢN PHẨM:
${product || '(không có)'}

ĐỊNH DẠNG: mỗi cảnh là MỘT clip video do AI tạo (Google Flow, tối đa 8 giây/clip). ${STYLE_FORMAT[o.style]} Nhạc nền được thêm sau, nên clip không cần lời thoại.

MỤC TIÊU: người đang lướt phải dừng lại ngay giây đầu và xem tới hết. Video trả lời MỘT câu hỏi về chuyện mặc mà người xem đang tự hỏi; đây không phải quảng cáo. Nếu chủ đề chỉ là tên một sản phẩm, hãy tự tìm câu hỏi mà người cần món đó đang tự hỏi rồi xây video quanh câu hỏi ấy.

HOOK (cảnh 1): chọn MỘT kiểu hợp chủ đề nhất.
- Câu hỏi: chữ là đúng câu người xem tự hỏi ("Tất niên công ty mặc gì?"); nhân vật đang phân vân giữa hai món đồ.
- Biến hình: nhân vật chưa sửa soạn bước sát tới che kín ống kính; cảnh 2 bắt đầu từ ống kính bị che rồi nhân vật lùi ra trong outfit hoàn chỉnh.
- Tương phản: hai lựa chọn trái ngược được giơ lên cùng lúc.
- Tình huống: một việc ai cũng gặp đang xảy ra dở ("Đầy tủ. Không có gì mặc.").
- Con số: một con số cụ thể về số món, số cách, số phút ("1 áo sơ mi, 3 cách mặc").
- Kết quả trước: outfit hoàn chỉnh hiện ngay, rồi video quay lại kể từ đầu.
Cấm câu chung chung kiểu "Gợi ý outfit cực xinh", "Outfit hôm nay", "Set đồ siêu hot".

CÂU CHUYỆN: ${STYLE_STORY[o.style]} Mỗi cảnh phải cho người xem thêm MỘT điều mới (một lý do loại, một chi tiết, một cách mặc); bỏ cảnh nào chỉ để tạo dáng. Outfit được chốt phải xuất hiện trước giây ${Math.round(o.seconds * 0.75)}.

YÊU CẦU:
1. Chia 3–6 cảnh. seconds của mỗi cảnh CHỈ được là 4, 6 hoặc 8 (đúng các độ dài clip Flow cho chọn); cảnh 1 dài 4 giây, các cảnh sau ưu tiên 4 hoặc 6 để nhịp nhanh. Tổng seconds phải gần ${o.seconds} giây (chênh tối đa 2 giây). purpose chỉ được là một trong 4 giá trị: "hook" (cảnh 1), "content" (diễn biến: thử, loại, chốt), "product" (cận cảnh chi tiết món đồ đang mặc), "cta" (cảnh cuối: công thức phối; không kêu gọi mua, không "xem ngay").
2. onScreenText: tiếng Việt, đọc nhanh được, không viết hoa toàn bộ, giọng nói chuyện với bạn, không dùng giọng quảng cáo ("cực xinh", "siêu hot", "xem ngay", "mua ngay"). Cảnh 1 tối đa 7 từ, các cảnh khác tối đa 10 từ. Cảnh cuối là công thức phối viết dạng "món A + món B + món C". Có thể để trống ở cảnh nhảy.
3. Chỉ nói về sản phẩm bằng "Điểm được nói". Tuyệt đối không nêu điều trong "Không được nói". Không bịa giá, khuyến mãi, chất liệu, số liệu hay đánh giá, kể cả tính từ về cảm giác khi mặc ("mát", "mềm", "tôn dáng") nếu "Điểm được nói" không ghi. Có sản phẩm thì sản phẩm là lời giải cho câu hỏi; chữ trên màn hình không mở đầu bằng tên hay giá sản phẩm.
4. Không viết rằng nhân vật đã mua, đã mặc thử hay đã dùng sản phẩm thật. Nhân vật chỉ gợi ý, minh họa cách phối.
5. videoPrompt: tiếng Anh, mô tả MỘT clip theo đúng số giây của cảnh: góc máy theo định dạng trên, động tác cụ thể theo thứ tự, trang phục (mô tả đúng sản phẩm theo "Điểm được nói"), bối cảnh, ánh sáng. Hành động đã diễn ra ngay từ khung hình đầu tiên (đang bước, đang cầm, đang cài nút); không mở bằng tư thế đứng yên, không tạo dáng nhìn máy. Mỗi clip được tạo riêng nên Flow không nhớ cảnh trước: các cảnh cùng một bộ đồ phải tả trang phục bằng đúng một câu giống hệt nhau (cùng món, cùng màu); khi sửa một bộ đồ thì vẫn là món cũ, chỉ đổi cách mặc. Hai cảnh liền nhau phải khác cỡ cảnh (toàn thân, trung cảnh, cận tay và vải). Bối cảnh có đồ đạc đời thường, không phải phòng trống như studio. Cảnh 1: toàn thân hoặc trung cảnh, chừa trống phần tư phía trên khung hình, trên đầu nhân vật, để đặt chữ. Gọi nhân vật là "the woman"/"the man", KHÔNG mô tả khuôn mặt, tóc, vóc dáng (app tự thêm). Không có chữ trên hình, không lời thoại.
6. showsProduct: true nếu nhân vật mặc hoặc cầm sản phẩm trong cảnh.
7. caption: tiếng Việt, tối đa 300 ký tự. Câu đầu nhắc lại câu hỏi của video bằng đúng từ người xem hay gõ khi tìm kiếm. Sau đó là một câu hỏi thật về hoàn cảnh của người xem (không xin thả tim, không hối mua). Câu cuối ghi "Video có sử dụng hình ảnh AI." hashtags: 3–8 từ khóa, không dấu, không có ký tự #.
8. title: tên ngắn cho video.
${o.forChat ? `\nCHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:\n${JSON.stringify(EXAMPLE, null, 2)}` : ''}`;
}

/** Đọc kết quả dán từ chatbot: chịu được rào ```json, chữ thừa trước/sau, dấu phẩy thừa cuối mảng/object. */
export function parseScript(text: string): { script: Script } | { error: string } {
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
  const r = ScriptSchema.safeParse(data);
  if (!r.success) {
    const where = r.error.issues[0]?.path.join(' → ') || 'kết quả';
    return { error: `Kết quả thiếu hoặc sai ở: ${where}. Hãy bảo AI viết lại đúng khuôn JSON rồi dán lại.` };
  }
  return { script: r.data };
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
export function fullVideoPrompt(scene: Scene, character?: CharacterInfo, products: ProductInfo[] = []) {
  return [
    scene.videoPrompt.trim(),
    character && (character.inFlow
      ? `The main person is ${character.name}.` // đã cài trong Flow: Flow tự giữ khuôn mặt
      : `The main person is ${character.name}: ${character.description.trim()} Keep the same face and hair in every frame, as in the attached reference photos.`),
    scene.showsProduct && products.length > 0 &&
      `Outfit: ${products.map((p) => p.name).join(', ')}. Match the attached product photos exactly: same color, pattern, fabric, cut, length and details, consistent in every frame. Do not invent logos or text.`,
    // Chữ hook được app đặt ở phía trên khung hình của cảnh mở đầu: cần khoảng trống trên đầu nhân vật.
    scene.purpose === 'hook' && 'Framing: keep the top quarter of the frame empty above the person\'s head (a title is added there later).',
    'Vertical 9:16 video that looks like real phone footage filmed by a friend, not a commercial. Photorealistic, real-looking person with natural skin texture and natural, fluid body movement. The action is already under way on the very first frame: no standing still, no posing for the camera. No on-screen text, no subtitles, no watermark, no dialogue.',
  ].filter(Boolean).join('\n\n');
}
