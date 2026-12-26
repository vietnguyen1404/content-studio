// Tự sinh lớp chữ (textClips) theo bộ nhận diện Editorial riêng của kênh ("Sunlit Fitting Atelier"):
// - Khoảng tường sáng phía trên đầu (y=0.125): câu Hook mở đầu → dòng công thức phối 4–7 từ cho từng cảnh → câu hỏi CTA 1,5s cuối.
// - Lề trái ngang hông (x=0.19): chữ ký tạp chí tinh tế STYLE 01 / 02 / 03 (kiểu looks) hoặc tên BRAND (kiểu showcase) kèm nhãn dịp diện màu vàng nắng.
// Dùng chung cho giao diện và server.
import { type Draft, defaultTextStyle, FPS, isFixedTiming, type TextClip, type TextStyle } from './draft';

const CTA_FRAMES = Math.round(1.5 * FPS);
const MIN_HOOK_FRAMES = Math.round(2.0 * FPS);

// Khối tiêu đề Editorial ở khoảng tường sáng phía trên đầu nhân vật: chữ than đậm sắc nét, không hộp nền để giữ trọn chất lookbook.
const HOOK: TextStyle = { x: 0.5, y: 0.125, size: 74, maxWidth: 0.9, align: 'center', rotate: 0, color: '#18181B', preset: 'none', bold: true };
// Chữ bồi tùy chọn bật ra ở nửa sau cảnh Hook (chỉ xuất hiện khi có subText).
const HOOK_SUB: TextStyle = { x: 0.5, y: 0.21, size: 50, maxWidth: 0.86, align: 'center', rotate: 0, color: '#BE123C', preset: 'none', bold: true };
// Chữ ký Editorial gọn bên lề trái ngang hông (không dùng chữ OOTD đại trà): STYLE 01..03 hoặc BRAND + nhãn dịp diện.
const SIDE_TITLE: TextStyle = { x: 0.19, y: 0.42, size: 52, maxWidth: 0.3, align: 'left', rotate: 0, color: '#FFFFFF', preset: 'outline', bold: true };
const SIDE_TAG: TextStyle = { ...SIDE_TITLE, y: 0.468, size: 42, color: '#FFE500', bold: true };
// Dòng công thức phối từng cảnh & câu hỏi CTA đặt cùng trục mắt phía trên đầu để người xem không phải đảo mắt.
const TOP_TEXT: TextStyle = { x: 0.5, y: 0.125, size: 58, maxWidth: 0.88, align: 'center', rotate: 0, color: '#18181B', preset: 'none', bold: true };
const CTA: TextStyle = { ...TOP_TEXT, size: 64, color: '#BE123C' };

// Chữ có hộp nền tương phản cao khi video quay đa bối cảnh/ngoài trời (tránh chữ đen tàng hình trên nền tối như tiệc tối/quán cafe).
const HOOK_BOX: TextStyle = { ...HOOK, size: 68, color: '#111111', preset: 'box_light' };
const HOOK_BAD_BOX: TextStyle = { ...HOOK, size: 68, color: '#E11D48', preset: 'box_light' };
const TOP_TEXT_BOX: TextStyle = { ...TOP_TEXT, size: 54, color: '#111111', preset: 'box_light' };
const CTA_BOX: TextStyle = { ...CTA, size: 58, color: '#111111', preset: 'box_yellow' };

/** Tiện ích lọc emoji khi cần chữ thuần (lớp chữ xuất video đã hỗ trợ emoji màu qua PNG overlay trên macOS). */
export const stripEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu, '').replace(/\s{2,}/g, ' ').trim();
const LOOK_PREFIX = /^\s*(?:look|style|bộ)\s*0?\d+\s*[:.\-–]\s*/i;

/** Lớp chữ cho cả video, tính theo thời lượng hiện tại của các cảnh. `brand`: nhãn thương hiệu cạnh hông của kiểu showcase. */
export function buildTextClips(d: Pick<Draft, 'scenes' | 'style' | 'ctaText'> & Partial<Pick<Draft, 'multiScene' | 'outdoor'>>, brand?: string): TextClip[] {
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

  const cta = (d.ctaText ?? '').trim();
  const ctaStart = cta ? Math.max(0, total - CTA_FRAMES) : total;
  if (!isFixedTiming(d.style)) {
    d.scenes.forEach((s, i) => add(`s${i}`, s.text, starts[i], Math.min(end(i), ctaStart), defaultTextStyle(i)));
    if (cta) add('cta', cta, ctaStart, total, defaultTextStyle(1));
    return out;
  }

  const useContrastBox = !!(d.multiScene || d.outdoor);
  const hookIdx = d.scenes.findIndex((s) => s.purpose === 'hook');
  const content = d.scenes.map((s, i) => ({ s, i })).filter(({ s }) => s.purpose === 'content');

  // Cảnh hook >= 2,0s tắt chữ đúng khoảnh khắc Hard Cut sang bản phối 1; bản nháp cực ngắn (< 2,0s) thì giữ qua cảnh kế tiếp để kịp đọc.
  let hookEnd = 0;
  if (hookIdx >= 0) {
    const hookScene = d.scenes[hookIdx];
    hookEnd = hookScene.durationFrames >= MIN_HOOK_FRAMES
      ? end(hookIdx)
      : end(Math.min(hookIdx + 1, d.scenes.length - 1));
    const isRoastHook = hookScene.text.trim().startsWith('❌');
    const hookStyle = useContrastBox ? (isRoastHook ? HOOK_BAD_BOX : HOOK_BOX) : HOOK;
    add('hook', hookScene.text, starts[hookIdx], hookEnd, hookStyle);
    const sub = (hookScene.subText ?? '').trim();
    if (sub && hookScene.durationFrames >= MIN_HOOK_FRAMES) {
      const subStart = starts[hookIdx] + Math.round(hookScene.durationFrames * 0.48);
      add('hook-sub', sub, subStart, hookEnd, useContrastBox ? { ...HOOK_SUB, preset: 'box_dark', color: '#FFFFFF' } : HOOK_SUB);
    }
  }

  const hasBrand = d.style === 'showcase' && !!brand?.trim();
  const hasTopBadge = d.style === 'looks' || hasBrand;
  const tagStyle = hasTopBadge ? SIDE_TAG : { ...SIDE_TAG, y: SIDE_TITLE.y };

  if (content.length && hasBrand) {
    const first = content[0].i, last = content[content.length - 1].i;
    add('brand', brand!.trim().toUpperCase(), starts[first], end(last), SIDE_TITLE);
  }
  content.forEach(({ s, i }, n) => {
    if (d.style === 'looks') {
      const num = String(n + 1).padStart(2, '0');
      add(`style${n}`, `STYLE ${num}`, starts[i], end(i), SIDE_TITLE);
    }
    add(`tag${n}`, s.tag, starts[i], end(i), tagStyle);
  });

  // Dòng công thức phối của từng cảnh đặt gọn ở vùng trên đầu; khi đa bối cảnh dùng hộp nền tương phản để đọc rõ kể cả cảnh tiệc tối.
  d.scenes.forEach((s, i) => {
    if (s.purpose === 'hook') return;
    const text = d.style === 'looks' ? s.text.replace(LOOK_PREFIX, '') : s.text;
    const startFrame = Math.max(starts[i], hookEnd);
    add(`s${i}`, text, startFrame, Math.min(end(i), ctaStart), useContrastBox ? TOP_TEXT_BOX : TOP_TEXT);
  });
  if (cta) add('cta', cta, Math.max(ctaStart, hookEnd), total, useContrastBox ? CTA_BOX : CTA);
  return out;
}
