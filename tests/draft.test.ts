import { expect, test } from 'vitest';
import { DraftSchema, formatTimecode, FPS, imageSeconds, mediaDefaults, newScene, newTextClip, parseTextRuns } from '../lib/draft';

const img = (w: number, h: number) => ({ id: crypto.randomUUID(), kind: 'image' as const, width: w, height: h, durationMs: null });

test('chia thời lượng ảnh cho đủ khoảng 28 giây, trong giới hạn 2–5 giây', () => {
  expect(imageSeconds(10, 0)).toBe(3); // 2,8 → làm tròn 0,5
  expect(imageSeconds(4, 0)).toBe(5); // 7 → tối đa 5
  expect(imageSeconds(30, 0)).toBe(2); // 0,93 → tối thiểu 2
  expect(imageSeconds(3, 25)).toBe(2); // video đã gần đủ
});

test('cảnh mới: xoay vòng chuyển động, ảnh ngang thì giữ trọn ảnh', () => {
  const s = [0, 1, 2, 3, 4].map((i) => newScene(img(1080, 1920), i, 3));
  expect(s.map((x) => x.motion)).toEqual(['zoom_in', 'pan_right', 'zoom_out', 'pan_left', 'zoom_in']);
  expect(s[0]).toMatchObject({ fit: 'cover', durationFrames: 3 * FPS });
  expect(newScene(img(1600, 900), 0, 3).fit).toBe('contain');
});

test('clip: giữ độ dài gốc, tối đa 15 giây, không thêm chuyển động', () => {
  const clip = (ms: number) => newScene({ ...img(1080, 1920), kind: 'video', durationMs: ms }, 1, 3);
  expect(clip(2000)).toMatchObject({ durationFrames: 60, motion: 'none' });
  expect(clip(8000).durationFrames).toBe(8 * FPS); // clip 8 giây của Flow giữ nguyên
  expect(clip(20_000).durationFrames).toBe(15 * FPS);
});

test('thả clip vào cảnh có sẵn: cảnh lấy độ dài của clip', () => {
  expect(mediaDefaults({ ...img(1080, 1920), kind: 'video', durationMs: 8000 }, 0).durationFrames).toBe(8 * FPS);
  expect(mediaDefaults(img(1080, 1920), 0).durationFrames).toBeUndefined(); // ảnh giữ thời lượng của kịch bản
});

test('bản nháp không hợp lệ bị từ chối', () => {
  const ok = { scenes: [newScene(img(1080, 1920), 0, 3)], music: null };
  expect(DraftSchema.safeParse(ok).success).toBe(true);
  const bad = (patch: object) => DraftSchema.safeParse({ ...ok, scenes: [{ ...ok.scenes[0], ...patch }] }).success;
  expect(bad({ durationFrames: 0 })).toBe(false);
  expect(bad({ durationFrames: -30 })).toBe(false);
  expect(bad({ durationFrames: 1.5 })).toBe(false);
  expect(bad({ motion: 'spin' })).toBe(false);
  expect(bad({ assetId: '../../etc/passwd' })).toBe(false);
});

test('bản nháp cũ (imagePrompt + motionPrompt) được ghép thành videoPrompt', () => {
  const old = { id: 'a', assetId: null, durationFrames: 90, motion: 'none', fit: 'cover', text: '', imagePrompt: 'Full shot, the woman.', motionPrompt: 'She spins.' };
  expect(DraftSchema.parse({ scenes: [old], music: null }).scenes[0].videoPrompt).toBe('Full shot, the woman. She spins.');
  expect(DraftSchema.parse({ scenes: [{ ...old, videoPrompt: 'new' }], music: null }).scenes[0].videoPrompt).toBe('new');
});

test('lớp chữ trên timeline theo frame (textClips): tạo mới, định dạng timecode và kiểm tra tính hợp lệ', () => {
  expect(formatTimecode(0)).toBe('00:00:00');
  expect(formatTimecode(45)).toBe('00:01:15');
  expect(formatTimecode(30 * 65 + 7)).toBe('01:05:07');

  const clip = newTextClip(30, 300);
  expect(clip.startFrame).toBe(30);
  expect(clip.endFrame).toBe(120); // mặc định 3 giây = 90 frame

  const base = newScene(img(1080, 1920), 0, 3);
  expect(DraftSchema.parse({ scenes: [base], music: null }).textClips).toEqual([]);
  expect(DraftSchema.safeParse({ scenes: [base], textClips: [clip], music: null }).success).toBe(true);
  // endFrame <= startFrame hoặc tọa độ ngoài khung phải bị từ chối
  expect(DraftSchema.safeParse({ scenes: [base], textClips: [{ ...clip, endFrame: 30 }], music: null }).success).toBe(false);
  expect(DraftSchema.safeParse({ scenes: [base], textClips: [{ ...clip, style: { ...clip.style, x: 1.5 } }], music: null }).success).toBe(false);
  expect(DraftSchema.safeParse({ scenes: [base], textClips: [{ ...clip, style: { ...clip.style, color: 'red' } }], music: null }).success).toBe(false);
});

test('tách đoạn chữ nổi bật *từ*', () => {
  expect(parseTextRuns('3 góc *sống ảo* ở Hội An')).toEqual([
    { text: '3 góc ', highlight: false },
    { text: 'sống ảo', highlight: true },
    { text: ' ở Hội An', highlight: false },
  ]);
  expect(parseTextRuns('Giảm 5* nha')).toEqual([{ text: 'Giảm 5* nha', highlight: false }]);
});

test('giữ nguyên mediaSource, stylingNote, stylingSummary, palette, tag, refOutfit, textAuto, ctaText và hookOptions khi lưu/đọc bản nháp', () => {
  const refId = crypto.randomUUID();
  const s = {
    ...newScene(img(1080, 1920), 0, 2), mediaSource: 'real_photo' as const, stylingNote: 'black skirt',
    stylingSummary: 'Váy chữ A đen + túi kem', palette: ['#F5F0E6', '#111111'], tag: 'TẾT',
    refOutfitId: refId, refOutfitMode: 'inspo' as const,
  };
  const parsed = DraftSchema.parse({
    scenes: [s], music: null, style: 'showcase', textAuto: true, ctaText: 'Vote nhé', hookOptions: ['Hook 1', 'Hook 2'],
  });
  expect(parsed.scenes[0]).toMatchObject({
    mediaSource: 'real_photo', stylingNote: 'black skirt', stylingSummary: 'Váy chữ A đen + túi kem',
    palette: ['#F5F0E6', '#111111'], tag: 'TẾT', refOutfitId: refId, refOutfitMode: 'inspo',
  });
  expect(parsed.textAuto).toBe(true);
  expect(parsed.ctaText).toBe('Vote nhé');
  expect(parsed.hookOptions).toEqual(['Hook 1', 'Hook 2']);
  // Bản nháp cũ thiếu các trường mới vẫn đọc được với giá trị mặc định.
  const legacy = DraftSchema.parse({ scenes: [newScene(img(1080, 1920), 0, 3)], music: null });
  expect(legacy.scenes[0]).toMatchObject({
    mediaSource: 'flow', stylingNote: '', stylingSummary: '', palette: [], tag: '', refOutfitId: null, refOutfitMode: 'shop',
  });
  expect(legacy.textAuto).toBe(false);
  expect(legacy.hookOptions).toEqual([]);
});
