// Gỡ ngôi sao Google Flow: dựng clip thật bằng FFmpeg rồi đóng sao giả lập lên đúng chỗ.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { newScene } from '../lib/draft';
import { ffmpeg, starFreeImage } from '../lib/media';
import { renderTimeline } from '../lib/render';
import { removeStar, STAR_ROI } from '../lib/watermark';

const dir = mkdtempSync(path.join(tmpdir(), 'studio-star-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const S = STAR_ROI.size, FRAME = (S * S * 3) / 2;
const inStar = (x: number, y: number) => (Math.abs(x - 59.5) / 41) ** 0.64 + (Math.abs(y - 59.5) / 41) ** 0.64 < 1;

/** Nền vân chuyển động `speed` px mỗi khung hình; `alpha(t)` là độ đậm của sao ở khung t. */
function clip(speed: number, alpha: (t: number) => number, frames = 20) {
  const clean = new Uint8Array(FRAME * frames).fill(120);
  const starred = clean.slice();
  for (let t = 0; t < frames; t++) for (let i = 0; i < S * S; i++) {
    const x = i % S, y = Math.floor(i / S), at = t * FRAME + i;
    clean[at] = Math.round(100 + 25 * Math.sin((x + y / 2 + t * speed) / 6));
    starred[at] = inStar(x, y) ? Math.round(clean[at] * (1 - alpha(t)) + 235 * alpha(t)) : clean[at];
  }
  return { clean, starred };
}
/** Sai số trung bình của kênh sáng trong vùng sao ở khung t. */
function starError(a: Uint8Array, b: Uint8Array, t: number) {
  let sum = 0, n = 0;
  for (let i = 0; i < S * S; i++) if (inStar(i % S, Math.floor(i / S))) { sum += Math.abs(a[t * FRAME + i] - b[t * FRAME + i]); n++; }
  return sum / n;
}

test('gỡ sao trên nền chuyển động', async () => {
  const { clean, starred } = clip(3, () => 0.295);
  expect(starError(starred, clean, 5)).toBeGreaterThan(30);
  expect(await removeStar(starred)).toBe(true);
  for (const t of [0, 10, 19]) expect(starError(starred, clean, t)).toBeLessThan(3);
});

test('sao dính sẵn trong ảnh khung đầu: mượn vân nền từ khung hình sạch hơn', async () => {
  const { clean, starred } = clip(0, (t) => (t < 8 ? 0.97 : 0.295));
  expect(await removeStar(starred)).toBe(true);
  for (const t of [0, 4, 15]) expect(starError(starred, clean, t)).toBeLessThan(4);
});

test('sàn rung nhẹ, sao đậm nhạt thất thường: vùng vá rung theo sàn, không nhảy sáng tối', async () => {
  const frames = 30, clean = new Uint8Array(FRAME * frames).fill(120), starred = clean.slice();
  for (let t = 0; t < frames; t++) for (let i = 0; i < S * S; i++) {
    const x = i % S, y = Math.floor(i / S) + 1.2 * Math.sin(t * 2.1), at = t * FRAME + i;
    const alpha = t < 6 || t > 24 ? 0.65 : 0.295;
    clean[at] = Math.round(120 + 18 * Math.sin((x + y * 2) / 3) + 8 * Math.sin((x - y) / 9));
    starred[at] = inStar(x, Math.floor(i / S)) ? Math.round(clean[at] * (1 - alpha) + 235 * alpha) : clean[at];
  }
  expect(await removeStar(starred)).toBe(true);
  for (let t = 0; t < frames; t++) expect(starError(starred, clean, t)).toBeLessThan(3);
});

test('clip không có sao thì giữ nguyên từng byte', async () => {
  const { clean } = clip(3, () => 0);
  const copy = clean.slice();
  expect(await removeStar(copy)).toBe(false);
  expect(copy).toEqual(clean);
});

test('xuất video: sao biến mất, phần còn lại của khung hình không đổi', async () => {
  const f = (name: string) => path.join(dir, name);
  const mask = Buffer.from(Array.from({ length: S * S }, (_, i) => (inStar(i % S, Math.floor(i / S)) ? 75 : 0)));
  writeFileSync(f('mask.gray'), mask);
  const bg = "color=black:s=1080x1920:r=30,format=yuv420p,trim=end_frame=1,geq=lum='60+X/20+Y/40':cb=120:cr=135,loop=-1:1,setpts=N/30/TB";
  const enc = ['-c:v', 'libx264', '-crf', '8', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-t', '1'];
  await Promise.all([
    ffmpeg(['-f', 'lavfi', '-i', bg, ...enc, f('clean.mp4')]),
    ffmpeg(['-f', 'lavfi', '-i', bg, '-f', 'rawvideo', '-pixel_format', 'gray', '-video_size', `${S}x${S}`, '-i', f('mask.gray'),
      '-f', 'lavfi', '-i', `color=white:s=${S}x${S}:r=30`, '-filter_complex',
      `[1:v]loop=-1:1,setpts=N/30/TB[m];[2:v][m]alphamerge[s];[0:v][s]overlay=${STAR_ROI.x}:${STAR_ROI.y}`, ...enc, f('starred.mp4')]),
  ]);
  const frame = async (name: string) => {
    const info = { id: name, kind: 'video' as const, path: name, thumbPath: null, width: 1080, height: 1920, durationMs: 1000 };
    const scene = { ...newScene(info, 0, 1), durationFrames: 30, videoZoom: 'none' as const };
    await renderTimeline({ draft: { scenes: [scene], music: null }, files: new Map([[name, { kind: 'video', file: f(name), durationMs: 1000 }]]) }, f(`out-${name}`), f(`job-${name}`));
    await ffmpeg(['-ss', '0.5', '-i', f(`out-${name}`), '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo', f(`${name}.gray`)]);
    return readFileSync(f(`${name}.gray`));
  };
  const [a, b] = await Promise.all([frame('clean.mp4'), frame('starred.mp4')]);
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
  expect(max).toBeLessThan(12); // còn sao thì lệch > 35
}, 60_000);

test('tải ảnh Flow về: sao biến mất, ngoài vùng sao giữ nguyên từng điểm; ảnh không có sao trả về chính nó', async () => {
  const f = (name: string) => path.join(dir, name), k = 17 / 12, n = S * k; // cỡ ảnh Flow thật: 1530×2720
  const bg = "color=black:s=1530x2720,format=gbrp,geq=r='90+X/20+20*sin(X/5+Y/3)':g='80+Y/40':b='70'";
  writeFileSync(f('m.gray'), Buffer.from(Array.from({ length: n * n }, (_, i) => (inStar(((i % n) + 0.5) / k - 0.5, (Math.floor(i / n) + 0.5) / k - 0.5) ? 75 : 0))));
  mkdirSync(f('a')); mkdirSync(f('b'));
  await Promise.all([
    ffmpeg(['-f', 'lavfi', '-i', bg, '-frames:v', '1', '-pix_fmt', 'rgb24', f('a/original.png')]),
    ffmpeg(['-f', 'lavfi', '-i', bg, '-f', 'rawvideo', '-pixel_format', 'gray', '-video_size', `${n}x${n}`, '-i', f('m.gray'),
      '-f', 'lavfi', '-i', `color=white:s=${n}x${n},format=gbrap`, '-filter_complex',
      `[2:v][1:v]alphamerge,format=gbrap[s];[0:v][s]overlay=${840 * k}:${1680 * k}:format=gbrp`, '-frames:v', '1', '-pix_fmt', 'rgb24', f('b/original.png')]),
  ]);
  expect(await starFreeImage(f('a/original.png'))).toBe(f('a/original.png'));
  const out = await starFreeImage(f('b/original.png'));
  expect(out).toBe(f('b/nostar.png'));
  const raw = async (file: string, to: string) => { await ffmpeg(['-i', file, '-pix_fmt', 'rgb24', '-f', 'rawvideo', f(to)]); return readFileSync(f(to)); };
  const [clean, fixed, starred] = await Promise.all([raw(f('a/original.png'), 'c.rgb'), raw(out, 'f.rgb'), raw(f('b/original.png'), 's.rgb')]);
  let outside = 0, inside = 0, before = 0;
  for (let i = 0; i < clean.length; i++) {
    const px = Math.floor(i / 3), x = px % 1530, y = Math.floor(px / 1530), d = Math.abs(clean[i] - fixed[i]);
    if (x < 840 * k || x >= 840 * k + n || y < 1680 * k || y >= 1680 * k + n) outside = Math.max(outside, d);
    else { inside = Math.max(inside, d); before = Math.max(before, Math.abs(clean[i] - starred[i])); }
  }
  expect(outside).toBe(0);
  expect(before).toBeGreaterThan(40);
  expect(inside).toBeLessThan(20);
}, 30_000);
