// Dựng MP4 từ bản nháp. Cách làm chuyển động và chữ đã đo ở S0 (ADR-016).
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR, type Asset, asset as getAsset, render as getRender, updateRender, video as getVideo } from './db';
import { type Draft, DraftSchema, FPS, type Fit, highlightColorFor, isFixedTiming, type Motion, type Scene, type Style, type TextClip, type TextStyle, totalFrames, type VideoZoom } from './draft';
import { ffmpeg, probe, UserError } from './media';
import { canRenderColorTextPng, hasEmojiOrIcon, renderTextPngs } from './text-png';
import { removeStar, STAR_ROI } from './watermark';

const W = 1080, H = 1920;
const FONTS_DIR = path.join(process.cwd(), 'assets', 'fonts');
const FONT_NAME = 'Be Vietnam Pro';
const BT709_FLAGS = ['-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709', '-color_range', 'tv'] as const;

/**
 * Ba mức mã hóa H.264 tối ưu cho TikTok / Facebook Reels / Shorts:
 * - lossless: tệp cảnh tạm trước bước xfade (0 hao hụt, nhanh gấp ~3 lần, xóa ngay sau khi nối).
 * - master: video nền sạch (chưa in chữ) khi cần mở lại màn Edit để chỉnh chữ mà không bị suy giảm chất lượng.
 * - delivery: bản xuất cuối đăng nền tảng — chuẩn màu BT.709, keyframe mỗi 2s (-g 60), giới hạn đỉnh 10 Mbps (VBV),
 *   deblock -1,-1 giữ sắc nét vải vóc/tóc/chữ khi server TikTok & Reels nén lại.
 */
const LOSSLESS_TEMP_VIDEO_FLAGS = [
  '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '0',
  '-pix_fmt', 'yuv420p', ...BT709_FLAGS,
] as const;

const MASTER_VIDEO_FLAGS = [
  '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.1', '-preset', 'medium',
  '-crf', '12', '-g', '60', '-keyint_min', '30',
  '-pix_fmt', 'yuv420p', ...BT709_FLAGS,
] as const;

export const DELIVERY_VIDEO_FLAGS = [
  '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.1', '-preset', 'medium',
  '-crf', '15', '-maxrate', '10M', '-bufsize', '15M',
  '-g', '60', '-keyint_min', '30',
  '-x264-params', 'aq-mode=2:aq-strength=0.9:deblock=-1,-1',
  '-pix_fmt', 'yuv420p', ...BT709_FLAGS,
] as const;

export type EncodeMode = 'lossless' | 'master' | 'delivery';
const videoFlagsFor = (mode: EncodeMode) =>
  mode === 'lossless' ? LOSSLESS_TEMP_VIDEO_FLAGS : mode === 'master' ? MASTER_VIDEO_FLAGS : DELIVERY_VIDEO_FLAGS;

/** `#RRGGBB` → `&HBBGGRR&` dùng cho thẻ `\\c` trong ASS. */
function hexToAssInline(hex: string) {
  const h = hex.replace(/^#/, '').toUpperCase();
  return `&H${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}&`;
}

/** `#RRGGBB` → `&HAABBGGRR` dùng cho Style trong ASS (AA = 00 là đục hoàn toàn). */
function hexToAssStyle(hex: string, alpha = '00') {
  const h = hex.replace(/^#/, '').toUpperCase();
  return `&H${alpha}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`;
}

/** Chữ người dùng gõ → dòng ASS: chuẩn hóa NFC (S0: chuỗi NFD hiện sai dấu), bỏ ký tự điều khiển của ASS, *từ* đổi sang màu nổi bật. */
export function assText(text: string, baseHex = '#FFFFFF', highlightHex = '#FFE500') {
  const base = hexToAssInline(baseHex), hi = hexToAssInline(highlightHex);
  return text.normalize('NFC').trim().replace(/\\/g, '/').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\r?\n/g, '\\N')
    .replace(/\*([^*]+)\*/g, `{\\c${hi}}$1{\\c${base}}`);
}

const assTimestamp = (sec: number) => {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = (s % 60).toFixed(2).padStart(5, '0');
  return `${h}:${String(m).padStart(2, '0')}:${rem}`;
};

function assStyleAndEvent(name: string, layer: number, text: string, startSec: number, endSec: number, style: TextStyle) {
  const cx = Math.round(style.x * W);
  const cy = Math.round(style.y * H);
  const boxW = Math.round(style.maxWidth * W);
  const an = style.align === 'left' ? 4 : style.align === 'right' ? 6 : 5;
  const posX = style.align === 'left' ? Math.round(cx - boxW / 2) : style.align === 'right' ? Math.round(cx + boxW / 2) : cx;
  // Tính lề sao cho vùng ngắt dòng của libass (W - marginL - marginR) luôn đúng bằng boxW ở mọi vị trí và kiểu căn lề.
  const marginL = Math.max(0, Math.min(W - boxW, Math.round(cx - boxW / 2)));
  const marginR = Math.max(0, W - marginL - boxW);

  const primary = hexToAssStyle(style.color);
  const bold = style.bold ? -1 : 0;
  let borderStyle = 1;
  let outlineColour = '&H00000000';
  let backColour = '&H99000000';
  let outline = Math.max(4, Math.round(style.size * 0.085));
  let shadow = Math.max(2, Math.round(style.size * 0.04));

  if (style.preset === 'none') {
    borderStyle = 1;
    outlineColour = '&H00000000';
    backColour = '&H00000000';
    outline = 0;
    shadow = 0;
  } else if (style.preset === 'box_dark') {
    borderStyle = 3;
    outlineColour = '&H00181818';
    backColour = '&H00000000';
    outline = Math.max(8, Math.round(style.size * 0.14));
    shadow = 0;
  } else if (style.preset === 'box_light') {
    borderStyle = 3;
    outlineColour = '&H00FFFFFF';
    backColour = '&H00000000';
    outline = Math.max(8, Math.round(style.size * 0.14));
    shadow = 0;
  } else if (style.preset === 'box_yellow') {
    borderStyle = 3;
    outlineColour = hexToAssStyle('#FFE500');
    backColour = '&H00000000';
    outline = Math.max(8, Math.round(style.size * 0.14));
    shadow = 0;
  } else if (style.preset === 'shadow') {
    borderStyle = 1;
    outlineColour = '&H00000000';
    backColour = '&H66000000';
    outline = 0;
    shadow = Math.max(3, Math.round(style.size * 0.055));
  }

  const rotateTag = style.rotate !== 0 ? `\\org(${cx},${cy})\\frz${(-style.rotate).toFixed(1)}` : '';
  const tags = `{\\an${an}\\pos(${posX},${cy})${rotateTag}}`;
  const hiHex = highlightColorFor(style);

  return {
    styleLine: `Style: ${name},${FONT_NAME},${style.size},${primary},${outlineColour},${backColour},${bold},${borderStyle},${outline},${shadow},${an},${marginL},${marginR},40`,
    dialogueLine: `Dialogue: ${layer},${assTimestamp(startSec)},${assTimestamp(endSec)},${name},${tags}${assText(text, style.color, hiHex)}`,
  };
}

/** Tạo tệp ASS cho nhiều lớp chữ trên timeline theo từng frame (30 FPS). */
export function buildTimelineAss(clips: TextClip[]): string {
  const valid = clips.filter((c) => c.text.trim().length > 0 && c.endFrame > c.startFrame);
  const entries = valid.map((c, i) => assStyleAndEvent(`T${i}`, i, c.text, c.startFrame / FPS, c.endFrame / FPS, c.style));
  return [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV',
    ...(entries.length ? entries.map((e) => e.styleLine) : [`Style: Default,${FONT_NAME},72,&H00FFFFFF,&H00000000,&H80000000,-1,1,5,0,5,60,60,40`]),
    '',
    '[Events]', 'Format: Layer, Start, End, Style, Text',
    ...entries.map((e) => e.dialogueLine),
  ].join('\n');
}

/** Dán các lớp chữ timeline lên video gốc trong một lượt FFmpeg nhanh (giữ nguyên âm thanh). */
export async function burnTextOnVideo(baseMp4: string, clips: TextClip[], outMp4: string, jobDir: string) {
  const active = clips.filter((c) => c.text.trim().length > 0 && c.endFrame > c.startFrame);
  if (!active.length) throw new UserError('Chưa có lớp chữ nào để ghép.');
  mkdirSync(jobDir, { recursive: true });
  mkdirSync(path.dirname(outMp4), { recursive: true });
  try {
    const useColorPng = canRenderColorTextPng();
    const pngClips = useColorPng ? active.filter((c) => hasEmojiOrIcon(c.text)) : [];
    const assClips = useColorPng ? active.filter((c) => !hasEmojiOrIcon(c.text)) : active;

    let args: string[];
    if (pngClips.length === 0) {
      writeFileSync(path.join(jobDir, 'timeline.ass'), buildTimelineAss(active));
      const fonts = path.relative(jobDir, FONTS_DIR).split(path.sep).join('/');
      if (!/^[\w./-]+$/.test(fonts)) throw new Error(`Đường dẫn font không dùng được trong FFmpeg: ${fonts}`);
      args = [
        '-i', baseMp4,
        '-vf', `scale=out_color_matrix=bt709:out_range=tv,ass=timeline.ass:fontsdir=${fonts},format=yuv420p`,
        ...DELIVERY_VIDEO_FLAGS,
        '-c:a', 'copy', '-movflags', '+faststart', outMp4,
      ];
    } else {
      const pngPaths = await renderTextPngs(pngClips, FONTS_DIR, jobDir, { width: W, height: H });
      const inputs = ['-i', baseMp4, ...pngPaths.flatMap((p) => ['-i', p])];
      const steps: string[] = ['[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[vbase]'];
      let cur = 'vbase';
      if (assClips.length > 0) {
        writeFileSync(path.join(jobDir, 'timeline.ass'), buildTimelineAss(assClips));
        const fonts = path.relative(jobDir, FONTS_DIR).split(path.sep).join('/');
        if (!/^[\w./-]+$/.test(fonts)) throw new Error(`Đường dẫn font không dùng được trong FFmpeg: ${fonts}`);
        steps.push(`[${cur}]ass=timeline.ass:fontsdir=${fonts}[vass]`);
        cur = 'vass';
      }
      pngClips.forEach((c, i) => {
        const pngLabel = `vp${i}`;
        const next = `vo${i}`;
        steps.push(`[${i + 1}:v]scale=out_color_matrix=bt709:out_range=tv,format=yuva420p[${pngLabel}]`);
        steps.push(`[${cur}][${pngLabel}]overlay=0:0:eof_action=repeat:enable='gte(n,${c.startFrame})*lt(n,${c.endFrame})'[${next}]`);
        cur = next;
      });
      steps.push(`[${cur}]format=yuv420p[vout]`);
      args = [
        ...inputs,
        '-filter_complex', steps.join(';'),
        '-map', '[vout]', '-map', '0:a?',
        ...DELIVERY_VIDEO_FLAGS,
        '-c:a', 'copy', '-movflags', '+faststart', outMp4,
      ];
    }
    await ffmpeg(args, { cwd: jobDir });
    const info = await probe(outMp4);
    const v = info.streams.find((s) => s.codec_type === 'video');
    if (v?.codec_name !== 'h264' || v.width !== W || v.height !== H) {
      throw new Error('Video ghép chữ xuất ra không đạt chuẩn 1080×1920 H.264.');
    }
  } catch (e) {
    rmSync(outMp4, { force: true });
    throw e;
  } finally {
    rmSync(jobDir, { recursive: true, force: true });
  }
}

/**
 * Khử nhiễu nhẹ rồi làm nét (chỉ kênh sáng, không viền màu) trên video chưa in chữ, để chữ không bị viền quầng.
 * Mức này đã so trên clip Flow thật: mạnh hơn thì mảng tường phẳng lộ vân lưới.
 */
export async function enhanceVideo(src: string, out: string, hooks: Pick<Hooks, 'onSpawn' | 'master'> = {}) {
  try {
    await ffmpeg(['-i', src, '-map', '0:v:0', '-map', '0:a?',
      '-vf', 'hqdn3d=1.5:1.5:4:4,cas=0.6:planes=1,unsharp=5:5:0.4:5:5:0,format=yuv420p',
      ...videoFlagsFor(hooks.master ? 'master' : 'delivery'), '-c:a', 'copy', '-movflags', '+faststart', out], { onSpawn: hooks.onSpawn });
  } catch (e) {
    rmSync(out, { force: true });
    throw e;
  }
}

/** Đường dẫn tương đối tới video gốc chưa in chữ của một lần xuất. */
export function cleanBaseRelPath(videoId: string, renderId: string, fallbackOutput?: string | null): string {
  const clean = `renders/${videoId}/${renderId}.mp4`;
  if (existsSync(path.join(DATA_DIR, clean))) return clean;
  return fallbackOutput ?? clean;
}

/** Xóa các bản MP4 ghép chữ cũ của cùng một renderId để không rác ổ đĩa (giữ lại video gốc và bản mới nhất). */
export function cleanOldEditedMp4s(videoId: string, renderId: string, keepFileName?: string) {
  const dir = path.join(DATA_DIR, 'renders', videoId);
  if (!existsSync(dir)) return;
  const prefix = `${renderId}-edit-`;
  for (const name of readdirSync(dir)) {
    if (name.startsWith(prefix) && name.endsWith('.mp4') && name !== keepFileName) {
      rmSync(path.join(dir, name), { force: true });
    }
  }
}

// Z = độ phóng, FX/FY = mép trái/trên của khung nhìn (tỉ lệ 0..1), P = tiến độ 0..1.
function perspective(motion: Motion, frames: number) {
  const P = `(in/${Math.max(1, frames - 1)})`, s = 0.08;
  const Z = motion === 'zoom_in' ? `(1+${s}*${P})` : motion === 'zoom_out' ? `(${1 + s}-${s}*${P})` : `${1 + s}`;
  const mid = `((1-1/${Z})/2)`, fwd = `((1-1/${Z})*${P})`, back = `((1-1/${Z})*(1-${P}))`;
  const FX = motion === 'pan_right' ? fwd : motion === 'pan_left' ? back : mid;
  const FY = motion === 'pan_down' ? fwd : motion === 'pan_up' ? back : mid;
  const x0 = `W*${FX}`, x1 = `W*(${FX}+1/${Z})`, y0 = `H*${FY}`, y1 = `H*(${FY}+1/${Z})`;
  return `perspective=x0='${x0}':y0='${y0}':x1='${x1}':y1='${y0}':x2='${x0}':y2='${y1}':x3='${x1}':y3='${y1}'` +
    ':sense=source:eval=frame:interpolation=cubic';
}

export type ResolvedVideoZoom = Exclude<VideoZoom, 'auto'>;

/**
 * Chọn kiểu zoom hậu kỳ (kiểu CapCut) cho clip video:
 * - 'looks': Hook zoom vào nén đà → các look đập phách + xen kẽ zoom vào / zoom ra.
 * - 'showcase': Hook zoom vào nén đà → các cảnh 4,5–6s đập phách + zoom vào/ra nhịp thở.
 * - Các kiểu khác: 'none' trừ khi người dùng chọn thủ công trên từng cảnh.
 */
export function resolveVideoZoom(scene: Scene, index: number, style?: Style): ResolvedVideoZoom {
  const mode = scene.videoZoom ?? 'auto';
  if (mode !== 'auto') return mode;
  if (!style || !isFixedTiming(style) || scene.mediaSource === 'real_photo') return 'none';
  if (scene.purpose === 'hook') return 'hook_buildup';
  if (scene.purpose === 'content') {
    if (style === 'showcase') return 'breathe';
    return index % 2 === 1 ? 'zoom_in' : 'zoom_out';
  }
  return 'none';
}

/**
 * Thời lượng chuyển cảnh giữa các cảnh: luôn dùng Hard Cut `0s` sắc lẹm (kết hợp `punch` zoom đầu cảnh),
 * triệt tiêu hoàn toàn lỗi bóng ma 2 khung hình mờ chồng lên nhau khi chuyển tư thế hay đổi đồ.
 */
export function transitionSec(_prev: Scene, _next: Scene, _style?: Style): number {
  void _prev;
  void _next;
  void _style;
  return 0;
}

/**
 * Tạo bộ lọc FFmpeg perspective 1 lượt cho hiệu ứng zoom ra/vào hậu kỳ trên clip video.
 * - Neo tâm dọc ở y = 0.42 (hơi cao hơn giữa khung) để khi phóng nhẹ không cắt mất đỉnh đầu hay đè chữ Hook.
 * - Hỗ trợ Matched Cross-Zoom: khi `tailZoom` bật, đuôi cảnh trước đẩy êm lên ~1.11x đúng lúc đầu cảnh sau
 *   bắt tại ~1.11x rồi kéo ra mượt, triệt tiêu cảm giác giật zoom giữa Cảnh 2 → Cảnh 3.
 */
export function videoZoomFilter(
  mode: ResolvedVideoZoom,
  frames: number,
  opts: { punch?: boolean; tailZoom?: boolean; entryFrames?: number; tailFrames?: number } = {},
): string | null {
  if (mode === 'none' || frames <= 8) return null;
  const maxIdx = Math.max(1, frames - 1);
  const P = `(in/${maxIdx})`;
  const punchFrames = Math.min(opts.entryFrames ?? 8, Math.max(2, frames - 2));
  const punchTerm = (strength: number) => `(${strength}*lt(in,${punchFrames})*(1-in/${punchFrames})*(1-in/${punchFrames}))`;
  const withPunch = opts.punch ?? true;
  const tailSpan = Math.min(opts.tailFrames ?? 10, Math.max(2, Math.floor(frames / 3)));
  const tailStart = Math.max(1, maxIdx - tailSpan);
  const tailTerm = (strength: number) =>
    `(${strength}*gt(in,${tailStart})*pow((in-${tailStart})/${Math.max(1, maxIdx - tailStart)},2))`;

  let Z: string;
  let enable = '';
  if (mode === 'hook_buildup') {
    const kickSpan = Math.min(10, Math.max(2, Math.floor(frames / 3)));
    const kickStart = Math.max(1, maxIdx - kickSpan);
    // Phóng mượt 1.00x → 1.095x (cosine ease) rồi nén đà lên ~1.135x ở ~0,33s cuối khớp đúng cú cắt sang cảnh 2.
    Z = `(1+0.095*(0.5-0.5*cos(PI*${P}))+0.04*gt(in,${kickStart})*pow((in-${kickStart})/${Math.max(1, maxIdx - kickStart)},2))`;
  } else if (mode === 'zoom_in') {
    const tail = opts.tailZoom ? `+${tailTerm(0.055)}` : '';
    Z = `(1+${withPunch ? `${punchTerm(0.11)}+` : ''}0.105*${P}${tail})`;
  } else if (mode === 'zoom_out') {
    const tail = opts.tailZoom ? `+${tailTerm(0.11)}` : '';
    Z = `(1+0.105*(1-${P})${withPunch ? `+${punchTerm(0.055)}` : ''}${tail})`;
  } else if (mode === 'breathe') {
    // Phóng mượt 1.00x → 1.11x ở giữa cảnh rồi thu về 1.00x; nếu có cảnh tiếp theo, đẩy êm lên ~1.11x ở đuôi.
    const tail = opts.tailZoom ? `+${tailTerm(0.11)}` : '';
    Z = `(1+${withPunch ? `${punchTerm(0.11)}+` : ''}0.11*(0.5-0.5*cos(2*PI*${P}))${tail})`;
  } else {
    Z = `(1+${punchTerm(0.09)})`;
    enable = `:enable='lt(n\\,${punchFrames})'`;
  }

  const MX = `((1-1/${Z})*0.5)`;
  const MY = `((1-1/${Z})*0.39)`;
  const x0 = `W*${MX}`, x1 = `W*(${MX}+1/${Z})`, y0 = `H*${MY}`, y1 = `H*(${MY}+1/${Z})`;
  return `perspective=x0='${x0}':y0='${y0}':x1='${x1}':y1='${y0}':x2='${x0}':y2='${y1}':x3='${x1}':y3='${y1}'` +
    `:sense=source:eval=frame:interpolation=cubic${enable}`;
}

/**
 * Clip tạo bằng Frames to Video từ ảnh tĩnh luôn có ~0,6–0,8s đầu nhân vật hơi khựng để lấy đà chuyển động (warm-up lag).
 * Với kiểu đổi đồ/showcase và mọi cảnh có prompt video (clip Flow), khi clip dài dư so với cảnh, tự cắt bỏ tối đa 0,5–0,80s đầu
 * để khung hình 0 của mỗi cảnh vào thẳng giữa đà chuyển động vật lý tự nhiên nhất.
 */
export function midGrooveSkipSec(scene: Scene, clipSec: number, fixed: boolean, extraSec = 0): number {
  if (!fixed && !scene.videoPrompt.trim()) return 0;
  const sec = scene.durationFrames / FPS + extraSec;
  if (!(clipSec > sec + 0.05)) return 0;
  const ideal = scene.purpose === 'hook' ? 0.8 : scene.purpose === 'content' ? 0.75 : 0.5;
  return Math.round(Math.min(ideal, clipSec - sec - 0.02) * 1000) / 1000;
}

/** Đưa nguồn về khung w×h chuẩn màu BT.709: lấp đầy (cắt mép) hoặc giữ trọn trên nền mờ của chính nó. */
function fit(mode: Fit, w: number, h: number) {
  const cover = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos:out_color_matrix=bt709:out_range=tv,crop=${w}:${h}`;
  return mode === 'cover' ? cover
    : `split[bg0][fg0];[bg0]${cover},boxblur=40:2,eq=brightness=-0.08[bg];` +
      `[fg0]scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos:out_color_matrix=bt709:out_range=tv[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`;
}

/** Tính sẵn ô hình đã gỡ ngôi sao Google Flow để đè lên clip lúc dựng cảnh (không nén thêm lần nào). Không có sao thì trả về undefined. */
async function starPatch(file: string, i: number, opts: { cwd: string; onSpawn?: Hooks['onSpawn'] }): Promise<string | undefined> {
  const v = (await probe(file)).streams.find((s) => s.codec_type === 'video');
  if (v?.width !== STAR_ROI.width || v.height !== STAR_ROI.height) return undefined;
  const name = `star${i}.yuv`, { x, y, size } = STAR_ROI;
  await ffmpeg(['-i', file, '-map', '0:v:0', '-vf', `fps=${FPS},crop=${size}:${size}:${x}:${y}`, '-pix_fmt', 'yuv420p', '-f', 'rawvideo', name], opts);
  const roi = readFileSync(path.join(opts.cwd, name));
  if (!(await removeStar(roi))) return undefined;
  writeFileSync(path.join(opts.cwd, name), roi);
  return name;
}

/** Lệnh FFmpeg dựng một cảnh thành clip H.264 1080×1920 không tiếng (chưa in chữ để chỉnh chữ hậu kỳ ở màn Edit). */
export function sceneArgs(
  scene: Scene,
  a: { kind: string; file: string },
  i: number,
  opts: {
    skipSec?: number; punch?: boolean; videoZoom?: ResolvedVideoZoom; extraFrames?: number;
    tailZoom?: boolean; entryFrames?: number; tailFrames?: number; encodeMode?: EncodeMode; starPatch?: string;
  } = {},
) {
  const frames = scene.durationFrames + (opts.extraFrames ?? 0), sec = frames / FPS;
  const skip = opts.skipSec ?? 0;
  const chain: string[] = [];
  let input: string[];
  if (a.kind === 'video') {
    input = ['-i', a.file];
    if (opts.starPatch) {
      const { x, y, size } = STAR_ROI;
      input.push('-f', 'rawvideo', '-pixel_format', 'yuv420p', '-video_size', `${size}x${size}`, '-framerate', String(FPS), '-i', opts.starPatch);
      chain.push(`fps=${FPS}[clip];[clip][1:v]overlay=${x}:${y}:format=yuv420`);
    }
    if (skip > 0) chain.push(`trim=start=${skip}`, 'setpts=PTS-STARTPTS');
    // Clip ngắn hơn cảnh thì giữ khung hình cuối.
    chain.push(fit(scene.fit, W, H), 'fps=30', `tpad=stop_mode=clone:stop_duration=${sec}`);
    const zoomMode: ResolvedVideoZoom = opts.videoZoom ?? (opts.punch ? 'punch_only' : 'none');
    const zoomExpr = videoZoomFilter(zoomMode, frames, {
      punch: opts.punch ?? i > 0,
      tailZoom: opts.tailZoom,
      entryFrames: opts.entryFrames,
      tailFrames: opts.tailFrames,
    });
    // Bù lại đúng phần mềm nhẹ do phép nội suy cubic của perspective (chỉ kênh sáng luma, không tạo viền màu).
    if (zoomExpr) chain.push(zoomExpr, 'unsharp=3:3:0.35:3:3:0.0');
  } else {
    input = ['-framerate', String(FPS), '-i', a.file];
    // Phóng ảnh về 1350×2400 một lần, lặp khung hình, rồi mới chuyển động: nhanh hơn xử lý ảnh gốc ở mọi frame.
    chain.push(fit(scene.fit, 1350, 2400), `loop=loop=${frames - 1}:size=1`, `setpts=N/(${FPS}*TB)`);
    if (scene.motion !== 'none') chain.push(perspective(scene.motion, frames));
    chain.push(`scale=${W}:${H}:flags=lanczos:out_color_matrix=bt709:out_range=tv`);
  }
  // Không mờ dần từ/về màn đen: khung hình đầu phải có hình ngay, và video tự lặp lại không bị khựng.
  chain.push('format=yuv420p');
  return [...input, '-filter_complex', `[0:v]${chain.join(',')}[v]`, '-map', '[v]', '-frames:v', String(frames),
    '-r', String(FPS), '-an', ...videoFlagsFor(opts.encodeMode ?? 'delivery'), `s${i}.mp4`];
}

export type RenderFile = { kind: string; file: string; durationMs?: number | null };
export type RenderInput = { draft: Pick<Draft, 'scenes' | 'music'> & { style?: Style }; files: Map<string, RenderFile> };
type Hooks = { onProgress?: (pct: number) => void; onSpawn?: (p: ChildProcess) => void; master?: boolean };

/** Dựng cả video vào `out`. Dọn `jobDir` khi xong. Ném lỗi nếu đầu ra không đạt kiểm tra ffprobe. */
export async function renderTimeline({ draft, files }: RenderInput, out: string, jobDir: string, hooks: Hooks = {}) {
  const { scenes, music } = draft;
  const fixed = !!draft.style && isFixedTiming(draft.style);
  if (!scenes.length) throw new UserError('Video chưa có cảnh nào.');
  mkdirSync(jobDir, { recursive: true });
  mkdirSync(path.dirname(out), { recursive: true });
  const opts = { cwd: jobDir, onSpawn: hooks.onSpawn };
  const finalMode: EncodeMode = hooks.master ? 'master' : 'delivery';
  try {
    const transitions = scenes.slice(0, -1).map((s, i) => transitionSec(s, scenes[i + 1], draft.style));
    const hasTransitions = transitions.some((t) => t > 0);
    const transFrames = transitions.map((t) => Math.round(t * FPS));
    const sceneMode: EncodeMode = hasTransitions ? 'lossless' : finalMode;

    for (const [i, s] of scenes.entries()) {
      const f = files.get(s.assetId!)!;
      const extraFrames = transFrames[i] ?? 0;
      const prevTransFrames = i > 0 ? (transFrames[i - 1] ?? 0) : 0;
      let skipSec = 0;
      if (f.kind === 'video') {
        const clipSec = f.durationMs != null ? f.durationMs / 1000 : Number((await probe(f.file)).format.duration) || 0;
        skipSec = midGrooveSkipSec(s, clipSec, fixed, extraFrames / FPS);
      }
      const videoZoom = resolveVideoZoom(s, i, draft.style);
      const punch = i > 0 && s.purpose !== 'hook' && s.mediaSource !== 'real_photo';
      const tailZoom = extraFrames > 0 && s.purpose !== 'hook' && s.mediaSource !== 'real_photo';
      await ffmpeg(sceneArgs(s, f, i, {
        skipSec,
        punch,
        videoZoom,
        extraFrames,
        tailZoom,
        entryFrames: Math.max(7, prevTransFrames + 4),
        tailFrames: Math.max(8, extraFrames + 5),
        encodeMode: sceneMode,
        starPatch: f.kind === 'video' ? await starPatch(f.file, i, opts) : undefined,
      }), opts);
      hooks.onProgress?.(Math.round(((i + 1) / (scenes.length + 1)) * 100));
    }
    const sec = totalFrames(scenes) / FPS;
    const tail = ['-movflags', '+faststart', out];
    const musicFile = music ? files.get(music.assetId)?.file : undefined;
    const hasAudio = !!(music && musicFile);
    const musicFilter = (inputIdx: number) =>
      `[${inputIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${sec.toFixed(3)},asetpts=N/SR/TB,` +
      `loudnorm=I=-16:TP=-1.5:LRA=11,volume=${music!.volume},afade=t=in:d=0.5,afade=t=out:st=${Math.max(0, sec - 1.5).toFixed(3)}:d=1.5[a]`;

    if (!hasTransitions) {
      writeFileSync(path.join(jobDir, 'list.txt'), scenes.map((_, i) => `file 's${i}.mp4'`).join('\n'));
      const concat = ['-f', 'concat', '-safe', '0', '-i', 'list.txt'];
      if (!hasAudio) {
        await ffmpeg([...concat, '-c', 'copy', ...tail], opts);
      } else {
        await ffmpeg([
          ...concat, '-stream_loop', '-1', '-i', musicFile!,
          '-filter_complex', musicFilter(1),
          '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', String(sec), ...tail,
        ], opts);
      }
    } else {
      const inputs = scenes.flatMap((_, i) => ['-i', `s${i}.mp4`]);
      const steps: string[] = scenes.map((_, i) => `[${i}:v]fps=30,settb=1/30000[vs${i}]`);
      let cur = 'vs0';
      let offsetFrames = 0;
      for (let i = 0; i < scenes.length - 1; i++) {
        offsetFrames += scenes[i].durationFrames;
        const td = (transFrames[i] / FPS).toFixed(4);
        const off = (offsetFrames / FPS).toFixed(4);
        const next = `vx${i}`;
        if (transFrames[i] > 0) {
          steps.push(`[${cur}][vs${i + 1}]xfade=transition=fade:duration=${td}:offset=${off}[${next}]`);
        } else {
          steps.push(`[${cur}][vs${i + 1}]concat=n=2:v=1:a=0,fps=30,settb=1/30000[${next}]`);
        }
        cur = next;
      }
      steps.push(`[${cur}]format=yuv420p[vout]`);
      const videoOutArgs = [...videoFlagsFor(finalMode), '-r', String(FPS)];
      if (!hasAudio) {
        await ffmpeg([...inputs, '-filter_complex', steps.join(';'), '-map', '[vout]', '-an', ...videoOutArgs, '-t', String(sec), ...tail], opts);
      } else {
        steps.push(musicFilter(scenes.length));
        await ffmpeg([
          ...inputs, '-stream_loop', '-1', '-i', musicFile!,
          '-filter_complex', steps.join(';'),
          '-map', '[vout]', '-map', '[a]', ...videoOutArgs, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', String(sec), ...tail,
        ], opts);
      }
    }
    const info = await probe(out);
    const v = info.streams.find((s) => s.codec_type === 'video');
    const au = info.streams.find((s) => s.codec_type === 'audio');
    const ok = v?.codec_name === 'h264' && v.width === W && v.height === H && v.r_frame_rate === '30/1' &&
      Math.abs(Number(info.format.duration) - sec) < 0.15 && (hasAudio ? au?.codec_name === 'aac' : !au);
    if (!ok) throw new Error(`Video xuất ra không đạt kiểm tra: ${JSON.stringify({ v, au, d: info.format.duration })}`);
    hooks.onProgress?.(100);
  } catch (e) {
    rmSync(out, { force: true });
    throw e;
  } finally {
    rmSync(jobDir, { recursive: true, force: true });
  }
}

// ---- Hàng đợi: mỗi lần dựng một video, chạy trong tiến trình server. ----
// FFmpeg là tiến trình con nên không chặn giao diện; cần worker riêng thì tách ra sau.
type Queue = { chain: Promise<void>; current: { id: string; child?: ChildProcess; canceled: boolean } | null };
const g = globalThis as typeof globalThis & { __studioQueue?: Queue };
const q = (g.__studioQueue ??= { chain: Promise.resolve(), current: null });

export function enqueueRender(id: string) {
  q.chain = q.chain.then(() => runRender(id));
}

export function cancelRender(id: string) {
  const r = getRender(id);
  if (r?.status === 'queued') updateRender(id, { status: 'canceled' });
  if (q.current?.id === id) {
    q.current.canceled = true;
    q.current.child?.kill('SIGKILL');
  }
}

/** Kiểm tra tệp của bản nháp: phải thuộc đúng kênh và đúng loại. Trả về lời nhắn lỗi nếu có. */
export function resolveFiles(draft: Draft, projectId: string): { files: RenderInput['files'] } | { error: string } {
  const files: RenderInput['files'] = new Map();
  const empty = draft.scenes.flatMap((s, i) => (s.assetId ? [] : [i + 1]));
  if (empty.length) return { error: `Cảnh ${empty.join(', ')} chưa có clip. Hãy tạo ở Google Flow rồi thả vào.` };
  const need: [string, string[]][] = draft.scenes.map((s) => [s.assetId!, ['image', 'video']]);
  if (draft.music) need.push([draft.music.assetId, ['audio']]);
  for (const [id, kinds] of need) {
    const a: Asset | undefined = getAsset(id);
    if (!a || a.project_id !== projectId || !kinds.includes(a.kind))
      return { error: 'Có tệp trong video không còn dùng được. Hãy xóa cảnh đó rồi thêm lại.' };
    files.set(id, { kind: a.kind, file: path.join(DATA_DIR, a.path), durationMs: a.duration_ms });
  }
  return { files };
}

async function runRender(id: string) {
  const r = getRender(id);
  if (r?.status !== 'queued') return;
  const job = (q.current = { id, canceled: false } as NonNullable<Queue['current']>);
  updateRender(id, { status: 'processing', progress: 0 });
  const rel = `renders/${r.video_id}/${id}.mp4`;
  try {
    const draft = DraftSchema.parse(JSON.parse(r.timeline));
    const activeClips = draft.textClips.filter((c) => c.text.trim().length > 0 && c.endFrame > c.startFrame);
    const hooks: Hooks = {
      onProgress: (progress) => updateRender(id, { progress }),
      onSpawn: (child) => (job.child = child),
      master: activeClips.length > 0,
    };
    if (r.enhanced_from) {
      await enhanceVideo(path.join(DATA_DIR, `renders/${r.video_id}/${r.enhanced_from}.mp4`), path.join(DATA_DIR, rel), hooks);
    } else {
      const res = resolveFiles(draft, getVideo(r.video_id)!.project_id);
      if ('error' in res) throw new UserError(res.error);
      await renderTimeline({ draft, files: res.files }, path.join(DATA_DIR, rel), path.join(DATA_DIR, 'tmp', id), hooks);
    }
    let finalRel = rel;
    if (activeClips.length > 0) {
      const editedName = `${id}-edit-${Date.now()}.mp4`;
      finalRel = `renders/${r.video_id}/${editedName}`;
      await burnTextOnVideo(path.join(DATA_DIR, rel), activeClips, path.join(DATA_DIR, finalRel), path.join(DATA_DIR, 'tmp', `${id}-txt`));
    }
    updateRender(id, { status: 'done', progress: 100, output_path: finalRel });
  } catch (e) {
    if (job.canceled) updateRender(id, { status: 'canceled' });
    else updateRender(id, {
      status: 'failed',
      error: e instanceof UserError ? e.message : `Xuất video bị lỗi. Chi tiết kỹ thuật: ${(e as Error).message.slice(0, 1500)}`,
    });
  } finally {
    q.current = null;
  }
}
