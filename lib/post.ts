// Bài đăng Facebook mỗi ngày: chủ đề từ Google Trends + ngày tháng, caption, hashtag và prompt ảnh để tạo tay trong Google Flow.
// Mọi thứ ở đây miễn phí: RSS Google Trends không cần key, Gemini bậc free chỉ viết chữ (không tạo ảnh, không tìm Google).
import { z } from 'zod';
import { type CharacterInfo, parseAiJson } from './script';

export const PostSchema = z.object({
  topic: z.string().min(1).max(200),
  caption: z.string().min(1).max(400),
  hashtags: z.array(z.string().max(60)).min(1).max(8),
  imagePrompt: z.string().min(1).max(2000),
});
export type PostDraft = z.infer<typeof PostSchema>;

export const AI_NOTE = 'Ảnh do AI tạo.';
const TRENDS_RSS = 'https://trends.google.com/trending/rss?geo=VN';

/** Tên các từ khóa trong RSS Google Trends. */
export function parseTrends(xml: string): string[] {
  const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return [...xml.matchAll(/<item>\s*<title>([^<]+)<\/title>/g)].map((m) => unescape(m[1].trim()));
}

/** Từ khóa đang được tìm nhiều ở Việt Nam. Lỗi mạng thì trả mảng rỗng: bài vẫn viết được theo ngày tháng. */
export async function hotSearches(): Promise<string[]> {
  try {
    const res = await fetch(TRENDS_RSS, { signal: AbortSignal.timeout(10_000) });
    return res.ok ? parseTrends(await res.text()).slice(0, 20) : [];
  } catch {
    return [];
  }
}

const EXAMPLE: PostDraft = {
  topic: 'Cà phê sáng Chủ Nhật trời se lạnh',
  caption: 'Sáng nay trời se se nên mình lôi chiếc cardigan kem ra mặc với jean ống rộng, đi bộ ra quán quen ☕ Cuối tuần chậm thế này là đủ vui rồi.',
  hashtags: ['ootd', 'dailyvlog', 'phoido'],
  imagePrompt: 'Full-body candid photo of the woman stepping out of a small café onto a tree-lined Hanoi sidewalk, wearing a cream knit cardigan over a white tee, light-wash wide-leg jeans, white sneakers and a small olive shoulder bag, holding an iced coffee and glancing down with a soft smile. Shot by a friend from a few steps away, morning sun through the leaves.',
};

/** Lệnh cho Gemini: chọn một khoảnh khắc daily vlog, viết caption kiểu nhật ký và prompt ảnh tiếng Anh. */
export function buildPostPrompt(o: { channel: string; date: string; trends: string[]; recentTopics: string[]; character?: CharacterInfo }) {
  return `Bạn phụ trách fanpage Facebook về chuyện mặc, viết tiếng Việt tự nhiên như người thật.

KÊNH: ${o.channel}
HÔM NAY: ${o.date}
NHÂN VẬT: ${o.character ? `${o.character.name}, nhân vật ảo do AI tạo. ${o.character.description}` : 'không có nhân vật; ảnh là bộ outfit trải phẳng hoặc treo trên mắc trong bối cảnh, bỏ qua các yêu cầu về người mặc.'}
TỪ KHÓA ĐANG ĐƯỢC TÌM NHIỀU Ở VIỆT NAM HÔM NAY: ${o.trends.join('; ') || '(không lấy được)'}
CHỦ ĐỀ ĐÃ ĐĂNG GẦN ĐÂY, KHÔNG LẶP LẠI: ${o.recentTopics.join('; ') || '(chưa có)'}

VIỆC CẦN LÀM: viết MỘT bài ảnh daily vlog cho hôm nay: một khoảnh khắc trong ngày của nhân vật, mặc trên người một bộ outfit đẹp.

CHỦ ĐỀ: nhân vật đang ở đâu, làm gì, mặc gì. Ví dụ: đi làm sáng thứ Hai, cà phê cuối tuần, dạo phố, hẹn bạn, đi chợ hoa, tiệc tất niên, đám cưới bạn thân. Ưu tiên theo thứ tự: dịp sắp tới trong 2 tuần (lễ, tết, tất niên, đám cưới, mùa thi), thời tiết đang đổi, nhịp sống thường ngày theo thứ trong tuần. Chỉ dùng từ khóa đang hot khi nó liên quan tự nhiên tới chuyện mặc hoặc đời sống; bỏ qua tin buồn, tai nạn, chính trị, thể thao, scandal và tên người thật.

CAPTION: 1–2 câu, dưới 200 ký tự, như nhật ký vlog: nhân vật kể đang ở đâu, hôm nay mặc gì (nêu 1–2 món chính), cảm giác lúc đó. Xưng "mình". KHÔNG đặt câu hỏi, không có dấu "?". Tối đa 1 emoji. Không link, không xin thả tim, share hay comment. Không dùng: "must-have", "hack dáng", "sang chảnh", "siêu phẩm", "đỉnh của chóp", "cực xinh". Không ghi câu công khai AI (app tự thêm).

HASHTAGS: 3–5 từ khóa, không dấu, không có ký tự #.

IMAGE PROMPT: tiếng Anh, cho Google Flow. Một ảnh dọc 4:5 kiểu daily vlog/OOTD trông như ảnh điện thoại chụp thật, không như quảng cáo.
- Nhân vật ĐANG MẶC bộ outfit trên người, thấy trọn bộ (toàn thân, hoặc từ đầu gối trở lên). KHÔNG cầm hay giơ quần áo, không ướm thử, không cảnh quần áo bày trên giường hay giá treo.
- Tả outfit cụ thể từng món: loại, màu, chất liệu, dáng; kèm giày, túi, phụ kiện.
- Một khoảnh khắc đang diễn ra, như bạn bè chụp lén hoặc chụp qua gương: đang bước đi, cầm ly cà phê, ngồi bậc thềm, chỉnh túi. Biểu cảm tự nhiên, dễ thương, không phóng đại.
- Outfit đẹp, hợp xu hướng, trẻ trung, hợp người 20–34 tuổi; bảng màu trung tính (trắng, kem, be, xám, denim) với đúng MỘT màu nhấn. Trang phục kín đáo, không gợi cảm.
- Bối cảnh đời thường ở Việt Nam hợp với chủ đề: phố có hàng cây, quán cà phê, sảnh chung cư, văn phòng, chợ hoa, bờ hồ. Ánh sáng ngày tự nhiên, hơi ấm.
- Gọi nhân vật là "the woman", KHÔNG tả khuôn mặt, tóc, vóc dáng (app tự thêm). Không có chữ trong ảnh.

CHỈ trả về một khối JSON đúng khuôn sau, không giải thích thêm:
${JSON.stringify(EXAMPLE, null, 2)}`;
}

/** Đọc kết quả của Gemini. */
export const parsePost = (text: string) => parseAiJson(text, PostSchema);

/** Caption để dán lên Facebook: caption, câu công khai AI, hashtag. */
export function postText(caption: string, hashtags: string[]) {
  const tags = hashtags.map((h) => `#${h.replace(/^#+/, '').trim()}`).filter((h) => h.length > 1).join(' ');
  return [caption.trim(), AI_NOTE, tags].filter(Boolean).join('\n\n');
}

/** Prompt ảnh hoàn chỉnh để dán vào Flow: cảnh + nhân vật + chuẩn ảnh điện thoại. */
export function fullImagePrompt(imagePrompt: string, character?: CharacterInfo) {
  return [
    imagePrompt.trim(),
    character && (character.inFlow
      ? `The main person is ${character.name}.`
      : `The main person is ${character.name}: ${character.description.trim()} Keep the same face and hair as in the attached reference photos.`),
    character && 'She is wearing the outfit on her body, not holding up or trying on clothes.',
    'Vertical 4:5 photo that looks like a real smartphone photo, not an advertisement. Photorealistic, natural skin texture, natural daylight. No text, no logos, no watermark.',
  ].filter(Boolean).join('\n\n');
}
