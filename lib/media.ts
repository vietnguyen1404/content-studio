// FFmpeg và ffprobe đóng kèm (ADR-012): không bao giờ đọc từ PATH.
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import ffmpegStatic from 'ffmpeg-static';
import { type ChildProcess, spawn } from 'node:child_process';
import path from 'node:path';
import { EXT_KIND } from './draft';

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

type Stream = { codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string; disposition?: { attached_pic?: number } };
export type Probe = { streams: Stream[]; format: { duration?: string; format_name: string } };
export async function probe(file: string): Promise<Probe> {
  return JSON.parse(await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]));
}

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
      // Chuẩn hóa ngay lúc thêm: giữ độ nét gần như gốc (CRF 14) để không hao hụt chi tiết khi dựng và ghép chữ.
      await ffmpeg(['-i', src, '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', 'scale=1920:1920:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,fps=30,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', media]);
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
