'use client';
import type { CSSProperties } from 'react';
import { highlightColorFor, parseTextRuns, type TextStyle } from '@/lib/draft';
import { cn } from '@/lib/utils';

export const VIDEO_W = 1080;
export const VIDEO_H = 1920;
// Tỉ lệ unitsPerEm / (usWinAscent + usWinDescent) đo trực tiếp từ BeVietnamPro-Bold.ttf
// để cỡ chữ trên trình duyệt khớp với cỡ chữ libass/FFmpeg khi xuất MP4.
export const ASS_TO_CSS_FONT = 0.655;

/** Kiểu CSS của khối chữ theo tỉ lệ `scale = chieuRongKhungHienThi / 1080`. */
export function textRunStyles(style: TextStyle, scale: number): { block: CSSProperties; line: CSSProperties } {
  const fontSize = Math.max(6, style.size * ASS_TO_CSS_FONT * scale);
  const lineHeight = Math.max(8, style.size * 1.02 * scale);
  const block: CSSProperties = {
    fontSize: `${fontSize}px`,
    lineHeight: `${lineHeight}px`,
    fontWeight: style.bold ? 700 : 500,
    color: style.color,
    textAlign: style.align,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  };

  if (style.preset === 'none') {
    return { block, line: {} };
  }

  if (style.preset === 'box_dark' || style.preset === 'box_light' || style.preset === 'box_yellow') {
    const padX = Math.max(2, Math.round(style.size * 0.16 * scale * 10) / 10);
    const padY = Math.max(1, Math.round(style.size * 0.06 * scale * 10) / 10);
    const bg = style.preset === 'box_dark' ? '#181818' : style.preset === 'box_light' ? '#FFFFFF' : '#FFE500';
    return {
      block,
      line: {
        backgroundColor: bg,
        padding: `${padY}px ${padX}px`,
        boxDecorationBreak: 'clone',
        WebkitBoxDecorationBreak: 'clone',
      },
    };
  }

  if (style.preset === 'shadow') {
    const sh = Math.max(1, style.size * 0.055 * scale);
    return {
      block: {
        ...block,
        textShadow: `${sh}px ${sh}px ${sh * 1.4}px rgba(0, 0, 0, 0.75)`,
      },
      line: {},
    };
  }

  // Mặc định: 'outline' (viền đen ngoài chữ + đổ bóng, khớp BorderStyle=1 của libass)
  const outline = Math.max(0.8, Math.max(4, Math.round(style.size * 0.085)) * scale);
  const shadow = Math.max(0.5, Math.max(2, Math.round(style.size * 0.04)) * scale);
  return {
    block: {
      ...block,
      WebkitTextStroke: `${outline * 2}px #000000`,
      paintOrder: 'stroke fill',
      filter: `drop-shadow(${shadow}px ${shadow}px ${Math.max(0.5, shadow * 0.35)}px rgba(0, 0, 0, 0.65))`,
    },
    line: {},
  };
}

/** Nội dung chữ đã tách dòng và tô màu cho *từ nổi bật*. */
export function SceneTextContent({ text, style, scale, placeholder }: {
  text: string; style: TextStyle; scale: number; placeholder?: string;
}) {
  const { block, line } = textRunStyles(style, scale);
  const trimmed = text.trim();
  const display = trimmed || placeholder || '';
  if (!display) return null;
  const hiColor = highlightColorFor(style);
  const lines = display.split(/\r?\n/);

  return (
    <div style={block} className={cn(!trimmed && 'opacity-60')}>
      {lines.map((ln, idx) => (
        <div key={idx} className="leading-[inherit]">
          <span style={line}>
            {parseTextRuns(ln || ' ').map((run, j) => (
              <span key={j} style={run.highlight ? { color: hiColor } : undefined}>{run.text}</span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}
