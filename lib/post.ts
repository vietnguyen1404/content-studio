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
  topic: 'Đầy tủ mà không có gì mặc',
  caption: 'Tủ chật cứng mà sáng nào cũng "không có gì mặc" 🙃 Thú thật đi, tủ bạn có mấy món mua về chưa mặc lần nào?',
  hashtags: ['phoido', 'outfitcongso'],
  imagePrompt: 'Overhead top-down smartphone photo of the woman lying on a white bed surrounded by a loose circle of clothes…',
};

/** Lệnh cho Gemini: chọn một chủ đề, viết caption ngắn kéo comment và prompt ảnh tiếng Anh. */
export function buildPostPrompt(o: { channel: string; date: string; trends: string[]; recentTopics: string[]; character?: CharacterInfo }) {
  return `Bạn phụ trách fanpage Facebook về chuyện mặc, viết tiếng Việt tự nhiên như người thật.

KÊNH: ${o.channel}
HÔM NAY: ${o.date}
NHÂN VẬT: ${o.character ? `${o.character.name}, nhân vật ảo do AI tạo. ${o.character.description}` : 'không có nhân vật; ảnh chỉ có quần áo và bối cảnh.'}
TỪ KHÓA ĐANG ĐƯỢC TÌM NHIỀU Ở VIỆT NAM HÔM NAY: ${o.trends.join('; ') || '(không lấy được)'}
CHỦ ĐỀ ĐÃ ĐĂNG GẦN ĐÂY, KHÔNG LẶP LẠI: ${o.recentTopics.join('; ') || '(chưa có)'}

VIỆC CẦN LÀM: viết MỘT bài ảnh cho hôm nay.

CHỦ ĐỀ: một câu hỏi hoặc tình huống về chuyện mặc mà phụ nữ 20–34 tuổi đi học, đi làm ở Việt Nam đang gặp trong tuần này. Ưu tiên theo thứ tự: dịp sắp tới trong 2 tuần (lễ, tết, tất niên, đám cưới, mùa thi), thời tiết đang đổi, tình huống ai cũng gặp ("đầy tủ mà không có gì mặc", "sáng thứ Hai đổi đồ 3 lần"). Chỉ dùng từ khóa đang hot khi nó liên quan tự nhiên tới chuyện mặc hoặc đời sống; bỏ qua tin buồn, tai nạn, chính trị, thể thao, scandal và tên người thật.

DẠNG BÀI: chọn một dạng hợp chủ đề nhất.
- Hỏi mở: một tình huống đồng cảm và một câu hỏi về chính người xem.
- Chọn giúp: hai bộ đồ trong cùng một ảnh, người xem comment A hoặc B.
- Khoảnh khắc: một cảnh đời thường của nhân vật, kèm một câu có cá tính.

CAPTION: tối đa 2 câu, dưới 160 ký tự. Câu đầu nói đúng tình huống bằng từ người ta hay dùng. Câu cuối là câu hỏi trả lời được bằng vài chữ, một con số hoặc A/B, để người xem muốn comment ngay. Nhân vật xưng tên mình, gọi người xem là "bạn". Tối đa 1 emoji. Không link, không xin thả tim, share hay comment. Không dùng: "must-have", "hack dáng", "sang chảnh", "siêu phẩm", "đỉnh của chóp", "cực xinh". Không ghi câu công khai AI (app tự thêm).

HASHTAGS: 3–5 từ khóa, không dấu, không có ký tự #.

IMAGE PROMPT: tiếng Anh, cho Google Flow. Một ảnh dọc 4:5 trông như ảnh điện thoại chụp thật, không như quảng cáo.
- Một khoảnh khắc đang diễn ra, không tạo dáng. Bố cục khiến người lướt phải dừng lại: chụp từ trên xuống, qua gương, hoặc cận một chi tiết.
- Biểu cảm tự nhiên, dễ thương, không phóng đại.
- Quần áo trẻ trung, tối giản, hợp người 20–34 tuổi; bảng màu trung tính (trắng, kem, be, xám, denim) với đúng MỘT màu nhấn. Trang phục kín đáo, không gợi cảm.
- Bối cảnh đời thường ở Việt Nam: phòng ngủ có gương đứng và giá treo đồ, ban công chung cư có cây, hoặc quán cà phê bàn gỗ cạnh cửa sổ. Ánh sáng ngày tự nhiên, hơi ấm.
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
    'Vertical 4:5 photo that looks like a real smartphone photo, not an advertisement. Photorealistic, natural skin texture, natural daylight. No text, no logos, no watermark.',
  ].filter(Boolean).join('\n\n');
}
