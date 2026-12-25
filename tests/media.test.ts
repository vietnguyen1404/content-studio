// Kiểm tra với FFmpeg thật: thêm tệp và dựng video. Không gọi dịch vụ ngoài nào.
import { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { type Draft, extError, FPS, newScene, newTextClip } from '../lib/draft';
import { ffmpeg, FFPROBE, type Imported, importFile, probe, run, UserError } from '../lib/media';
import { assText, buildTimelineAss, burnTextOnVideo, enhanceVideo, midGrooveSkipSec, renderTimeline, resolveVideoZoom, transitionSec, videoZoomFilter } from '../lib/render';
import { hasEmojiOrIcon } from '../lib/text-png';

const dir = mkdtempSync(path.join(tmpdir(), 'studio-test-'));
const f = (name: string) => path.join(dir, name);
const imported: Record<string, Imported & { id: string }> = {};

beforeAll(async () => {
  await Promise.all([
    ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=1200x1600', '-frames:v', '1', f('portrait.jpg')]),
    ffmpeg(['-f', 'lavfi', '-i', 'mandelbrot=size=1600x900', '-frames:v', '1', f('landscape.png')]),
    // Clip "khó": HEVC, 25 fps, có tiếng.
    ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440',
      '-t', '2', '-c:v', 'libx265', '-tag:v', 'hvc1', '-c:a', 'aac', f('clip.mp4')]),
    ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=1.5', '-c:a', 'libmp3lame', f('music.mp3')]),
    // Ảnh chụp dọc từ điện thoại: lưu ngang 400×200 với cờ EXIF xoay 90°.
    ffmpeg(['-f', 'lavfi', '-i', 'color=red:s=400x200', '-frames:v', '1', f('plain.jpg')]),
  ]);
  const j = readFileSync(f('plain.jpg'));
  const exif = Buffer.from('FFE10022' + Buffer.from('Exif\0\0').toString('hex') +
    '4D4D002A00000008' + '0001' + '011200030000000100060000' + '00000000', 'hex');
  writeFileSync(f('rotated.jpg'), Buffer.concat([j.subarray(0, 2), exif, j.subarray(2)]));
  writeFileSync(f('fake.jpg'), 'đây không phải ảnh');
  for (const name of ['portrait.jpg', 'landscape.png', 'clip.mp4', 'music.mp3', 'rotated.jpg'])
    imported[name] = { id: crypto.randomUUID(), ...(await importFile(dir, f(name), name)) };
}, 60_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('thêm tệp', () => {
  test('nhận đúng loại và kích thước', () => {
    expect(imported['portrait.jpg']).toMatchObject({ kind: 'image', width: 1200, height: 1600, durationMs: null });
    expect(imported['music.mp3']).toMatchObject({ kind: 'audio', thumbPath: null });
    expect(imported['music.mp3'].durationMs).toBeGreaterThan(1000);
  });

  test('ảnh có cờ xoay EXIF trả về kích thước đúng chiều', () => {
    expect(imported['rotated.jpg']).toMatchObject({ width: 200, height: 400 });
  });

  test('clip HEVC 25 fps được chuyển về H.264 30 fps chuẩn màu BT.709, giữ tệp gốc', async () => {
    const c = imported['clip.mp4'];
    expect(c.path).toMatch(/normalized\.mp4$/);
    const v = (await probe(path.join(dir, c.path))).streams.find((s) => s.codec_type === 'video')!;
    expect([v.codec_name, v.r_frame_rate, v.color_space, v.color_transfer, v.color_primaries, v.color_range])
      .toEqual(['h264', '30/1', 'bt709', 'bt709', 'bt709', 'tv']);
    expect(existsSync(f('clip.mp4'))).toBe(true);
  });

  test('tệp giả mạo bị từ chối bằng lời thường', async () => {
    await expect(importFile(dir, f('fake.jpg'), 'fake.jpg')).rejects.toThrow(UserError);
  });

  test('chặn định dạng không hỗ trợ trước khi tải lên', () => {
    expect(extError('IMG_0001.HEIC')).toMatch(/HEIC/);
    expect(extError('notes.txt')).toMatch(/không phải ảnh/);
    expect(extError('a.JPG')).toBeNull();
  });
});

describe('dựng video', () => {
  const info = (name: string) => ({ ...imported[name], durationMs: imported[name].durationMs });
  const files = () => new Map(Object.values(imported).map((a) => [a.id, { kind: a.kind, file: path.join(dir, a.path) }]));
  const scenes = () => [
    { ...newScene(info('portrait.jpg'), 0, 1), text: 'Phối blazer màu be: thanh lịch, dễ ứng dụng mỗi ngày' },
    { ...newScene(info('landscape.png'), 1, 1), text: 'Ế Ậ Ữ {\\b1} chữ lạ' },
    newScene(info('clip.mp4'), 2, 1), // clip 2 giây
    newScene(info('rotated.jpg'), 3, 1),
  ];

  test('đủ chuẩn TikTok, có nhạc lặp lại cho đủ độ dài', async () => {
    const draft: Pick<Draft, 'scenes' | 'music'> = { scenes: scenes(), music: { assetId: imported['music.mp3'].id, volume: 0.8 } };
    const out = f('out-music.mp4');
    const progress: number[] = [];
    await renderTimeline({ draft, files: files() }, out, f('job1'), { onProgress: (p) => progress.push(p) });
    const p = await probe(out);
    const v = p.streams.find((s) => s.codec_type === 'video')!;
    expect([v.codec_name, v.width, v.height, v.r_frame_rate]).toEqual(['h264', 1080, 1920, '30/1']);
    expect([v.color_space, v.color_transfer, v.color_primaries, v.color_range]).toEqual(['bt709', 'bt709', 'bt709', 'tv']);
    expect(p.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac');
    expect(Number(p.format.duration)).toBeCloseTo(5, 1); // 1 + 1 + 2 + 1 giây
    expect(progress.at(-1)).toBe(100);
    expect(existsSync(f('job1'))).toBe(false);
  }, 120_000);

  test('không nhạc thì không có luồng âm thanh', async () => {
    const out = f('out-silent.mp4');
    await renderTimeline({ draft: { scenes: scenes().slice(0, 1), music: null }, files: files() }, out, f('job2'));
    expect((await probe(out)).streams.map((s) => s.codec_type)).toEqual(['video']);
  }, 60_000);

  test('khung hình đầu và cuối sáng ngay, không mờ dần từ/về màn đen', async () => {
    await renderTimeline({ draft: { scenes: scenes().slice(0, 1), music: null }, files: files() }, f('out-edges.mp4'), f('job5'));
    const luma = async (at: number) => Number((await run(FFPROBE, ['-v', 'error', '-f', 'lavfi', '-i',
      `movie=out-edges.mp4:seek_point=${at},signalstats`, '-show_entries', 'frame_tags=lavfi.signalstats.YAVG',
      '-read_intervals', '%+#1', '-of', 'csv=p=0'], { cwd: dir })).trim());
    expect(await luma(0)).toBeGreaterThan(60); // khung đầu tiên là thứ người xem thấy khi lướt tới
    expect(await luma(0.95)).toBeGreaterThan(60); // video tự lặp lại: cuối video không được tối đi
  }, 60_000);

  test('clip ngắn hơn cảnh thì giữ khung hình cuối', async () => {
    const s = { ...newScene(info('clip.mp4'), 0, 1), durationFrames: 3 * FPS };
    const out = f('out-hold.mp4');
    await renderTimeline({ draft: { scenes: [s], music: null }, files: files() }, out, f('job3'));
    expect(Number((await probe(out)).format.duration)).toBeCloseTo(3, 1);
  }, 60_000);

  test('làm nét video đã xuất: hình nét hơn, giữ khung, số khung hình và tiếng', async () => {
    const [src, out] = [f('soft.mp4'), f('sharp.mp4')];
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=30', '-f', 'lavfi', '-i', 'sine', '-t', '0.5',
      '-vf', 'gblur=sigma=2,format=yuv420p', '-c:v', 'libx264', '-crf', '12', '-c:a', 'aac', src]);
    await enhanceVideo(src, out);
    const [a, b] = [await probe(src), await probe(out)];
    const v = b.streams.find((s) => s.codec_type === 'video')!;
    expect([v.codec_name, v.width, v.height, v.r_frame_rate]).toEqual(['h264', 1080, 1920, '30/1']);
    expect(b.streams.some((s) => s.codec_type === 'audio')).toBe(true);
    expect(Number(b.format.duration)).toBeCloseTo(Number(a.format.duration), 1);
    // Độ nét = độ sáng trung bình của ảnh viền cạnh.
    const edges = async (file: string) => {
      const raw = f(`${path.basename(file)}.gray`);
      await ffmpeg(['-i', file, '-frames:v', '1', '-vf', 'format=gray,sobel', '-f', 'rawvideo', raw]);
      const px = readFileSync(raw);
      return px.reduce((s, x) => s + x, 0) / px.length;
    };
    expect(await edges(out)).toBeGreaterThan((await edges(src)) * 1.05);
    await expect(enhanceVideo(f('khong-co.mp4'), f('fail.mp4'))).rejects.toThrow();
  }, 60_000);

  test('dừng giữa chừng: không để lại tệp dở', async () => {
    const out = f('out-cancel.mp4');
    const long = scenes().map((s) => ({ ...s, durationFrames: 10 * FPS }));
    const job = renderTimeline({ draft: { scenes: long, music: null }, files: files() }, out, f('job4'), {
      onSpawn: (c: ChildProcess) => setTimeout(() => c.kill('SIGKILL'), 300),
    });
    await expect(job).rejects.toThrow();
    expect(existsSync(out)).toBe(false);
    expect(existsSync(f('job4'))).toBe(false);
  }, 60_000);
  test('ghép nhiều lớp chữ theo từng frame lên video gốc đã xuất, giữ nguyên âm thanh', async () => {
    const baseMp4 = f('base-for-burn.mp4');
    await renderTimeline(
      {
        draft: { scenes: scenes().slice(0, 2), music: { assetId: imported['music.mp3'].id, volume: 0.8 } },
        files: files(),
      },
      baseMp4,
      f('job-base-burn'),
    );
    const c1 = newTextClip(0, 60);
    const c2 = newTextClip(15, 60);
    const burnedOut = f('burned-timeline.mp4');
    await burnTextOnVideo(
      baseMp4,
      [
        { ...c1, text: 'Mùng 1 *mặc gì*?', startFrame: 0, endFrame: 45, style: { ...c1.style, y: 0.18, preset: 'box_yellow', color: '#111111', rotate: -6 } },
        { ...c2, text: 'Look 1: áo cardigan đỏ', startFrame: 20, endFrame: 60, style: { ...c2.style, y: 0.68, preset: 'box_dark', align: 'left' } },
      ],
      burnedOut,
      f('job-burn-txt'),
    );
    const p = await probe(burnedOut);
    const v = p.streams.find((s) => s.codec_type === 'video')!;
    expect([v.codec_name, v.width, v.height]).toEqual(['h264', 1080, 1920]);
    expect(p.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac');
    expect(Number(p.format.duration)).toBeCloseTo(2, 1);
    expect(existsSync(baseMp4)).toBe(true); // video gốc vẫn giữ nguyên để sửa lại bất cứ lúc nào

    // Kết hợp lớp chữ có emoji màu (PNG overlay trên macOS) + lớp chữ thường (ASS) trong cùng 1 lượt xuất, giữ nguyên âm thanh.
    expect(hasEmojiOrIcon('Mặc polo đỡ *cứng* ✨🔥')).toBe(true);
    expect(hasEmojiOrIcon('Chốt 1️⃣ hay 3️⃣? 👇')).toBe(true);
    expect(hasEmojiOrIcon('THU/ĐÔNG → TẾT')).toBe(false);
    const emojiOut = f('burned-emoji.mp4');
    await burnTextOnVideo(
      baseMp4,
      [
        { ...c1, text: 'Mùng 1 *mặc gì*? ✨🔥', startFrame: 0, endFrame: 40, style: { ...c1.style, y: 0.16, preset: 'outline', color: '#FFFFFF' } },
        { ...c2, text: 'OOTD', startFrame: 10, endFrame: 60, style: { ...c2.style, x: 0.2, y: 0.4, align: 'left', preset: 'outline' } },
        { ...c2, id: 'c3', text: 'Chốt Look 1 hay Look 3? 👇', startFrame: 35, endFrame: 60, style: { ...c2.style, y: 0.82, preset: 'box_yellow', color: '#111111' } },
      ],
      emojiOut,
      f('job-burn-emoji'),
    );
    const pe = await probe(emojiOut);
    const ve = pe.streams.find((s) => s.codec_type === 'video')!;
    expect([ve.codec_name, ve.width, ve.height]).toEqual(['h264', 1080, 1920]);
    expect([ve.color_space, ve.color_transfer, ve.color_primaries, ve.color_range]).toEqual(['bt709', 'bt709', 'bt709', 'tv']);
    expect(pe.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac');
    expect(Number(pe.format.duration)).toBeCloseTo(2, 1);
  }, 60_000);

  test('kiểu looks & showcase: tự cắt đoạn đầu (Mid-Groove Cut) và dựng hiệu ứng zoom ra/vào hậu kỳ mượt mà bằng FFmpeg', async () => {
    const hookScene = { ...newScene(info('clip.mp4'), 0, 1), purpose: 'hook' as const, durationFrames: Math.round(1.6 * FPS) };
    const look1 = { ...newScene(info('clip.mp4'), 1, 1), purpose: 'content' as const, durationFrames: Math.round(1.2 * FPS) };
    const look2 = { ...newScene(info('clip.mp4'), 2, 1), purpose: 'content' as const, durationFrames: Math.round(1.2 * FPS) };
    // Clip Flow chuẩn 4,01s: cảnh hook 2,2s bỏ trọn 0,8s khởi động đơ ở đầu; cảnh look 1,9s bỏ trọn 0,75s; cảnh look cuối 3,4s bỏ ~0,59s (không bao giờ lố 4,01s).
    expect(midGrooveSkipSec({ ...hookScene, durationFrames: Math.round(2.2 * FPS) }, 4.011, true)).toBe(0.8);
    expect(midGrooveSkipSec({ ...look1, durationFrames: Math.round(1.9 * FPS) }, 4.011, true)).toBe(0.75);
    expect(midGrooveSkipSec({ ...look1, durationFrames: Math.round(3.4 * FPS) }, 4.011, true)).toBeCloseTo(0.591, 2);
    expect(midGrooveSkipSec({ ...look1, durationFrames: Math.round(3.8 * FPS) }, 4.011, true)).toBeCloseTo(0.191, 2);
    expect(midGrooveSkipSec({ ...look1, durationFrames: Math.round(3 * FPS) }, 2.0, true)).toBe(0);
    expect(midGrooveSkipSec({ ...look1, durationFrames: Math.round(1.9 * FPS) }, 4.011, false)).toBe(0);
    // Vlog/dạo phố/nhảy: chỉ cắt cảnh có prompt Flow, clip người dùng tự quay giữ nguyên điểm bắt đầu.
    expect(midGrooveSkipSec({ ...look1, videoPrompt: 'she turns', durationFrames: 3 * FPS }, 4.011, false)).toBe(0.75);
    expect(midGrooveSkipSec({ ...look1, purpose: 'cta', videoPrompt: 'she turns', durationFrames: 3.5 * FPS }, 4.011, false)).toBeCloseTo(0.491, 2);

    // Tự động chọn kiểu zoom theo format: looks (hook_buildup → zoom_in → zoom_out), showcase (hook_buildup → breathe), và tôn trọng chọn tay.
    expect(resolveVideoZoom(hookScene, 0, 'looks')).toBe('hook_buildup');
    expect(resolveVideoZoom(look1, 1, 'looks')).toBe('zoom_in');
    expect(resolveVideoZoom(look2, 2, 'looks')).toBe('zoom_out');
    expect(resolveVideoZoom(look1, 1, 'showcase')).toBe('breathe');
    expect(resolveVideoZoom({ ...look1, videoZoom: 'none' }, 1, 'looks')).toBe('none');
    expect(resolveVideoZoom(look1, 1, 'vlog')).toBe('none');
    expect(videoZoomFilter('none', 60)).toBeNull();
    expect(videoZoomFilter('hook_buildup', 60)).toContain('perspective=');
    // Mọi cú đổi đồ (hook → cảnh 2, hoặc look → look của looks) dùng Hard Cut 0s sắc lẹm; riêng showcase cảnh 2→3 (cùng 1 set đồ) dùng 0,18s Cross-Zoom.
    expect(transitionSec(hookScene, look1, 'showcase')).toBe(0);
    expect(transitionSec(look1, look2, 'showcase')).toBe(0.18);
    expect(transitionSec(hookScene, look1, 'looks')).toBe(0);
    expect(transitionSec(look1, look2, 'looks')).toBe(0);
    expect(transitionSec(look1, look2, 'vlog')).toBe(0);

    // Dựng thực tế bằng FFmpeg cho cả looks (Cross-Zoom + xfade) và showcase (3 cảnh + nhạc + xfade mượt cảnh 2→3).
    const outLooks = f('out-looks-zoom.mp4');
    await renderTimeline({ draft: { style: 'looks', scenes: [hookScene, look1, look2], music: null }, files: files() }, outLooks, f('job-looks-zoom'));
    const pLooks = await probe(outLooks);
    const vLooks = pLooks.streams.find((s) => s.codec_type === 'video')!;
    expect([vLooks.codec_name, vLooks.width, vLooks.height, vLooks.r_frame_rate]).toEqual(['h264', 1080, 1920, '30/1']);
    expect([vLooks.color_space, vLooks.color_transfer, vLooks.color_primaries, vLooks.color_range]).toEqual(['bt709', 'bt709', 'bt709', 'tv']);
    expect(Number(pLooks.format.duration)).toBeCloseTo(4.0, 1);

    // Kiểm tra khoảng cách keyframe (GOP ≤ 60 frame = 2s chuẩn TikTok/Reels).
    const framesRaw = JSON.parse(await run(FFPROBE, [
      '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=pict_type', '-print_format', 'json', outLooks,
    ])) as { frames: { pict_type: string }[] };
    const iIdx = framesRaw.frames.flatMap((fr, idx) => (fr.pict_type === 'I' ? [idx] : []));
    expect(iIdx[0]).toBe(0);
    for (let k = 1; k < iIdx.length; k++) expect(iIdx[k] - iIdx[k - 1]).toBeLessThanOrEqual(60);
    expect(framesRaw.frames.length - iIdx.at(-1)!).toBeLessThanOrEqual(60);

    const outShowcase = f('out-showcase-zoom.mp4');
    await renderTimeline(
      { draft: { style: 'showcase', scenes: [hookScene, look1, look2], music: { assetId: imported['music.mp3'].id, volume: 0.7 } }, files: files() },
      outShowcase,
      f('job-showcase-zoom'),
    );
    const pShow = await probe(outShowcase);
    expect(pShow.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac');
    expect(Number(pShow.format.duration)).toBeCloseTo(4.0, 1);
  }, 60_000);
});

test('buildTimelineAss: tạo nhiều lớp chữ độc lập đúng frame bắt đầu/kết thúc, tọa độ và góc xoay', () => {
  const base = newTextClip(0, 120);
  const ass = buildTimelineAss([
    {
      ...base,
      text: 'Look 1 *xinh*',
      startFrame: 15, // 0.50s
      endFrame: 75,   // 2.50s
      style: { x: 0.4, y: 0.3, size: 80, maxWidth: 0.7, align: 'left', rotate: 10, color: '#111111', preset: 'box_light', bold: true },
    },
    {
      ...base,
      id: 'c2',
      text: 'Chồng lớp thứ hai',
      startFrame: 30, // 1.00s
      endFrame: 90,   // 3.00s
      style: { ...base.style, y: 0.75, preset: 'outline' },
    },
    {
      ...base,
      id: 'c3',
      text: 'Chữ *không nền*',
      startFrame: 0,
      endFrame: 60,
      style: { ...base.style, y: 0.13, color: '#111111', preset: 'none' },
    },
  ]);
  expect(ass).toContain('Style: T0,Be Vietnam Pro,80,&H00111111,&H00FFFFFF,&H00000000,-1,3,');
  expect(ass).toContain('Dialogue: 0,0:00:00.50,0:00:02.50,T0,{\\an4\\pos(54,576)\\org(432,576)\\frz-10.0}');
  expect(ass).toContain('{\\c&H481DE1&}xinh{\\c&H111111&}');
  expect(ass).toContain('Dialogue: 1,0:00:01.00,0:00:03.00,T1,');
  expect(ass).toContain('Style: T2,Be Vietnam Pro,84,&H00111111,&H00000000,&H00000000,-1,1,0,0,');
  expect(ass).toContain('{\\c&H481DE1&}không nền{\\c&H111111&}');
});

test('buildTimelineAss: lề trái/phải luôn chừa đúng bề rộng maxWidth khi căn trái hoặc phải gần mép (tránh LOOK 1 bị rớt số xuống dòng)', () => {
  const base = newTextClip(0, 60);
  const ass = buildTimelineAss([
    { ...base, id: 'l', text: 'LOOK 1', style: { x: 0.2, y: 0.445, size: 46, maxWidth: 0.3, align: 'left', rotate: 0, color: '#FFFFFF', preset: 'outline', bold: false } },
    { ...base, id: 'r', text: 'LOOK 2', style: { x: 0.8, y: 0.445, size: 46, maxWidth: 0.3, align: 'right', rotate: 0, color: '#FFFFFF', preset: 'outline', bold: false } },
  ]);
  // W=1080, maxWidth=0.3 → boxW=324: căn trái x=0.2 (cx=216) → marginL=54, marginR=702 (1080-54-702 = 324)
  expect(ass).toContain(',4,54,702,40');
  // căn phải x=0.8 (cx=864) → marginL=702, marginR=54 (1080-702-54 = 324)
  expect(ass).toContain(',6,702,54,40');
});

test('chữ ASS: chuẩn hóa NFC, không để lọt lệnh định dạng', () => {
  expect(assText('Tiếng Việt'.normalize('NFD'))).toBe('Tiếng Việt'.normalize('NFC'));
  expect(assText('a{\\b1}b\nc')).toBe('a(/b1)b\\Nc');
  // *từ* được tô vàng rồi trở lại màu trắng; dấu sao lẻ giữ nguyên.
  expect(assText('3 góc *sống ảo* ở Hội An')).toBe('3 góc {\\c&H00E5FF&}sống ảo{\\c&HFFFFFF&} ở Hội An');
  expect(assText('Giảm 5* nha')).toBe('Giảm 5* nha');
});
