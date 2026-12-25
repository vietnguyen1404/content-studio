import { expect, test } from 'vitest';
import { blankScene, EMPTY_DRAFT, FPS } from '../lib/draft';
import { buildTextClips, stripEmoji } from '../lib/overlay';

test('bỏ emoji để không bị ô trống khi in chữ bằng libass', () => {
  expect(stripEmoji('🗣️: Tết miền Nam mặc gì? 🤔🧧')).toBe(': Tết miền Nam mặc gì?');
  expect(stripEmoji('Vote 1–3 👇')).toBe('Vote 1–3');
});

test('kiểu looks: chữ ký Editorial riêng STYLE 01..03 + nhãn dịp cạnh trái (bỏ hẳn OOTD cũ), công thức phối trên đầu và CTA 1,5s cuối', () => {
  const hookFrames = Math.round(2.2 * FPS); // 66
  const look1Frames = Math.round(1.9 * FPS); // 57
  const look2Frames = Math.round(3.4 * FPS); // 102 (1,9s + 1,5s CTA)
  const scenes = [
    { ...blankScene(), purpose: 'hook' as const, durationFrames: hookFrames, text: 'Mặc babydoll *buông xuôi* dễ giống bầu 👀' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: look1Frames, text: 'Style 01: Váy lụa + boots nhăn: tôn chân', tag: 'CAFE SÁNG' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: look2Frames, text: 'Look 2: Quần xếp ly cao: gọn eo', tag: 'ĐI LÀM' },
  ];
  const clips = buildTextClips({ scenes, style: 'looks', ctaText: 'Chấm Style 01 hay 02? 👀' });
  const byId = Object.fromEntries(clips.map((c) => [c.id, c]));
  const total = hookFrames + look1Frames + look2Frames;

  // Không còn nhãn OOTD đại trà sao chép kênh khác.
  expect(byId['auto-ootd']).toBeUndefined();
  expect(byId['auto-hook']).toMatchObject({ text: 'Mặc babydoll *buông xuôi* dễ giống bầu 👀', startFrame: 0, endFrame: hookFrames });
  expect(byId['auto-hook'].style).toMatchObject({ preset: 'none', y: 0.125, color: '#18181B' });
  // Chữ ký Editorial STYLE 01, STYLE 02 kèm nhãn hoàn cảnh diện ngay bên dưới.
  expect(byId['auto-style0']).toMatchObject({ text: 'STYLE 01', startFrame: hookFrames, endFrame: hookFrames + look1Frames });
  expect(byId['auto-style1']).toMatchObject({ text: 'STYLE 02', startFrame: hookFrames + look1Frames, endFrame: total });
  expect(byId['auto-tag0']).toMatchObject({ text: 'CAFE SÁNG', startFrame: hookFrames, endFrame: hookFrames + look1Frames });
  // Tự lọc tiền tố "Style 01:" / "Look 2:" trên dòng công thức phía trên đầu và nhường 1,5s cuối cho CTA.
  expect(byId['auto-s1']).toMatchObject({ text: 'Váy lụa + boots nhăn: tôn chân', startFrame: hookFrames, endFrame: hookFrames + look1Frames });
  expect(byId['auto-s1'].style).toMatchObject({ preset: 'none', y: 0.125 });
  expect(byId['auto-s2']).toMatchObject({ text: 'Quần xếp ly cao: gọn eo', startFrame: hookFrames + look1Frames, endFrame: total - 1.5 * FPS });
  expect(byId['auto-cta']).toMatchObject({ text: 'Chấm Style 01 hay 02? 👀', startFrame: total - 1.5 * FPS, endFrame: total });

  // Khi có subText ở cảnh hook >= 2,0s: bật ra ở nửa sau cảnh hook ngay dưới dòng Hook chính.
  const withSub = buildTextClips({
    scenes: [{ ...scenes[0], subText: 'Sửa lại tỷ lệ là khác ngay' }, scenes[1], scenes[2]],
    style: 'looks', ctaText: 'Chấm bản mấy?',
  });
  expect(withSub.find((c) => c.id === 'auto-hook-sub')).toMatchObject({
    text: 'Sửa lại tỷ lệ là khác ngay',
    startFrame: Math.round(hookFrames * 0.48),
    endFrame: hookFrames,
  });

  // Bản nháp cũ có hook cực ngắn (< 2,0s): chữ hook tự kéo qua hết cảnh 2 và không đè lên dòng công thức cảnh 2.
  const shortHook = buildTextClips({
    scenes: [{ ...scenes[0], durationFrames: 1.5 * FPS }, { ...scenes[1], durationFrames: 2.5 * FPS }, scenes[2]],
    style: 'looks', ctaText: 'Chấm bản mấy?',
  });
  expect(shortHook.find((c) => c.id === 'auto-hook')).toMatchObject({ startFrame: 0, endFrame: 4 * FPS });
  expect(shortHook.find((c) => c.id === 'auto-s1')).toBeUndefined();
});

test('kiểu showcase (3 cảnh AI · 10,1s): hiện tên brand Editorial (hoặc chỉ tag dịp mặc nếu ẩn brand) + mẹo phối & CTA 1,5s cuối', () => {
  const scenes = [
    { ...blankScene(), purpose: 'hook' as const, durationFrames: Math.round(2.2 * FPS), text: 'Tết *miền Nam* mặc sao sang?' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: Math.round(3.2 * FPS), text: 'Tông kem chấm đỏ rượu: tôn da' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: Math.round(4.7 * FPS), text: 'Đi cùng slingback hợp tiệc' },
  ];
  const clips = buildTextClips({ scenes, style: 'showcase', ctaText: 'Diện mùng mấy hợp nhất?' }, 'Shiri House');
  const byId = Object.fromEntries(clips.map((c) => [c.id, c]));
  const hookEnd = Math.round(2.2 * FPS);
  const s2End = hookEnd + Math.round(3.2 * FPS);
  const total = s2End + Math.round(4.7 * FPS);

  expect(byId['auto-ootd']).toBeUndefined();
  expect(byId['auto-hook']).toMatchObject({ startFrame: 0, endFrame: hookEnd });
  expect(byId['auto-brand']).toMatchObject({ text: 'SHIRI HOUSE', startFrame: hookEnd, endFrame: total });
  expect(byId['auto-s1']).toMatchObject({ text: 'Tông kem chấm đỏ rượu: tôn da', startFrame: hookEnd, endFrame: s2End });
  expect(byId['auto-s2']).toMatchObject({ text: 'Đi cùng slingback hợp tiệc', startFrame: s2End, endFrame: total - 1.5 * FPS });
  expect(byId['auto-cta']).toMatchObject({ text: 'Diện mùng mấy hợp nhất?', startFrame: total - 1.5 * FPS, endFrame: total });

  // Bỏ trống brand (affiliate không show tên shop): không in nhãn brand và đặt nhãn dịp diện ngay ở vị trí chính cạnh hông.
  const noBrand = buildTextClips({
    scenes: [scenes[0], { ...scenes[1], tag: 'TIỆC TỐI' }, scenes[2]],
    style: 'showcase', ctaText: 'Diện mùng mấy hợp nhất?',
  });
  const nb = Object.fromEntries(noBrand.map((c) => [c.id, c]));
  expect(nb['auto-brand']).toBeUndefined();
  expect(nb['auto-tag0'].style.y).toBe(0.42);
});

test('các kiểu khác (vlog/walk/dance): mỗi cảnh một lớp chữ, giữ đúng khoảng thời lượng', () => {
  const scenes = [
    { ...blankScene(), purpose: 'hook' as const, durationFrames: 4 * FPS, text: 'Đi Hội An mặc gì?' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: 4 * FPS, text: 'Tường vàng: chọn màu kem sáng' },
  ];
  const clips = buildTextClips({ ...EMPTY_DRAFT, scenes, style: 'walk' });
  expect(clips.map((c) => [c.text, c.startFrame, c.endFrame])).toEqual([
    ['Đi Hội An mặc gì?', 0, 4 * FPS],
    ['Tường vàng: chọn màu kem sáng', 4 * FPS, 8 * FPS],
  ]);
  // Có câu mời bình luận: hiện 1,5s cuối, chữ cảnh cuối nhường chỗ.
  const withCta = buildTextClips({ scenes, style: 'vlog', ctaText: 'Team váy hay team quần?' });
  expect(withCta.slice(1).map((c) => [c.text, c.startFrame, c.endFrame])).toEqual([
    ['Tường vàng: chọn màu kem sáng', 4 * FPS, 6.5 * FPS],
    ['Team váy hay team quần?', 6.5 * FPS, 8 * FPS],
  ]);
});
