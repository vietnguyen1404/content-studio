import { expect, test } from 'vitest';
import { blankScene, EMPTY_DRAFT, FPS } from '../lib/draft';
import { buildTextClips, stripEmoji } from '../lib/overlay';

test('bỏ emoji để không bị ô trống khi in chữ bằng libass', () => {
  expect(stripEmoji('🗣️: Tết miền Nam mặc gì? 🤔🧧')).toBe(': Tết miền Nam mặc gì?');
  expect(stripEmoji('Vote 1–4 👇')).toBe('Vote 1–4');
});

test('kiểu looks: hook >= 3,5s tắt đúng điểm nhạc drop sang Look 1; OOTD + LOOK N + tag cạnh trái, chữ dưới và CTA ở 1,5s cuối', () => {
  const hookFrames = Math.round(3.7 * FPS); // 111
  const look1Frames = Math.round(1.8 * FPS); // 54
  const look2Frames = Math.round(3.3 * FPS); // 99 (1,8s + 1,5s CTA)
  const scenes = [
    { ...blankScene(), purpose: 'hook' as const, durationFrames: hookFrames, text: 'Mua 1 mặc *4 mùa*? 🤔' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: look1Frames, text: 'Look 1: cardigan đỏ + váy kem', tag: 'XUÂN' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: look2Frames, text: 'Look 2: quần jean ống rộng', tag: 'HẠ' },
  ];
  const clips = buildTextClips({ scenes, style: 'looks', ctaText: 'Thích look mấy? 👇' });
  const byId = Object.fromEntries(clips.map((c) => [c.id, c]));
  const total = hookFrames + look1Frames + look2Frames;

  // Cảnh hook dài 3,7s (>= 3,5s): giữ nguyên emoji người dùng gõ, nằm trên đầu và tắt gọn đúng khoảnh khắc nhạc drop sang Look 1.
  expect(byId['auto-hook']).toMatchObject({ text: 'Mua 1 mặc *4 mùa*? 🤔', startFrame: 0, endFrame: hookFrames });
  expect(byId['auto-hook'].style).toMatchObject({ preset: 'none', y: 0.13, color: '#111111' });
  // Nhãn OOTD trải suốt các look; LOOK 1 và LOOK 2 cắt đúng từng look.
  expect(byId['auto-ootd']).toMatchObject({ text: 'OOTD', startFrame: hookFrames, endFrame: total });
  expect(byId['auto-look0']).toMatchObject({ text: 'LOOK 1', startFrame: hookFrames, endFrame: hookFrames + look1Frames });
  expect(byId['auto-look1']).toMatchObject({ text: 'LOOK 2', startFrame: hookFrames + look1Frames, endFrame: total });
  expect(byId['auto-tag0']).toMatchObject({ text: 'XUÂN', startFrame: hookFrames, endFrame: hookFrames + look1Frames });
  // Toàn bộ chữ nội dung và CTA đều nằm trên đầu (y=0.13), không nền để dễ đọc và không che nhân vật.
  expect(byId['auto-s1']).toMatchObject({ text: 'cardigan đỏ + váy kem', startFrame: hookFrames, endFrame: hookFrames + look1Frames });
  expect(byId['auto-s1'].style).toMatchObject({ preset: 'none', y: 0.13 });
  expect(byId['auto-s2']).toMatchObject({ text: 'quần jean ống rộng', startFrame: hookFrames + look1Frames, endFrame: total - 1.5 * FPS });
  expect(byId['auto-cta']).toMatchObject({ text: 'Thích look mấy? 👇', startFrame: total - 1.5 * FPS, endFrame: total });
  expect(byId['auto-cta'].style).toMatchObject({ preset: 'none', y: 0.13 });

  // Không có subText thì không sinh thêm lớp chữ bồi nào.
  expect(byId['auto-hook-sub']).toBeUndefined();

  // Khi có subText ở cảnh hook >= 3,5s: bật ra ở nửa sau cảnh hook (~1,8s → 3,7s) ngay dưới dòng Hook chính.
  const withSub = buildTextClips({
    scenes: [{ ...scenes[0], subText: 'Đúng, nhưng chưa đủ' }, scenes[1], scenes[2]],
    style: 'looks', ctaText: 'Thích look mấy?',
  });
  const subClip = withSub.find((c) => c.id === 'auto-hook-sub');
  expect(subClip).toMatchObject({
    text: 'Đúng, nhưng chưa đủ',
    startFrame: Math.round(hookFrames * 0.48),
    endFrame: hookFrames,
  });
  expect(subClip?.style).toMatchObject({ y: 0.215, preset: 'none', color: '#E11D48' });

  // Bản nháp cũ có hook ngắn (< 3,5s): chữ hook tự kéo qua hết cảnh 2 và không in đè chữ cảnh 2 lên cùng vị trí trên đầu.
  const shortHook = buildTextClips({
    scenes: [{ ...scenes[0], durationFrames: 1.5 * FPS }, { ...scenes[1], durationFrames: 2.5 * FPS }, scenes[2]],
    style: 'looks', ctaText: 'Thích look mấy?',
  });
  expect(shortHook.find((c) => c.id === 'auto-hook')).toMatchObject({ startFrame: 0, endFrame: 4 * FPS });
  expect(shortHook.find((c) => c.id === 'auto-s1')).toBeUndefined();

  // Mặc định chuẩn kênh gốc: các cảnh look để trống chữ trên đầu → chỉ hiện Hook, OOTD/LOOK N/tag cạnh trái và CTA 1,5s cuối.
  const cleanLooks = buildTextClips({
    scenes: [scenes[0], { ...scenes[1], text: '' }, { ...scenes[2], text: '' }],
    style: 'looks', ctaText: 'Thích look mấy?',
  });
  expect(cleanLooks.find((c) => c.id === 'auto-s1')).toBeUndefined();
  expect(cleanLooks.find((c) => c.id === 'auto-s2')).toBeUndefined();
  expect(cleanLooks.find((c) => c.id === 'auto-hook')).toBeDefined();
  expect(cleanLooks.find((c) => c.id === 'auto-ootd')).toBeDefined();
  expect(cleanLooks.find((c) => c.id === 'auto-cta')).toBeDefined();
});

test('kiểu showcase (3 cảnh AI · 14s): hook tắt gọn lúc drop, hiện tên brand thay vì LOOK N và vẫn có CTA ở 1,5s cuối', () => {
  const scenes = [
    { ...blankScene(), purpose: 'hook' as const, durationFrames: 3.5 * FPS, text: 'Tết *miền Nam* mặc gì?' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: 4.5 * FPS, text: '' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: 6 * FPS, text: '' },
  ];
  const clips = buildTextClips({ scenes, style: 'showcase', ctaText: 'Bạn mặc set này đi đâu?' }, 'Shiri House');
  const byId = Object.fromEntries(clips.map((c) => [c.id, c]));

  expect(byId['auto-hook']).toMatchObject({ startFrame: 0, endFrame: 3.5 * FPS });
  expect(byId['auto-brand']).toMatchObject({ text: 'SHIRI HOUSE', startFrame: 3.5 * FPS, endFrame: 14 * FPS });
  expect(byId['auto-look0']).toBeUndefined();
  expect(byId['auto-cta']).toMatchObject({ text: 'Bạn mặc set này đi đâu?', startFrame: 12.5 * FPS, endFrame: 14 * FPS });

  // Bỏ trống brand (affiliate không show tên shop): không in nhãn brand và đẩy nhãn chủ đề lên sát OOTD.
  const noBrand = buildTextClips({
    scenes: [scenes[0], { ...scenes[1], tag: 'ĐI TIỆC' }, scenes[2]],
    style: 'showcase', ctaText: 'Bạn mặc set này đi đâu?',
  });
  const nb = Object.fromEntries(noBrand.map((c) => [c.id, c]));
  expect(nb['auto-brand']).toBeUndefined();
  expect(nb['auto-tag0'].style.y).toBe(0.445);
});

test('các kiểu khác (vlog/walk/dance): mỗi cảnh một lớp chữ, giữ đúng khoảng thời lượng', () => {
  const scenes = [
    { ...blankScene(), purpose: 'hook' as const, durationFrames: 4 * FPS, text: 'Đi Hội An mặc gì?' },
    { ...blankScene(), purpose: 'content' as const, durationFrames: 4 * FPS, text: 'Tường vàng: chọn màu pastel' },
  ];
  const clips = buildTextClips({ ...EMPTY_DRAFT, scenes, style: 'walk' });
  expect(clips.map((c) => [c.text, c.startFrame, c.endFrame])).toEqual([
    ['Đi Hội An mặc gì?', 0, 4 * FPS],
    ['Tường vàng: chọn màu pastel', 4 * FPS, 8 * FPS],
  ]);
});
