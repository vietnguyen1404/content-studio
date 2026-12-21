// Tự sinh lớp chữ (textClips) từ kịch bản theo bố cục cố định của từng kiểu video, để xuất video không phải gõ lại chữ.
// Bố cục kiểu đổi đồ/showcase rút từ các kênh viral cùng format: hook trên đầu, OOTD + LOOK N/brand ở cạnh trái,
// nhãn chủ đề dưới nhãn look, câu mời bình luận ở 1,5 giây cuối. Dùng chung cho giao diện và server.
import { type Draft, defaultTextStyle, FPS, isFixedTiming, type TextClip, type TextStyle } from './draft';

const CTA_FRAMES = Math.round(1.5 * FPS);
const MIN_HOOK_FRAMES = Math.round(3.5 * FPS);

// Chữ hook & nội dung đặt phía trên đầu nhân vật, không nền hộp để khung hình sạch và không che trang phục.
const HOOK: TextStyle = { x: 0.5, y: 0.13, size: 76, maxWidth: 0.9, align: 'center', rotate: 0, color: '#111111', preset: 'none', bold: true };
// Chữ bồi tùy chọn bật ra ở nửa sau cảnh Hook (chỉ xuất hiện khi có subText).
const HOOK_SUB: TextStyle = { x: 0.5, y: 0.215, size: 52, maxWidth: 0.86, align: 'center', rotate: 0, color: '#E11D48', preset: 'none', bold: true };
// Nhãn cạnh trái, cạnh gương: không đè lên thân người đứng giữa khung.
const SIDE_BIG: TextStyle = { x: 0.2, y: 0.4, size: 76, maxWidth: 0.3, align: 'left', rotate: 0, color: '#FFFFFF', preset: 'outline', bold: true };
const SIDE_SMALL: TextStyle = { ...SIDE_BIG, y: 0.445, size: 46, bold: false };
const SIDE_TAG: TextStyle = { ...SIDE_BIG, y: 0.49, size: 46, color: '#FFE500' };
// Chữ nội dung từng cảnh & CTA cũng đặt cố định phía trên đầu như hook: mắt người xem đọc 1 chỗ, không che nhân vật.
const TOP_TEXT: TextStyle = { x: 0.5, y: 0.13, size: 62, maxWidth: 0.88, align: 'center', rotate: 0, color: '#111111', preset: 'none', bold: true };
const CTA: TextStyle = { ...TOP_TEXT, size: 64, color: '#E11D48' };

/** Tiện ích lọc emoji khi cần chữ thuần (lớp chữ xuất video đã hỗ trợ emoji màu qua PNG overlay trên macOS). */
export const stripEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu, '').replace(/\s{2,}/g, ' ').trim();
const LOOK_PREFIX = /^\s*look\s*\d+\s*[:.\-–]\s*/i;

/** Lớp chữ cho cả video, tính theo thời lượng hiện tại của các cảnh. `brand`: nhãn cạnh hông của kiểu showcase. */
export function buildTextClips(d: Pick<Draft, 'scenes' | 'style' | 'ctaText'>, brand?: string): TextClip[] {
  const starts: number[] = [];
  let total = 0;
  for (const s of d.scenes) { starts.push(total); total += s.durationFrames; }
  if (!total) return [];
  const end = (i: number) => starts[i] + d.scenes[i].durationFrames;
  const out: TextClip[] = [];
  const add = (key: string, text: string, startFrame: number, endFrame: number, style: TextStyle) => {
    const t = text.trim();
    const e = Math.min(total, endFrame);
    if (t && e > startFrame) out.push({ id: `auto-${key}`, text: t, startFrame, endFrame: e, style });
  };

  if (!isFixedTiming(d.style)) {
    // Các kiểu khác: mỗi cảnh một dòng chữ, cảnh đầu to phía trên, các cảnh sau ở vùng an toàn phía dưới.
    d.scenes.forEach((s, i) => add(`s${i}`, s.text, starts[i], end(i), defaultTextStyle(i)));
    return out;
  }

  const cta = (d.ctaText ?? '').trim();
  const ctaStart = cta ? Math.max(0, total - CTA_FRAMES) : total;
  const hookIdx = d.scenes.findIndex((s) => s.purpose === 'hook');
  const content = d.scenes.map((s, i) => ({ s, i })).filter(({ s }) => s.purpose === 'content');

  // Cảnh hook đã đủ dài (>= 3,5s build-up chuẩn kênh gốc) thì tắt chữ hook đúng khoảnh khắc nhạc drop sang Look 1 cho sạch khung;
  // cảnh hook ngắn (< 3,5s như showcase hoặc bản nháp cũ) thì giữ chữ hook qua hết cảnh kế tiếp để người xem kịp đọc trọn.
  let hookEnd = 0;
  if (hookIdx >= 0) {
    const hookScene = d.scenes[hookIdx];
    hookEnd = hookScene.durationFrames >= MIN_HOOK_FRAMES
      ? end(hookIdx)
      : end(Math.min(hookIdx + 1, d.scenes.length - 1));
    add('hook', hookScene.text, starts[hookIdx], hookEnd, HOOK);
    const sub = (hookScene.subText ?? '').trim();
    if (sub && hookScene.durationFrames >= MIN_HOOK_FRAMES) {
      const subStart = starts[hookIdx] + Math.round(hookScene.durationFrames * 0.48);
      add('hook-sub', sub, subStart, hookEnd, HOOK_SUB);
    }
  }

  const hasSub = d.style === 'looks' || (d.style === 'showcase' && !!brand?.trim());
  const tagStyle = hasSub ? SIDE_TAG : { ...SIDE_TAG, y: SIDE_SMALL.y };
  if (content.length) {
    const first = content[0].i, last = content[content.length - 1].i;
    add('ootd', 'OOTD', starts[first], end(last), SIDE_BIG);
    if (d.style === 'showcase' && brand?.trim()) add('brand', brand.trim().toUpperCase(), starts[first], end(last), SIDE_SMALL);
  }
  content.forEach(({ s, i }, n) => {
    if (d.style === 'looks') add(`look${n}`, `LOOK ${n + 1}`, starts[i], end(i), SIDE_SMALL);
    add(`tag${n}`, s.tag, starts[i], end(i), tagStyle);
  });

  // Chữ từng cảnh (mẹo phối, dịp mặc, chi tiết vải) đặt phía trên đầu như hook; tránh chồng lên hook nếu hook kéo sang cảnh 2, và nhường chỗ cho CTA ở cuối.
  d.scenes.forEach((s, i) => {
    if (s.purpose === 'hook') return;
    const text = d.style === 'looks' ? s.text.replace(LOOK_PREFIX, '') : s.text;
    const startFrame = Math.max(starts[i], hookEnd);
    add(`s${i}`, text, startFrame, Math.min(end(i), ctaStart), TOP_TEXT);
  });
  if (cta) add('cta', cta, Math.max(ctaStart, hookEnd), total, CTA);
  return out;
}
