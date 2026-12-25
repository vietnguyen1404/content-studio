// Gọi Gemini API bậc miễn phí. Key lấy từ GEMINI_API_KEY trong file .env (chủ dự án chọn, ADR-021),
// hoặc dán ở trang Cài đặt AI (chỉ giữ trong bộ nhớ). Không bao giờ trả key về trình duyệt hay ghi log.
import { UserError } from './media';

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const MODEL = 'gemini-3.8-flash'; // bản ổn định, miễn phí ở bậc free (aistudio.google.com/docs/pricing, 2026-12-11)

const g = globalThis as typeof globalThis & { __geminiKey?: string };
export const hasKey = () => !!(g.__geminiKey || process.env.GEMINI_API_KEY);
/** Key đang dùng đến từ đâu: dán trong app, file .env, hay chưa có. */
export const keySource = (): 'app' | 'env' | null => (g.__geminiKey ? 'app' : process.env.GEMINI_API_KEY ? 'env' : null);
const key = () => g.__geminiKey || process.env.GEMINI_API_KEY || '';

type ApiError = { error?: { code?: number; status?: string; message?: string; details?: { reason?: string }[] } };

function explain(status: number, body: ApiError): string {
  const e = body.error;
  if (e?.details?.some((d) => d.reason === 'API_KEY_INVALID') || status === 401) return 'API key không đúng. Hãy copy lại key trong Google AI Studio.';
  if (status === 403) return 'Key bị chặn hoặc chưa được phép dùng Gemini API. Hãy tạo key mới trong Google AI Studio.';
  if (/credits are depleted/i.test(e?.message ?? '')) return 'Key Gemini đã hết credit. Nạp thêm trong Google AI Studio, hoặc dùng nút Copy lệnh rồi dán câu trả lời vào app.';
  if (status === 429) return 'Đã hết lượt miễn phí trong lúc này. Hãy thử lại sau ít phút, hoặc ngày mai.';
  if (e?.status === 'FAILED_PRECONDITION') return 'Bậc miễn phí của Gemini không dùng được ở khu vực này.';
  if (status >= 500) return 'Máy chủ Gemini đang bận. Hãy thử lại sau ít phút.';
  return `Gemini báo lỗi: ${e?.message?.slice(0, 300) ?? status}`;
}

async function call(path: string, init: RequestInit & { apiKey?: string; timeoutMs?: number } = {}) {
  const { apiKey, timeoutMs = 90_000, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${API}/${path}`, {
      ...rest,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey ?? key(), ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new UserError('Không kết nối được tới Gemini. Hãy kiểm tra mạng rồi thử lại.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new UserError(explain(res.status, body));
  return body;
}

/** Kiểm tra key bằng lệnh liệt kê model rồi giữ trong bộ nhớ. */
export async function setKey(apiKey: string) {
  await call('models?pageSize=1', { apiKey });
  g.__geminiKey = apiKey;
}
export const clearKey = () => { g.__geminiKey = undefined; };

export type InlineImage = { mimeType: string; data: string };

function extractText(body: { promptFeedback?: { blockReason?: string }; candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] }) {
  if (body.promptFeedback?.blockReason) throw new UserError('Gemini từ chối chủ đề này. Hãy diễn đạt chủ đề khác đi.');
  const cand = body.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text) throw new UserError(`Gemini không trả về nội dung (${cand?.finishReason ?? 'không rõ lý do'}). Hãy thử lại.`);
  return text;
}

/** Gửi lệnh (có thể kèm ảnh tham chiếu cho Gemini Vision), trả về văn bản. */
export async function generate(prompt: string, images: InlineImage[] = []): Promise<string> {
  if (!hasKey()) throw new UserError('Chưa kết nối Gemini. Vào "Cài đặt AI" để dán API key.');
  const parts = [
    ...images.map((img) => ({ inline_data: { mime_type: img.mimeType, data: img.data } })),
    { text: prompt },
  ];
  const body = await call(`models/${MODEL}:generateContent`, {
    method: 'POST',
    body: JSON.stringify({ contents: [{ role: 'user', parts }] }),
  });
  return extractText(body);
}
