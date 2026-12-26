// FFmpeg và ffprobe đóng kèm (ADR-012): không bao giờ đọc từ PATH.
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import ffmpegStatic from 'ffmpeg-static';
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { EXT_KIND } from './draft';
import { removeStarFromImage, STAR_ROI } from './watermark';

export const FFMPEG = ffmpegStatic as string;
export const FFPROBE = ffprobeInstaller.path;

/** Lỗi có lời nhắn hiển thị được cho người dùng. */
export class UserError extends Error {}

export function run(bin: string, args: string[], opts: { cwd?: string; onSpawn?: (p: ChildProcess) => void } = {}) {
  return new Promise<string>((resolve, reject) => {
    const p = spawn(bin, args, { cwd: opts.cwd });
    opts.onSpawn?.(p);
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err = (err + d).slice(-3000)));
    p.on('error', reject);
    p.on('close', (code, signal) =>
      code === 0 ? resolve(out) : reject(new Error(`${path.basename(bin)} ${signal ?? `exit ${code}`}: ${err.trim()}`)));
  });
}
export const ffmpeg = (args: string[], opts?: Parameters<typeof run>[2]) =>
  run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], opts);

type Stream = {
  codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string;
  profile?: string; level?: number;
  color_space?: string; color_transfer?: string; color_primaries?: string; color_range?: string;
  disposition?: { attached_pic?: number };
};
export type Probe = { streams: Stream[]; format: { duration?: string; format_name: string } };
export async function probe(file: string): Promise<Probe> {
  return JSON.parse(await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]));
}

/** Gắn chuẩn màu BT.709 đầy đủ (tránh thẻ màu lệch smpte170m/sRGB từ Google Flow làm TikTok/Reels nén lại nặng). */
const BT709_FLAGS = [
  '-colorspace', 'bt709',
  '-color_trc', 'bt709',
  '-color_primaries', 'bt709',
  '-color_range', 'tv',
] as const;

const IMAGE_CODECS = ['mjpeg', 'png', 'webp'];
const MAX_VIDEO_MS = 10 * 60 * 1000;

export type Imported = { kind: 'image' | 'video' | 'audio'; path: string; thumbPath: string | null; width: number; height: number; durationMs: number | null };

/**
 * Kiểm tra tệp đã tải lên `src` (nằm trong `dir`) bằng ffprobe và chuẩn bị để dựng video:
 * ảnh: tạo ảnh nhỏ; clip: chuyển về H.264 30 fps (giữ tệp gốc); nhạc: chỉ kiểm tra.
 * Trả về đường dẫn tương đối so với `dir`. Không đọc được thì ném UserError.
 */
export async function importFile(dir: string, src: string, fileName: string): Promise<Imported> {
  const kind = EXT_KIND[path.extname(src).slice(1).toLowerCase()];
  const bad = () => new UserError(`Không đọc được "${fileName}". Tệp có thể bị hỏng hoặc không đúng định dạng.`);
  let info: Probe;
  try { info = await probe(src); } catch { throw bad(); }
  const video = info.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const duration = Math.round(Number(info.format.duration ?? 0) * 1000);
  const rel = (f: string) => path.relative(dir, f).split(path.sep).join('/'); // lưu dạng "/" để dùng được trong URL

  if (kind === 'audio') {
    if (!info.streams.some((s) => s.codec_type === 'audio') || !(duration > 0)) throw bad();
    return { kind, path: rel(src), thumbPath: null, width: 0, height: 0, durationMs: duration };
  }
  if (!video) throw bad();
  if (kind === 'image' && !IMAGE_CODECS.includes(video.codec_name)) throw bad();
  if (kind === 'video' && !(duration > 0)) throw bad();
  if (kind === 'video' && duration > MAX_VIDEO_MS) throw new UserError(`"${fileName}" dài hơn 10 phút. Hãy cắt ngắn clip trước khi thêm.`);

  const thumb = path.join(path.dirname(src), 'thumb.jpg');
  let media = src;
  try {
    if (kind === 'video') {
      media = path.join(path.dirname(src), 'normalized.mp4');
      // Chuẩn hóa về master H.264 BT.709 (CRF 12, keyframe mỗi 1s) để tua/cắt mượt mà không hao hụt chi tiết khi dựng.
      await ffmpeg(['-i', src, '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', 'scale=1920:1920:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos:out_color_matrix=bt709:out_range=tv,fps=30,format=yuv420p',
        '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.1', '-preset', 'medium', '-crf', '12', '-g', '30',
        '-pix_fmt', 'yuv420p', ...BT709_FLAGS,
        '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', media]);
    }
    // FFmpeg tự xoay ảnh theo EXIF, nên kích thước ảnh nhỏ là kích thước đúng chiều.
    const at = kind === 'video' ? ['-ss', String(Math.min(1, duration / 2000))] : [];
    await ffmpeg([...at, '-i', media, '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '4', thumb]);
  } catch { throw bad(); }
  const t = (await probe(thumb)).streams[0];
  const v = kind === 'video' ? (await probe(media)).streams.find((s) => s.codec_type === 'video')! : video;
  let [width, height] = [v.width!, v.height!];
  if (width > height !== t.width! > t.height!) [width, height] = [height, width];
  return { kind, path: rel(media), thumbPath: rel(thumb), width, height, durationMs: kind === 'video' ? duration : null };
}

/**
 * Bản không có ngôi sao Google Flow của một ảnh dọc 9:16 (PNG không nén mất hình, nằm cạnh ảnh gốc, làm một lần).
 * Đưa ảnh có sao trở lại Flow thì sao dính luôn vào clip. Ảnh không có sao thì trả về chính nó.
 */
export async function starFreeImage(file: string): Promise<string> {
  const out = path.join(path.dirname(file), 'nostar.png');
  if (existsSync(out)) return out;
  const v = (await probe(file)).streams.find((s) => s.codec_type === 'video');
  if (!v?.width || !v.height || v.width * STAR_ROI.height !== v.height * STAR_ROI.width) return file;
  const k = v.width / STAR_ROI.width, n = Math.round(STAR_ROI.size * k), x = Math.round(STAR_ROI.x * k), y = Math.round(STAR_ROI.y * k);
  const tmp = `${out}.${crypto.randomUUID()}`, roi = `${tmp}.rgb`, png = `${tmp}.png`;
  try {
    await ffmpeg(['-i', file, '-frames:v', '1', '-vf', `format=gbrp,crop=${n}:${n}:${x}:${y}`, '-pix_fmt', 'gbrp', '-f', 'rawvideo', roi]);
    const rgb = readFileSync(roi);
    if (!removeStarFromImage(rgb, n)) return file;
    writeFileSync(roi, rgb);
    await ffmpeg(['-i', file, '-f', 'rawvideo', '-pixel_format', 'gbrp', '-video_size', `${n}x${n}`, '-i', roi,
      '-filter_complex', `[0:v]format=gbrp[bg];[bg][1:v]overlay=${x}:${y}:format=gbrp,format=rgb24`, '-frames:v', '1', png]);
    renameSync(png, out);
    return out;
  } finally {
    rmSync(roi, { force: true });
    rmSync(png, { force: true });
  }
}
