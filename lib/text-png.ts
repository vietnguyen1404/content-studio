// Vẽ các lớp chữ có emoji/icon màu thành ảnh PNG nền trong suốt bằng AppKit/CoreText (macOS),
// để FFmpeg overlay giữ nguyên emoji màu (Apple Color Emoji) thay vì bị mất/ô vuông như libass.
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { highlightColorFor, parseTextRuns, type TextClip } from './draft';

const execFileAsync = promisify(execFile);
const JXA_SCRIPT = path.join(process.cwd(), 'lib', 'text-png.jxa.js');

/** Nhận diện emoji màu, cờ quốc gia, keycap (1️⃣), hoặc ký hiệu/icon (★, ✓, ♥, ✿...) mà font Be Vietnam Pro không vẽ đủ. */
export const EMOJI_OR_ICON_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{20E3}\u{FE0F}\u{2600}-\u{27BF}]/u;

export const hasEmojiOrIcon = (text: string) => EMOJI_OR_ICON_RE.test(text);

export const canRenderColorTextPng = () => process.platform === 'darwin';

/** Xuất mỗi TextClip thành 1 ảnh PNG trong suốt (1080×1920) trong `outDir` trong một lần gọi JXA duy nhất. */
export async function renderTextPngs(
  clips: TextClip[],
  fontsDir: string,
  outDir: string,
  dimensions = { width: 1080, height: 1920 },
): Promise<string[]> {
  if (!clips.length) return [];
  const manifestClips = clips.map((c, i) => {
    const outPath = path.join(outDir, `text-${i}.png`);
    const normalized = c.text.normalize('NFC').trim();
    return {
      outPath,
      style: c.style,
      highlightColor: highlightColorFor(c.style),
      runs: parseTextRuns(normalized),
    };
  });
  const manifestPath = path.join(outDir, 'text-manifest.json');
  writeFileSync(manifestPath, JSON.stringify({ ...dimensions, clips: manifestClips }));
  await execFileAsync('osascript', ['-l', 'JavaScript', JXA_SCRIPT, fontsDir, manifestPath], {
    timeout: 30_000,
    maxBuffer: 2 * 1024 * 1024,
  });
  return manifestClips.map((c) => c.outPath);
}
