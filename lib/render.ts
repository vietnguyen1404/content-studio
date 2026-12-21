// Dựng MP4 từ bản nháp. Cách làm chuyển động và chữ đã đo ở S0 (ADR-016).
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR, type Asset, asset as getAsset, render as getRender, updateRender, video as getVideo } from './db';
import { type Draft, DraftSchema, FPS, type Fit, highlightColorFor, isFixedTiming, type Motion, type Scene, type Style, type TextClip, type TextStyle, totalFrames, type VideoZoom } from './draft';
import { ffmpeg, probe, UserError } from './media';
import { canRenderColorTextPng, hasEmojiOrIcon, renderTextPngs } from './text-png';

const W = 1080, H = 1920;
const FONTS_DIR = path.join(process.cwd(), 'assets', 'fonts');
const FONT_NAME = 'Be Vietnam Pro';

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
        '-vf', `ass=timeline.ass:fontsdir=${fonts},format=yuv420p`,
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '16',
        '-c:a', 'copy', '-movflags', '+faststart', outMp4,
      ];
    } else {
      const pngPaths = await renderTextPngs(pngClips, FONTS_DIR, jobDir, { width: W, height: H });
      const inputs = ['-i', baseMp4, ...pngPaths.flatMap((p) => ['-i', p])];
      const steps: string[] = [];
      let cur = '0:v';
      if (assClips.length > 0) {
        writeFileSync(path.join(jobDir, 'timeline.ass'), buildTimelineAss(assClips));
        const fonts = path.relative(jobDir, FONTS_DIR).split(path.sep).join('/');
        if (!/^[\w./-]+$/.test(fonts)) throw new Error(`Đường dẫn font không dùng được trong FFmpeg: ${fonts}`);
        steps.push(`[0:v]ass=timeline.ass:fontsdir=${fonts}[vass]`);
        cur = 'vass';
      }
      pngClips.forEach((c, i) => {
        const next = `vo${i}`;
        steps.push(`[${cur}][${i + 1}:v]overlay=0:0:eof_action=repeat:enable='gte(n,${c.startFrame})*lt(n,${c.endFrame})'[${next}]`);
        cur = next;
      });
      steps.push(`[${cur}]format=yuv420p[vout]`);
      args = [
        ...inputs,
        '-filter_complex', steps.join(';'),
        '-map', '[vout]', '-map', '0:a?',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '16',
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
 * Thời lượng chuyển cảnh mượt (giây) giữa cảnh `prev` và `next` cho kiểu đổi đồ/showcase:
 * - Hook → Look/Set (đổi đồ theo drop): 0,10s (3 frame) để giữ lực "bùng nổ" mà không bị khựng nền.
 * - Cảnh 2 → Cảnh 3 của showcase (cùng 1 bộ đồ, đổi tư thế): 0,24s (7 frame) kết hợp Cross-Zoom cho cực mượt, hết cảm giác jump-cut.
 * - Look → Look của looks: 0,12s (4 frame) nhịp nhanh mượt theo beat.
 */
export function transitionSec(prev: Scene, next: Scene, style?: Style): number {
  if (!style || !isFixedTiming(style)) return 0;
  let ideal = 0.12;
  if (prev.purpose === 'hook') ideal = 0.1;
  else if (style === 'showcase' && prev.purpose === 'content' && next.purpose === 'content') ideal = 0.24;
  else if (next.purpose === 'product') ideal = 0.16;
  const maxSafe = Math.min(prev.durationFrames, next.durationFrames) / FPS * 0.25;
  return Math.round(Math.min(ideal, maxSafe) * 1000) / 1000;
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
    // Phóng mượt 1.00x → 1.085x (cosine ease) rồi đẩy đà lên ~1.12x ở ~0,33s cuối khớp đúng đầu cảnh 2.
    Z = `(1+0.085*(0.5-0.5*cos(PI*${P}))+0.035*gt(in,${kickStart})*pow((in-${kickStart})/${Math.max(1, maxIdx - kickStart)},2))`;
  } else if (mode === 'zoom_in') {
    const tail = opts.tailZoom ? `+${tailTerm(0.055)}` : '';
    Z = `(1+${withPunch ? `${punchTerm(0.11)}+` : ''}0.06*${P}${tail})`;
  } else if (mode === 'zoom_out') {
    const tail = opts.tailZoom ? `+${tailTerm(0.11)}` : '';
    Z = `(1+0.06*(1-${P})${withPunch ? `+${punchTerm(0.055)}` : ''}${tail})`;
  } else if (mode === 'breathe') {
    // Phóng mượt 1.00x → 1.09x ở giữa cảnh rồi thu về 1.00x; nếu có cảnh tiếp theo, đẩy êm lên ~1.11x ở đuôi để nối Cross-Zoom.
    const tail = opts.tailZoom ? `+${tailTerm(0.11)}` : '';
    Z = `(1+${withPunch ? `${punchTerm(0.11)}+` : ''}0.09*(0.5-0.5*cos(2*PI*${P}))${tail})`;
  } else {
    Z = `(1+${punchTerm(0.09)})`;
    enable = `:enable='lt(n\\,${punchFrames})'`;
  }

  const MX = `((1-1/${Z})*0.5)`;
  const MY = `((1-1/${Z})*0.42)`;
  const x0 = `W*${MX}`, x1 = `W*(${MX}+1/${Z})`, y0 = `H*${MY}`, y1 = `H*(${MY}+1/${Z})`;
  return `perspective=x0='${x0}':y0='${y0}':x1='${x1}':y1='${y0}':x2='${x0}':y2='${y1}':x3='${x1}':y3='${y1}'` +
    `:sense=source:eval=frame:interpolation=cubic${enable}`;
}

/**
 * Clip tạo bằng Frames to Video từ ảnh tĩnh thường có ~0,3–0,4s đầu nhân vật khởi động từ tư thế tĩnh.
 * Với kiểu đổi đồ/showcase, khi clip nguồn dài dư so với thời lượng cảnh, tự cắt bỏ phần khởi động ngắn này
 * để vết cắt vào thẳng nhịp micro-choreography mượt mà mà không làm mất cử chỉ/biểu cảm chính.
 */
export function midGrooveSkipSec(scene: Scene, clipSec: number, fixed: boolean, extraSec = 0): number {
  if (!fixed) return 0;
  const sec = scene.durationFrames / FPS + extraSec;
  if (!(clipSec > sec + 0.05)) return 0;
  const ideal = scene.purpose === 'content' ? 0.4 : scene.purpose === 'hook' ? 0.3 : 0.25;
  return Math.round(Math.min(ideal, clipSec - sec - 0.02) * 1000) / 1000;
}

/** Đưa nguồn về khung w×h: lấp đầy (cắt mép) hoặc giữ trọn trên nền mờ của chính nó. */
function fit(mode: Fit, w: number, h: number) {
  const cover = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}`;
  return mode === 'cover' ? cover
    : `split[bg0][fg0];[bg0]${cover},boxblur=40:2,eq=brightness=-0.08[bg];` +
      `[fg0]scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`;
}

/** Lệnh FFmpeg dựng một cảnh thành clip H.264 1080×1920 không tiếng (chưa in chữ để chỉnh chữ hậu kỳ ở màn Edit). */
export function sceneArgs(
  scene: Scene,
  a: { kind: string; file: string },
  i: number,
  opts: { skipSec?: number; punch?: boolean; videoZoom?: ResolvedVideoZoom; extraFrames?: number; tailZoom?: boolean; entryFrames?: number; tailFrames?: number } = {},
) {
  const frames = scene.durationFrames + (opts.extraFrames ?? 0), sec = frames / FPS;
  const skip = opts.skipSec ?? 0;
  const chain: string[] = [];
  let input: string[];
  if (a.kind === 'video') {
    input = ['-i', a.file];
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
    if (zoomExpr) chain.push(zoomExpr);
  } else {
    input = ['-framerate', String(FPS), '-i', a.file];
    // Phóng ảnh về 1350×2400 một lần, lặp khung hình, rồi mới chuyển động: nhanh hơn xử lý ảnh gốc ở mọi frame.
    chain.push(fit(scene.fit, 1350, 2400), `loop=loop=${frames - 1}:size=1`, `setpts=N/(${FPS}*TB)`);
    if (scene.motion !== 'none') chain.push(perspective(scene.motion, frames));
    chain.push(`scale=${W}:${H}:flags=lanczos`);
  }
  // Không mờ dần từ/về màn đen: khung hình đầu phải có hình ngay, và video tự lặp lại không bị khựng.
  chain.push('format=yuv420p');
  return [...input, '-filter_complex', `[0:v]${chain.join(',')}[v]`, '-map', '[v]', '-frames:v', String(frames),
    '-r', String(FPS), '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', `s${i}.mp4`];
}

export type RenderFile = { kind: string; file: string; durationMs?: number | null };
export type RenderInput = { draft: Pick<Draft, 'scenes' | 'music'> & { style?: Style }; files: Map<string, RenderFile> };
type Hooks = { onProgress?: (pct: number) => void; onSpawn?: (p: ChildProcess) => void };

/** Dựng cả video vào `out`. Dọn `jobDir` khi xong. Ném lỗi nếu đầu ra không đạt kiểm tra ffprobe. */
export async function renderTimeline({ draft, files }: RenderInput, out: string, jobDir: string, hooks: Hooks = {}) {
  const { scenes, music } = draft;
  const fixed = !!draft.style && isFixedTiming(draft.style);
  if (!scenes.length) throw new UserError('Video chưa có cảnh nào.');
  mkdirSync(jobDir, { recursive: true });
  mkdirSync(path.dirname(out), { recursive: true });
  const opts = { cwd: jobDir, onSpawn: hooks.onSpawn };
  try {
    // Tính độ dài chuyển cảnh xfade giữa các cảnh kề nhau (đồng bộ frame để tổng thời lượng không bị lệch 1 frame nào).
    const transitions = scenes.slice(0, -1).map((s, i) => transitionSec(s, scenes[i + 1], draft.style));
    const hasTransitions = transitions.some((t) => t > 0);
    const transFrames = transitions.map((t) => Math.round(t * FPS));

    for (const [i, s] of scenes.entries()) {
      const f = files.get(s.assetId!)!;
      const extraFrames = transFrames[i] ?? 0;
      const prevTransFrames = i > 0 ? (transFrames[i - 1] ?? 0) : 0;
      let skipSec = 0;
      if (fixed && f.kind === 'video') {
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
      }), opts);
      hooks.onProgress?.(Math.round(((i + 1) / (scenes.length + 1)) * 100));
    }
    const sec = totalFrames(scenes) / FPS;
    const tail = ['-movflags', '+faststart', out];

    if (!hasTransitions) {
      writeFileSync(path.join(jobDir, 'list.txt'), scenes.map((_, i) => `file 's${i}.mp4'`).join('\n'));
      const concat = ['-f', 'concat', '-safe', '0', '-i', 'list.txt'];
      if (!music) {
        await ffmpeg([...concat, '-c', 'copy', ...tail], opts);
      } else {
        // Nhạc ngắn hơn video thì lặp lại; chuẩn hóa độ lớn rồi mới chỉnh âm lượng theo ý người dùng.
        const a = `[1:a]atrim=0:${sec},asetpts=N/SR/TB,loudnorm=I=-16:TP=-1.5:LRA=11,volume=${music.volume},` +
          `afade=t=in:d=0.5,afade=t=out:st=${Math.max(0, sec - 1.5)}:d=1.5[a]`;
        await ffmpeg([...concat, '-stream_loop', '-1', '-i', files.get(music.assetId)!.file, '-filter_complex', a,
          '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', String(sec), ...tail], opts);
      }
    } else {
      // Nối các cảnh bằng xfade ngắn khớp đúng đỉnh Cross-Zoom (tổng thời lượng giữ nguyên chính xác = sec).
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
          steps.push(`[${cur}][vs${i + 1}]concat=n=2:v=1:a=0[${next}]`);
        }
        cur = next;
      }
      steps.push(`[${cur}]format=yuv420p[vout]`);
      const videoOutArgs = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-r', String(FPS)];
      if (!music) {
        await ffmpeg([...inputs, '-filter_complex', steps.join(';'), '-map', '[vout]', '-an', ...videoOutArgs, '-t', String(sec), ...tail], opts);
      } else {
        const audioIdx = scenes.length;
        steps.push(
          `[${audioIdx}:a]atrim=0:${sec},asetpts=N/SR/TB,loudnorm=I=-16:TP=-1.5:LRA=11,volume=${music.volume},` +
          `afade=t=in:d=0.5,afade=t=out:st=${Math.max(0, sec - 1.5)}:d=1.5[a]`,
        );
        await ffmpeg([
          ...inputs, '-stream_loop', '-1', '-i', files.get(music.assetId)!.file,
          '-filter_complex', steps.join(';'),
          '-map', '[vout]', '-map', '[a]', ...videoOutArgs, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', String(sec), ...tail,
        ], opts);
      }
    }
    const info = await probe(out);
    const v = info.streams.find((s) => s.codec_type === 'video');
    const au = info.streams.find((s) => s.codec_type === 'audio');
    const ok = v?.codec_name === 'h264' && v.width === W && v.height === H && v.r_frame_rate === '30/1' &&
      Math.abs(Number(info.format.duration) - sec) < 0.15 && (music ? au?.codec_name === 'aac' : !au);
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
    const res = resolveFiles(draft, getVideo(r.video_id)!.project_id);
    if ('error' in res) throw new UserError(res.error);
    await renderTimeline({ draft, files: res.files }, path.join(DATA_DIR, rel), path.join(DATA_DIR, 'tmp', id), {
      onProgress: (progress) => updateRender(id, { progress }),
      onSpawn: (child) => (job.child = child),
    });
    let finalRel = rel;
    const activeClips = draft.textClips.filter((c) => c.text.trim().length > 0 && c.endFrame > c.startFrame);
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
