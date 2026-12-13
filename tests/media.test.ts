// Kiểm tra với FFmpeg thật: thêm tệp và dựng video. Không gọi dịch vụ ngoài nào.
import { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { type Draft, extError, FPS, newScene } from '../lib/draft';
import { ffmpeg, FFPROBE, type Imported, importFile, probe, run, UserError } from '../lib/media';
import { assText, renderTimeline } from '../lib/render';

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

  test('clip HEVC 25 fps được chuyển về H.264 30 fps, giữ tệp gốc', async () => {
    const c = imported['clip.mp4'];
    expect(c.path).toMatch(/normalized\.mp4$/);
    const v = (await probe(path.join(dir, c.path))).streams.find((s) => s.codec_type === 'video')!;
    expect([v.codec_name, v.r_frame_rate]).toEqual(['h264', '30/1']);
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
});

test('chữ ASS: chuẩn hóa NFC, không để lọt lệnh định dạng', () => {
  expect(assText('Tiếng Việt'.normalize('NFD'))).toBe('Tiếng Việt'.normalize('NFC'));
  expect(assText('a{\\b1}b\nc')).toBe('a(/b1)b\\Nc');
  // *từ* được tô vàng rồi trở lại màu trắng; dấu sao lẻ giữ nguyên.
  expect(assText('3 góc *sống ảo* ở Hội An')).toBe('3 góc {\\c&H00E5FF&}sống ảo{\\c&HFFFFFF&} ở Hội An');
  expect(assText('Giảm 5* nha')).toBe('Giảm 5* nha');
});
