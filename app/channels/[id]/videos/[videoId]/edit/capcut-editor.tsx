'use client';
import {
  AlignCenter, AlignLeft, AlignRight, ArrowLeft, Bold, Copy, Download, Eye, EyeOff,
  Film, Loader2, Maximize2, Minus, Pause, Play, Plus, RotateCw, Scissors, Shield,
  SkipBack, SkipForward, Sparkles, StepBack, StepForward, Trash2, Type, Volume2, VolumeX,
} from 'lucide-react';
import Link from 'next/link';
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api, mediaUrl } from '@/app/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import {
  type Draft, formatTimecode, FPS, newTextClip, TEXT_PRESET_LABELS, TEXT_PRESETS,
  type TextAlign, type TextClip, type TextPreset, type TextStyle,
} from '@/lib/draft';
import { buildTextClips } from '@/lib/overlay';
import { cn } from '@/lib/utils';
import { SceneTextContent, VIDEO_W } from '../text-overlay';

const COLOR_SWATCHES = [
  { hex: '#FFFFFF', label: 'Trắng' },
  { hex: '#FFE500', label: 'Vàng' },
  { hex: '#111111', label: 'Đen' },
  { hex: '#FF5C8A', label: 'Hồng' },
  { hex: '#FB923C', label: 'Cam' },
  { hex: '#4ADE80', label: 'Xanh lá' },
  { hex: '#38BDF8', label: 'Xanh dương' },
];

const SNAP_Y_POINTS: { v: number; label: string; kind: 'center' | 'zone' }[] = [
  { v: 0.15, label: 'Tiêu đề', kind: 'zone' },
  { v: 0.5, label: 'Giữa', kind: 'center' },
  { v: 0.66, label: 'An toàn dưới', kind: 'zone' },
];

const MIN_CLIP_FRAMES = 5;
const LABEL_COL_W = 88;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round4 = (v: number) => Math.round(v * 10000) / 10000;

type StageDragMode = 'move' | 'resize' | 'rotate' | 'width-l' | 'width-r';
type StageDragState = {
  mode: StageDragMode;
  clipId: string;
  startX: number;
  startY: number;
  stageRect: DOMRect;
  centerX: number;
  centerY: number;
  startDist: number;
  startAngle: number;
  orig: TextStyle;
};

type TimelineDragMode = 'scrub' | 'clip-move' | 'clip-trim-l' | 'clip-trim-r';
type TimelineDragState = {
  mode: TimelineDragMode;
  clipId?: string;
  startClientX: number;
  origStart: number;
  origEnd: number;
};

type Props = {
  projectId: string;
  videoId: string;
  renderId: string;
  title: string;
  initialDraft: Draft;
  brand?: string;
  baseVideoPath: string;
  initialOutputPath: string;
  totalFrames: number;
  hasAudio: boolean;
};

/** Xếp các lớp chữ chồng thời gian vào nhiều hàng ngang để không đè lên nhau trên timeline. */
function packTextLanes(clips: TextClip[]): TextClip[][] {
  const sorted = [...clips].sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);
  const lanes: TextClip[][] = [];
  for (const c of sorted) {
    const lane = lanes.find((l) => l[l.length - 1].endFrame <= c.startFrame);
    if (lane) lane.push(c);
    else lanes.push([c]);
  }
  return lanes.length ? lanes : [[]];
}

export function CapCutEditor({
  projectId, videoId, renderId, title, initialDraft, brand, baseVideoPath, initialOutputPath, totalFrames, hasAudio,
}: Props) {
  const [clips, setClips] = useState<TextClip[]>(() =>
    initialDraft.textClips.map((c) => ({
      ...c,
      startFrame: clamp(c.startFrame, 0, Math.max(0, totalFrames - MIN_CLIP_FRAMES)),
      endFrame: clamp(c.endFrame, MIN_CLIP_FRAMES, totalFrames),
    })),
  );
  const [selectedId, setSelectedId] = useState<string | null>(() => initialDraft.textClips[0]?.id ?? null);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  // px mỗi frame trên timeline: mặc định vừa khung (~1.2–2.2 px/frame), kéo lên tới 12 px/frame để cắt từng frame lẻ.
  const [zoom, setZoom] = useState(() => clamp(Math.round((780 / Math.max(90, totalFrames)) * 10) / 10, 0.8, 4));
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [dirtyExport, setDirtyExport] = useState(() =>
    initialDraft.textClips.length > 0 && initialOutputPath === baseVideoPath,
  );
  const [exporting, setExporting] = useState(false);
  const [outputPath, setOutputPath] = useState(initialOutputPath);
  const [filmstrip, setFilmstrip] = useState<string[]>([]);

  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState(280);
  const [activeStageDrag, setActiveStageDrag] = useState<StageDragMode | null>(null);
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: { v: number; label: string; kind: 'center' | 'zone' } | null }>({
    x: false,
    y: null,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const stageDragRef = useRef<StageDragState | null>(null);
  const timelineDragRef = useRef<TimelineDragState | null>(null);
  const draftRef = useRef<Draft>(initialDraft);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Đo kích thước khung 9:16 để tỉ lệ chữ khớp tuyệt đối với 1080×1920 của FFmpeg.
  useEffect(() => {
    if (!stageEl) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setStageWidth(w);
    });
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [stageEl]);

  // Trích xuất dải ảnh filmstrip từ video gốc bằng thẻ <video> + <canvas> ẩn trên trình duyệt.
  useEffect(() => {
    let cancelled = false;
    const count = 16;
    const v = document.createElement('video');
    v.src = mediaUrl(baseVideoPath);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';

    const canvas = document.createElement('canvas');
    canvas.width = 72;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    const extract = async () => {
      await new Promise<void>((resolve, reject) => {
        v.onloadedmetadata = () => resolve();
        v.onerror = () => reject(new Error('load error'));
      });
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : totalFrames / FPS;
      const thumbs: string[] = [];
      for (let i = 0; i < count; i++) {
        if (cancelled) return;
        const t = Math.min(Math.max(0, dur - 0.05), ((i + 0.5) / count) * dur);
        v.currentTime = t;
        await new Promise<void>((resolve) => {
          const done = () => {
            v.removeEventListener('seeked', done);
            resolve();
          };
          v.addEventListener('seeked', done);
        });
        if (cancelled || !ctx) return;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        thumbs.push(canvas.toDataURL('image/jpeg', 0.6));
      }
      if (!cancelled) setFilmstrip(thumbs);
    };

    extract().catch(() => {});
    return () => {
      cancelled = true;
      v.removeAttribute('src');
      v.load();
    };
  }, [baseVideoPath, totalFrames]);

  // Đồng bộ frame liên tục 60fps khi video đang phát.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v && !v.paused) {
        const f = clamp(Math.floor(v.currentTime * FPS), 0, totalFrames - 1);
        setCurrentFrame(f);
        const sc = timelineScrollRef.current;
        if (sc) {
          const px = LABEL_COL_W + f * zoom;
          if (px > sc.scrollLeft + sc.clientWidth - 60) {
            sc.scrollLeft = px - 120;
          }
        }
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, totalFrames, zoom]);

  const scheduleSave = useCallback((nextClips: TextClip[], textAuto = false) => {
    draftRef.current = { ...draftRef.current, textClips: nextClips, textAuto };
    setSaveState('saving');
    setDirtyExport(true);
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        await api(`/api/videos/${videoId}`, 'PATCH', { draft: draftRef.current });
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    }, 500);
  }, [videoId]);

  const regenerateFromScript = useCallback(() => {
    const generated = buildTextClips(draftRef.current, brand).map((c) => {
      const startFrame = clamp(c.startFrame, 0, Math.max(0, totalFrames - MIN_CLIP_FRAMES));
      const endFrame = clamp(c.endFrame, startFrame + MIN_CLIP_FRAMES, totalFrames);
      return { ...c, startFrame, endFrame };
    });
    if (!generated.length) {
      toast.error('Kịch bản chưa có chữ để tạo.');
      return;
    }
    setClips(generated);
    setSelectedId(generated[0].id);
    scheduleSave(generated, true);
    toast.success(`Đã tạo lại ${generated.length} lớp chữ từ kịch bản.`);
  }, [brand, scheduleSave, totalFrames]);

  const updateClips = useCallback((updater: (prev: TextClip[]) => TextClip[]) => {
    setClips((prev) => {
      const next = updater(prev);
      scheduleSave(next);
      return next;
    });
  }, [scheduleSave]);

  const patchClip = useCallback((id: string, patch: Partial<TextClip>) => {
    updateClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, [updateClips]);

  const patchClipStyle = useCallback((id: string, patch: Partial<TextStyle>) => {
    updateClips((prev) => prev.map((c) => (c.id === id ? { ...c, style: { ...c.style, ...patch } } : c)));
  }, [updateClips]);

  const seekToFrame = useCallback((frame: number, pauseVideo = true) => {
    const f = clamp(Math.round(frame), 0, totalFrames - 1);
    setCurrentFrame(f);
    const v = videoRef.current;
    if (v) {
      if (pauseVideo && !v.paused) v.pause();
      v.currentTime = Math.min(Math.max(0, (totalFrames - 0.5) / FPS), f / FPS);
    }
  }, [totalFrames]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (currentFrame >= totalFrames - 1) {
        v.currentTime = 0;
        setCurrentFrame(0);
      }
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [currentFrame, totalFrames]);

  const addTextAtPlayhead = useCallback(() => {
    const start = currentFrame >= totalFrames - MIN_CLIP_FRAMES ? Math.max(0, totalFrames - 60) : currentFrame;
    const created = newTextClip(start, totalFrames);
    updateClips((prev) => [...prev, created]);
    setSelectedId(created.id);
    if (start !== currentFrame) seekToFrame(start);
    setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 30);
  }, [currentFrame, seekToFrame, totalFrames, updateClips]);

  const selectedClip = useMemo(() => clips.find((c) => c.id === selectedId) ?? null, [clips, selectedId]);
  const canSplit = !!selectedClip &&
    currentFrame >= selectedClip.startFrame + MIN_CLIP_FRAMES &&
    currentFrame <= selectedClip.endFrame - MIN_CLIP_FRAMES;

  const splitSelected = useCallback(() => {
    if (!selectedClip || !canSplit) return;
    const right: TextClip = {
      ...selectedClip,
      id: crypto.randomUUID(),
      startFrame: currentFrame,
      style: { ...selectedClip.style },
    };
    updateClips((prev) =>
      prev.flatMap((c) => (c.id === selectedClip.id ? [{ ...c, endFrame: currentFrame }, right] : [c])),
    );
    setSelectedId(right.id);
    toast.success('Đã tách đôi lớp chữ tại con trỏ.');
  }, [canSplit, currentFrame, selectedClip, updateClips]);

  const duplicateSelected = useCallback(() => {
    if (!selectedClip) return;
    const dur = selectedClip.endFrame - selectedClip.startFrame;
    const nextStart = selectedClip.endFrame + MIN_CLIP_FRAMES <= totalFrames
      ? selectedClip.endFrame
      : Math.max(0, totalFrames - dur);
    const nextEnd = Math.min(totalFrames, Math.max(nextStart + MIN_CLIP_FRAMES, nextStart + dur));
    const copyClip: TextClip = {
      ...selectedClip,
      id: crypto.randomUUID(),
      startFrame: nextStart,
      endFrame: nextEnd,
      style: { ...selectedClip.style, y: clamp(round4(selectedClip.style.y + (nextStart === selectedClip.startFrame ? 0.06 : 0)), 0.08, 0.92) },
    };
    updateClips((prev) => [...prev, copyClip]);
    setSelectedId(copyClip.id);
    seekToFrame(copyClip.startFrame);
  }, [seekToFrame, selectedClip, totalFrames, updateClips]);

  const deleteSelected = useCallback(() => {
    if (!selectedClip) return;
    updateClips((prev) => prev.filter((c) => c.id !== selectedClip.id));
    setSelectedId(null);
  }, [selectedClip, updateClips]);

  // Phím tắt kiểu CapCut: Space phát/dừng, ←/→ nhích từng frame, Delete xóa chữ, Ctrl/Cmd+B tách đôi.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || (e.target as HTMLElement | null)?.isContentEditable) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekToFrame(currentFrame - (e.shiftKey ? 15 : 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekToFrame(currentFrame + (e.shiftKey ? 15 : 1));
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        if (selectedClip) {
          e.preventDefault();
          deleteSelected();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        if (canSplit) {
          e.preventDefault();
          splitSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canSplit, currentFrame, deleteSelected, seekToFrame, selectedClip, splitSelected, togglePlay]);

  // ---- Kéo thả trực tiếp chữ trên màn hình 9:16 ----
  function beginStageDrag(mode: StageDragMode, clip: TextClip, e: ReactPointerEvent<HTMLElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!stageEl) return;
    setSelectedId(clip.id);
    if (playing) videoRef.current?.pause();
    const stageRect = stageEl.getBoundingClientRect();
    const centerX = stageRect.left + clip.style.x * stageRect.width;
    const centerY = stageRect.top + clip.style.y * stageRect.height;
    stageDragRef.current = {
      mode,
      clipId: clip.id,
      startX: e.clientX,
      startY: e.clientY,
      stageRect,
      centerX,
      centerY,
      startDist: Math.hypot(e.clientX - centerX, e.clientY - centerY),
      startAngle: Math.atan2(e.clientY - centerY, e.clientX - centerX),
      orig: clip.style,
    };
    setActiveStageDrag(mode);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onStagePointerMove(e: ReactPointerEvent<HTMLElement>) {
    const d = stageDragRef.current;
    if (!d) return;

    if (d.mode === 'move') {
      let x = clamp(d.orig.x + (e.clientX - d.startX) / d.stageRect.width, 0.05, 0.95);
      let y = clamp(d.orig.y + (e.clientY - d.startY) / d.stageRect.height, 0.05, 0.95);
      let snappedX = false;
      let snappedY: { v: number; label: string; kind: 'center' | 'zone' } | null = null;
      if (!e.altKey) {
        if (Math.abs(x - 0.5) < 0.018) {
          x = 0.5;
          snappedX = true;
        }
        for (const pt of SNAP_Y_POINTS) {
          if (Math.abs(y - pt.v) < 0.015) {
            y = pt.v;
            snappedY = pt;
            break;
          }
        }
      }
      setSnapGuide({ x: snappedX, y: snappedY });
      patchClipStyle(d.clipId, { x: round4(x), y: round4(y) });
      return;
    }

    if (d.mode === 'resize') {
      const curDist = Math.hypot(e.clientX - d.centerX, e.clientY - d.centerY);
      const size = clamp(Math.round(d.orig.size * (curDist / Math.max(16, d.startDist))), 36, 160);
      patchClipStyle(d.clipId, { size });
      return;
    }

    if (d.mode === 'rotate') {
      const curAngle = Math.atan2(e.clientY - d.centerY, e.clientX - d.centerX);
      let deltaDeg = ((curAngle - d.startAngle) * 180) / Math.PI;
      if (deltaDeg > 180) deltaDeg -= 360;
      if (deltaDeg < -180) deltaDeg += 360;
      let next = d.orig.rotate + deltaDeg;
      if (!e.altKey && Math.abs(next) < 3) next = 0;
      next = clamp(Math.round(next * 2) / 2, -45, 45);
      patchClipStyle(d.clipId, { rotate: next });
      return;
    }

    if (d.mode === 'width-l' || d.mode === 'width-r') {
      const rad = (d.orig.rotate * Math.PI) / 180;
      const localDx = (e.clientX - d.startX) * Math.cos(rad) + (e.clientY - d.startY) * Math.sin(rad);
      const sign = d.mode === 'width-r' ? 1 : -1;
      const maxWidth = clamp(Math.round((d.orig.maxWidth + (sign * 2 * localDx) / d.stageRect.width) * 100) / 100, 0.3, 0.96);
      patchClipStyle(d.clipId, { maxWidth });
    }
  }

  function endStageDrag() {
    stageDragRef.current = null;
    setActiveStageDrag(null);
    setSnapGuide({ x: false, y: null });
  }

  // ---- Kéo thả trên thanh Timeline theo từng frame ----
  const snapFrame = useCallback((candidate: number, ignoreId?: string, disableSnap?: boolean) => {
    if (disableSnap) return candidate;
    const threshold = Math.max(1, Math.round(7 / zoom));
    const targets = [0, currentFrame, totalFrames];
    for (const c of clips) {
      if (c.id === ignoreId) continue;
      targets.push(c.startFrame, c.endFrame);
    }
    let best = candidate;
    let bestDist = threshold + 1;
    for (const t of targets) {
      const dist = Math.abs(candidate - t);
      if (dist <= threshold && dist < bestDist) {
        best = t;
        bestDist = dist;
      }
    }
    return best;
  }, [clips, currentFrame, totalFrames, zoom]);

  function frameFromClientX(clientX: number): number {
    const el = trackAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return clamp(Math.round((clientX - rect.left) / zoom), 0, totalFrames - 1);
  }

  function beginScrub(e: ReactPointerEvent<HTMLElement>) {
    e.preventDefault();
    timelineDragRef.current = { mode: 'scrub', startClientX: e.clientX, origStart: 0, origEnd: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    seekToFrame(frameFromClientX(e.clientX));
  }

  function beginClipTimelineDrag(mode: 'clip-move' | 'clip-trim-l' | 'clip-trim-r', clip: TextClip, e: ReactPointerEvent<HTMLElement>) {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(clip.id);
    if (playing) videoRef.current?.pause();
    timelineDragRef.current = {
      mode,
      clipId: clip.id,
      startClientX: e.clientX,
      origStart: clip.startFrame,
      origEnd: clip.endFrame,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onTimelinePointerMove(e: ReactPointerEvent<HTMLElement>) {
    const d = timelineDragRef.current;
    if (!d) return;

    if (d.mode === 'scrub') {
      seekToFrame(frameFromClientX(e.clientX));
      return;
    }

    if (!d.clipId) return;
    const deltaFrames = Math.round((e.clientX - d.startClientX) / zoom);
    const dur = d.origEnd - d.origStart;

    if (d.mode === 'clip-move') {
      let nextStart = clamp(d.origStart + deltaFrames, 0, totalFrames - dur);
      const snappedStart = snapFrame(nextStart, d.clipId, e.altKey);
      if (snappedStart !== nextStart && snappedStart <= totalFrames - dur) {
        nextStart = snappedStart;
      } else {
        const snappedEnd = snapFrame(nextStart + dur, d.clipId, e.altKey);
        if (snappedEnd !== nextStart + dur && snappedEnd - dur >= 0) {
          nextStart = snappedEnd - dur;
        }
      }
      patchClip(d.clipId, { startFrame: nextStart, endFrame: nextStart + dur });
      return;
    }

    if (d.mode === 'clip-trim-l') {
      const raw = clamp(d.origStart + deltaFrames, 0, d.origEnd - MIN_CLIP_FRAMES);
      const nextStart = clamp(snapFrame(raw, d.clipId, e.altKey), 0, d.origEnd - MIN_CLIP_FRAMES);
      patchClip(d.clipId, { startFrame: nextStart });
      // Xem trước ngay đúng frame đầu vừa kéo tới để căn khớp cảnh.
      const v = videoRef.current;
      if (v && v.paused) v.currentTime = nextStart / FPS;
      return;
    }

    if (d.mode === 'clip-trim-r') {
      const raw = clamp(d.origEnd + deltaFrames, d.origStart + MIN_CLIP_FRAMES, totalFrames);
      const nextEnd = clamp(snapFrame(raw, d.clipId, e.altKey), d.origStart + MIN_CLIP_FRAMES, totalFrames);
      patchClip(d.clipId, { endFrame: nextEnd });
      const v = videoRef.current;
      if (v && v.paused) v.currentTime = Math.max(0, (nextEnd - 1) / FPS);
    }
  }

  function endTimelineDrag() {
    const d = timelineDragRef.current;
    timelineDragRef.current = null;
    if (d && (d.mode === 'clip-trim-l' || d.mode === 'clip-trim-r')) {
      const v = videoRef.current;
      if (v && v.paused) v.currentTime = currentFrame / FPS;
    }
  }

  // ---- Xuất MP4 ghép chữ ----
  async function exportWithText() {
    setExporting(true);
    clearTimeout(saveTimerRef.current);
    try {
      const res = await api<{ output_path: string }>(`/api/renders/${renderId}/text`, 'POST', {
        textClips: clips,
        textAuto: draftRef.current.textAuto,
      });
      setOutputPath(res.output_path);
      setSaveState('saved');
      setDirtyExport(false);
      toast.success(clips.length ? 'Đã ghép chữ vào video xong! Bạn có thể tải MP4 ngay.' : 'Đã cập nhật về video gốc không chữ.');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  const selectPreset = (clip: TextClip, preset: TextPreset) => {
    const lightBg = preset === 'box_light' || preset === 'box_yellow';
    const cur = clip.style.color.toUpperCase();
    let color = clip.style.color;
    if (lightBg && (cur === '#FFFFFF' || cur === '#FFE500')) color = '#111111';
    if (!lightBg && preset !== 'none' && cur === '#111111') color = '#FFFFFF';
    patchClipStyle(clip.id, { preset, color });
  };

  const visibleClips = useMemo(
    () => clips.filter((c) => currentFrame >= c.startFrame && currentFrame < c.endFrame),
    [clips, currentFrame],
  );
  const lanes = useMemo(() => packTextLanes(clips), [clips]);
  const timelineWidth = Math.max(320, Math.round(totalFrames * zoom));
  const scale = stageWidth / VIDEO_W;

  // Vạch chia thước thời gian tự thích ứng theo độ phóng timeline.
  const rulerTicks = useMemo(() => {
    const stepFrames = zoom >= 8 ? 5 : zoom >= 3.5 ? 15 : zoom >= 1.4 ? 30 : zoom >= 0.7 ? 60 : 150;
    const majorEvery = zoom >= 8 ? 30 : zoom >= 3.5 ? 30 : stepFrames;
    const out: { frame: number; major: boolean; label: string }[] = [];
    for (let f = 0; f <= totalFrames; f += stepFrames) {
      const major = f % majorEvery === 0;
      const sec = Math.floor(f / FPS);
      const remF = f % FPS;
      const label = remF === 0
        ? `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
        : `${remF}f`;
      out.push({ frame: f, major, label });
    }
    return out;
  }, [totalFrames, zoom]);

  const downloadHref = `${mediaUrl(outputPath)}?download=${encodeURIComponent(`${title.trim() || 'video'}.mp4`)}`;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#0e0e11] text-zinc-100">
      {/* 1. Thanh công cụ trên cùng */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-[#15151a] px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Button asChild variant="ghost" size="sm" className="text-zinc-300 hover:bg-zinc-800 hover:text-white">
            <Link href={`/channels/${projectId}/videos/${videoId}`}>
              <ArrowLeft className="size-4" /> Quay lại
            </Link>
          </Button>
          <span className="h-4 w-px bg-zinc-800" />
          <h1 className="truncate text-sm font-semibold text-zinc-100">{title}</h1>
          <Badge variant="outline" className="hidden border-zinc-700 text-zinc-300 sm:inline-flex">
            1080×1920 · 30 FPS
          </Badge>
          <span className={cn('hidden text-xs md:inline', saveState === 'error' ? 'text-red-400' : 'text-zinc-400')}>
            {{ saved: '✓ Đã lưu nháp', saving: 'Đang lưu…', error: '⚠ Lỗi lưu nháp' }[saveState]}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            disabled={exporting}
            onClick={exportWithText}
            className={cn(
              'bg-sky-500 font-semibold text-zinc-950 hover:bg-sky-400',
              dirtyExport && 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#15151a]',
            )}
          >
            {exporting ? (
              <><Loader2 className="size-4 animate-spin" /> Đang ghép chữ…</>
            ) : (
              <><Film className="size-4" /> {dirtyExport ? 'Áp dụng & Xuất MP4' : 'Xuất lại MP4'}</>
            )}
          </Button>
          <Button
            asChild
            size="sm"
            variant="secondary"
            className="bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
            title={dirtyExport ? 'Bạn có thay đổi chữ chưa bấm "Áp dụng & Xuất MP4"' : 'Tải video MP4 về máy'}
          >
            <a href={downloadHref}>
              <Download className="size-4" /> Tải MP4{dirtyExport ? ' *' : ''}
            </a>
          </Button>
        </div>
      </header>

      {/* 2. Vùng chính phía trên: Khung video 9:16 ở giữa + Bảng chỉnh chữ bên phải */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Giữa: Màn hình 9:16 tương tác trực tiếp */}
        <div
          className="relative flex min-h-0 flex-col items-center justify-center bg-[#0a0a0d] p-3"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setSelectedId(null);
          }}
        >
          <div
            ref={setStageEl}
            onPointerDown={(e) => {
              if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'VIDEO') {
                setSelectedId(null);
              }
            }}
            className="relative aspect-[9/16] h-full max-h-[calc(100vh-330px)] min-h-[260px] overflow-hidden rounded-xl bg-black shadow-2xl ring-1 ring-zinc-800 select-none"
          >
            <video
              ref={videoRef}
              src={mediaUrl(baseVideoPath)}
              playsInline
              muted={muted}
              preload="auto"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                setPlaying(false);
                setCurrentFrame(totalFrames - 1);
              }}
              className="h-full w-full object-contain"
            />

            {showSafeZone && <TikTokSafeZone />}

            {snapGuide.x && (
              <div className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-px -translate-x-1/2 bg-sky-400 shadow-[0_0_6px_#38bdf8]" />
            )}
            {snapGuide.y && (
              <div
                style={{ top: `${snapGuide.y.v * 100}%` }}
                className={cn(
                  'pointer-events-none absolute inset-x-0 z-20 h-px',
                  snapGuide.y.kind === 'center' ? 'bg-sky-400 shadow-[0_0_6px_#38bdf8]' : 'bg-amber-300 shadow-[0_0_6px_#fcd34d]',
                )}
              >
                <span className="absolute right-2 -top-5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  {snapGuide.y.label}
                </span>
              </div>
            )}

            {/* Các lớp chữ đang hiển thị tại frame hiện tại */}
            {visibleClips.map((clip) => {
              const isSelected = clip.id === selectedId;
              const st = clip.style;
              return (
                <div
                  key={clip.id}
                  onPointerDown={(e) => beginStageDrag('move', clip, e)}
                  onPointerMove={onStagePointerMove}
                  onPointerUp={endStageDrag}
                  onPointerCancel={endStageDrag}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(clip.id);
                    textareaRef.current?.focus();
                    if (clip.text === 'Nhập chữ…') textareaRef.current?.select();
                  }}
                  style={{
                    position: 'absolute',
                    left: `${st.x * 100}%`,
                    top: `${st.y * 100}%`,
                    width: `${st.maxWidth * 100}%`,
                    transform: `translate(-50%, -50%) rotate(${st.rotate}deg)`,
                    transformOrigin: 'center center',
                    touchAction: 'none',
                  }}
                  className={cn(
                    'z-30 cursor-grab rounded-md px-1 py-0.5 transition-shadow',
                    isSelected
                      ? 'border-[1.5px] border-sky-400 shadow-[0_0_0_1px_rgba(56,189,248,0.25)]'
                      : 'border border-transparent hover:border-white/40',
                    isSelected && activeStageDrag === 'move' && 'cursor-grabbing bg-sky-400/10',
                  )}
                >
                  <SceneTextContent text={clip.text} style={st} scale={scale} placeholder="Nhập chữ…" />

                  {isSelected && (
                    <>
                      <button
                        type="button"
                        aria-label="Chỉnh bề rộng bên trái"
                        onPointerDown={(e) => beginStageDrag('width-l', clip, e)}
                        onPointerMove={onStagePointerMove}
                        onPointerUp={endStageDrag}
                        onPointerCancel={endStageDrag}
                        className="absolute top-1/2 -left-1.5 h-5 w-2.5 -translate-y-1/2 cursor-ew-resize rounded-full border border-sky-600 bg-white shadow"
                      />
                      <button
                        type="button"
                        aria-label="Chỉnh bề rộng bên phải"
                        onPointerDown={(e) => beginStageDrag('width-r', clip, e)}
                        onPointerMove={onStagePointerMove}
                        onPointerUp={endStageDrag}
                        onPointerCancel={endStageDrag}
                        className="absolute top-1/2 -right-1.5 h-5 w-2.5 -translate-y-1/2 cursor-ew-resize rounded-full border border-sky-600 bg-white shadow"
                      />
                      <button
                        type="button"
                        aria-label="Kéo góc để phóng to hoặc thu nhỏ chữ"
                        onPointerDown={(e) => beginStageDrag('resize', clip, e)}
                        onPointerMove={onStagePointerMove}
                        onPointerUp={endStageDrag}
                        onPointerCancel={endStageDrag}
                        className="absolute -right-3 -bottom-3 flex size-6 cursor-nwse-resize items-center justify-center rounded-full border border-sky-600 bg-white text-sky-700 shadow-md hover:scale-110"
                      >
                        <Maximize2 className="size-3" />
                      </button>
                      <div className="absolute -bottom-8 left-1/2 flex -translate-x-1/2 flex-col items-center">
                        <span className="h-2.5 w-px bg-sky-400" />
                        <button
                          type="button"
                          aria-label="Kéo để xoay chữ"
                          onPointerDown={(e) => beginStageDrag('rotate', clip, e)}
                          onPointerMove={onStagePointerMove}
                          onPointerUp={endStageDrag}
                          onPointerCancel={endStageDrag}
                          className="flex size-6 cursor-grab items-center justify-center rounded-full border border-sky-600 bg-white text-sky-700 shadow-md hover:scale-110 active:cursor-grabbing"
                        >
                          <RotateCw className="size-3" />
                        </button>
                      </div>
                      {activeStageDrag && (
                        <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/85 px-2 py-0.5 text-[11px] font-medium text-white shadow">
                          {activeStageDrag === 'move' && `X ${Math.round(st.x * 100)}% · Y ${Math.round(st.y * 100)}%`}
                          {activeStageDrag === 'resize' && `${st.size}px`}
                          {activeStageDrag === 'rotate' && `${st.rotate}°`}
                          {(activeStageDrag === 'width-l' || activeStageDrag === 'width-r') && `Rộng ${Math.round(st.maxWidth * 100)}%`}
                        </span>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Nút bật/tắt khung an toàn ngay dưới màn hình */}
          <div className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
            <button
              type="button"
              onClick={() => setShowSafeZone((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 transition-colors',
                showSafeZone ? 'border-zinc-700 bg-zinc-800/90 text-zinc-200' : 'border-zinc-800 text-zinc-400 hover:text-zinc-200',
              )}
            >
              {showSafeZone ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />} Khung an toàn TikTok
            </button>
            {selectedClip && (currentFrame < selectedClip.startFrame || currentFrame >= selectedClip.endFrame) && (
              <button
                type="button"
                onClick={() => seekToFrame(selectedClip.startFrame)}
                className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-amber-300 hover:bg-amber-500/20"
              >
                Lớp chữ đang chọn nằm ở {formatTimecode(selectedClip.startFrame)} → Đi tới
              </button>
            )}
          </div>
        </div>

        {/* Bên phải: Bảng thuộc tính chữ (Inspector) */}
        <aside className="flex min-h-0 flex-col overflow-y-auto border-t border-zinc-800 bg-[#15151a] p-4 lg:border-t-0 lg:border-l">
          {selectedClip ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">Chỉnh lớp chữ</span>
                <div className="flex items-center gap-1">
                  <Button type="button" variant="ghost" size="icon-sm" title="Nhân bản lớp chữ"
                    className="text-zinc-300 hover:bg-zinc-800 hover:text-white" onClick={duplicateSelected}>
                    <Copy className="size-3.5" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" title="Xóa lớp chữ"
                    className="text-red-400 hover:bg-red-500/15 hover:text-red-300" onClick={deleteSelected}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>

              {/* Nội dung */}
              <div className="space-y-1.5">
                <Label htmlFor="capcut-text-input" className="text-xs text-zinc-300">Nội dung chữ</Label>
                <Textarea
                  ref={textareaRef}
                  id="capcut-text-input"
                  rows={2}
                  maxLength={300}
                  value={selectedClip.text}
                  placeholder="Nhập chữ… Dùng *dấu sao* để tô màu nổi bật"
                  onChange={(e) => patchClip(selectedClip.id, { text: e.target.value })}
                  className="border-zinc-700 bg-zinc-900 text-sm text-zinc-100 placeholder:text-zinc-500"
                />
                <p className="text-[11px] text-zinc-400">Đặt từ trong <code className="rounded bg-zinc-800 px-1 text-amber-300">*dấu sao*</code> để tô nổi bật.</p>
              </div>

              {/* Thời gian theo Frame */}
              <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 text-xs">
                <div className="flex items-center justify-between text-zinc-400">
                  <span>Khung thời gian (30 FPS)</span>
                  <span className="tabular-nums text-sky-400">
                    {((selectedClip.endFrame - selectedClip.startFrame) / FPS).toFixed(2)}s ({selectedClip.endFrame - selectedClip.startFrame}f)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Đầu: {formatTimecode(selectedClip.startFrame)} (F{selectedClip.startFrame})</span>
                    <button
                      type="button"
                      disabled={currentFrame >= selectedClip.endFrame - MIN_CLIP_FRAMES}
                      onClick={() => patchClip(selectedClip.id, { startFrame: clamp(currentFrame, 0, selectedClip.endFrame - MIN_CLIP_FRAMES) })}
                      className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] hover:bg-zinc-700 disabled:opacity-40"
                    >
                      [ Lấy tại con trỏ
                    </button>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Cuối: {formatTimecode(selectedClip.endFrame)} (F{selectedClip.endFrame})</span>
                    <button
                      type="button"
                      disabled={currentFrame <= selectedClip.startFrame + MIN_CLIP_FRAMES - 1}
                      onClick={() => patchClip(selectedClip.id, { endFrame: clamp(currentFrame + 1, selectedClip.startFrame + MIN_CLIP_FRAMES, totalFrames) })}
                      className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] hover:bg-zinc-700 disabled:opacity-40"
                    >
                      Lấy tại con trỏ ]
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => patchClip(selectedClip.id, { startFrame: 0, endFrame: totalFrames })}
                  className="w-full rounded border border-zinc-800 bg-zinc-800/50 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  Kéo dài suốt cả video (0 → F{totalFrames})
                </button>
              </div>

              {/* Kiểu chữ CapCut */}
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">Kiểu chữ</Label>
                <div className="grid grid-cols-3 gap-1.5">
                  {TEXT_PRESETS.map((p) => {
                    const active = selectedClip.style.preset === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => selectPreset(selectedClip, p)}
                        className={cn(
                          'flex flex-col items-center gap-1 rounded-lg border p-1.5 text-xs transition-colors',
                          active ? 'border-sky-400 bg-sky-500/15 text-white' : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800',
                        )}
                      >
                        <PresetSwatch preset={p} />
                        <span className="truncate text-[10px]">{TEXT_PRESET_LABELS[p]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Màu chữ + Đậm + Căn lề */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs text-zinc-300">Màu chữ & Căn lề</Label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="In đậm"
                      onClick={() => patchClipStyle(selectedClip.id, { bold: !selectedClip.style.bold })}
                      className={cn(
                        'flex size-7 items-center justify-center rounded border text-xs',
                        selectedClip.style.bold ? 'border-sky-400 bg-sky-500/20 text-sky-300' : 'border-zinc-700 bg-zinc-900 text-zinc-400',
                      )}
                    >
                      <Bold className="size-3.5" />
                    </button>
                    {([
                      ['left', AlignLeft, 'Căn trái'],
                      ['center', AlignCenter, 'Căn giữa'],
                      ['right', AlignRight, 'Căn phải'],
                    ] as [TextAlign, typeof AlignLeft, string][]).map(([a, Icon, label]) => (
                      <button
                        key={a}
                        type="button"
                        title={label}
                        onClick={() => patchClipStyle(selectedClip.id, { align: a })}
                        className={cn(
                          'flex size-7 items-center justify-center rounded border text-xs',
                          selectedClip.style.align === a ? 'border-sky-400 bg-sky-500/20 text-sky-300' : 'border-zinc-700 bg-zinc-900 text-zinc-400',
                        )}
                      >
                        <Icon className="size-3.5" />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_SWATCHES.map((sw) => {
                    const active = selectedClip.style.color.toUpperCase() === sw.hex;
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() => patchClipStyle(selectedClip.id, { color: sw.hex })}
                        style={{ backgroundColor: sw.hex }}
                        className={cn(
                          'size-6 rounded-full border border-white/20 transition-transform hover:scale-110',
                          active && 'ring-2 ring-sky-400 ring-offset-2 ring-offset-[#15151a]',
                        )}
                      />
                    );
                  })}
                  <label className="relative flex size-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-zinc-500 text-xs text-zinc-300 hover:border-sky-400" title="Màu tùy chọn">
                    +
                    <input
                      type="color"
                      value={selectedClip.style.color}
                      onChange={(e) => patchClipStyle(selectedClip.id, { color: e.target.value.toUpperCase() })}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>

              {/* Cỡ chữ, bề rộng, xoay */}
              <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/70 p-3">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300">Cỡ chữ</span>
                    <span className="tabular-nums text-zinc-400">{selectedClip.style.size} px</span>
                  </div>
                  <Slider value={[selectedClip.style.size]} min={36} max={160} step={2}
                    onValueChange={([size]) => patchClipStyle(selectedClip.id, { size })} />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300">Chiều rộng khung chữ</span>
                    <span className="tabular-nums text-zinc-400">{Math.round(selectedClip.style.maxWidth * 100)}%</span>
                  </div>
                  <Slider value={[Math.round(selectedClip.style.maxWidth * 100)]} min={30} max={96} step={2}
                    onValueChange={([pct]) => patchClipStyle(selectedClip.id, { maxWidth: pct / 100 })} />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300">Góc xoay</span>
                    <span className="flex items-center gap-2 tabular-nums text-zinc-400">
                      {selectedClip.style.rotate}°
                      {selectedClip.style.rotate !== 0 && (
                        <button type="button" className="text-sky-400 hover:underline"
                          onClick={() => patchClipStyle(selectedClip.id, { rotate: 0 })}>Về 0°</button>
                      )}
                    </span>
                  </div>
                  <Slider value={[selectedClip.style.rotate]} min={-45} max={45} step={1}
                    onValueChange={([rotate]) => patchClipStyle(selectedClip.id, { rotate })} />
                </div>
              </div>

              {/* Đặt vị trí nhanh */}
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">Đặt vị trí nhanh</Label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button type="button" onClick={() => patchClipStyle(selectedClip.id, { x: 0.5, y: 0.15 })}
                    className="rounded border border-zinc-800 bg-zinc-900 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800">Trên (Hook)</button>
                  <button type="button" onClick={() => patchClipStyle(selectedClip.id, { x: 0.5, y: 0.5 })}
                    className="rounded border border-zinc-800 bg-zinc-900 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800">Giữa</button>
                  <button type="button" onClick={() => patchClipStyle(selectedClip.id, { x: 0.5, y: 0.66 })}
                    className="rounded border border-zinc-800 bg-zinc-900 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800">Dưới an toàn</button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/50 p-5 text-center">
                  <Type className="mx-auto size-7 text-sky-400" />
                  <p className="mt-2 text-sm font-medium text-zinc-200">Thêm chữ tại bất kỳ frame nào</p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Kéo thanh thời gian bên dưới tới đúng khoảnh khắc bạn muốn chữ xuất hiện, rồi bấm nút bên dưới.
                  </p>
                  <Button type="button" size="sm" onClick={addTextAtPlayhead}
                    className="mt-4 bg-sky-500 font-semibold text-zinc-950 hover:bg-sky-400">
                    <Plus className="size-4" /> Thêm chữ tại {formatTimecode(currentFrame)}
                  </Button>
                </div>

                {clips.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-zinc-400">Danh sách lớp chữ ({clips.length})</p>
                    <ul className="space-y-1">
                      {[...clips].sort((a, b) => a.startFrame - b.startFrame).map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(c.id);
                              seekToFrame(c.startFrame);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-left text-xs hover:border-zinc-700 hover:bg-zinc-800"
                          >
                            <span className="truncate font-medium text-zinc-200">{c.text.trim() || '(Trống)'}</span>
                            <span className="shrink-0 tabular-nums text-[11px] text-zinc-400">
                              {formatTimecode(c.startFrame)}–{formatTimecode(c.endFrame)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-zinc-500">
                Phím tắt: <kbd className="rounded bg-zinc-800 px-1">Space</kbd> phát/dừng ·{' '}
                <kbd className="rounded bg-zinc-800 px-1">←</kbd>/<kbd className="rounded bg-zinc-800 px-1">→</kbd> nhích 1 frame ·{' '}
                <kbd className="rounded bg-zinc-800 px-1">Ctrl+B</kbd> tách đôi chữ
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* 3. Vùng Timeline theo từng Frame kiểu CapCut ở dưới cùng */}
      <section className="flex h-[245px] shrink-0 flex-col border-t border-zinc-800 bg-[#131318] select-none">
        {/* Thanh điều khiển Timeline */}
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/90 px-3">
          {/* Cụm công cụ thêm / cắt / xóa chữ */}
          <div className="flex items-center gap-1.5">
            <Button type="button" size="sm" onClick={addTextAtPlayhead}
              className="h-7 bg-sky-500 px-2.5 text-xs font-semibold text-zinc-950 hover:bg-sky-400">
              <Plus className="size-3.5" /> Thêm chữ
            </Button>
            {initialDraft.scenes.length > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={regenerateFromScript}
                title="Tạo lại toàn bộ lớp chữ theo mẫu bố cục của kịch bản"
                className="h-7 px-2 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white">
                <Sparkles className="size-3.5" /> <span className="hidden lg:inline">Từ kịch bản</span>
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" disabled={!canSplit} onClick={splitSelected}
              title="Tách đôi lớp chữ tại vị trí con trỏ (Ctrl+B)"
              className="h-7 px-2 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-35">
              <Scissors className="size-3.5" /> <span className="hidden sm:inline">Tách đôi</span>
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={!selectedClip} onClick={duplicateSelected}
              title="Nhân bản lớp chữ"
              className="h-7 px-2 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-35">
              <Copy className="size-3.5" /> <span className="hidden md:inline">Nhân bản</span>
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={!selectedClip} onClick={deleteSelected}
              title="Xóa lớp chữ (Delete)"
              className="h-7 px-2 text-xs text-red-400 hover:bg-red-500/15 hover:text-red-300 disabled:opacity-35">
              <Trash2 className="size-3.5" />
            </Button>
          </div>

          {/* Cụm điều khiển phát & nhích từng frame */}
          <div className="flex items-center gap-1">
            <button type="button" title="Về frame đầu" onClick={() => seekToFrame(0)}
              className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white">
              <SkipBack className="size-3.5" />
            </button>
            <button type="button" title="Lùi 1 frame (←)" onClick={() => seekToFrame(currentFrame - 1)}
              className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white">
              <StepBack className="size-3.5" />
            </button>
            <button type="button" title="Phát / Tạm dừng (Space)" onClick={togglePlay}
              className="flex size-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-950 hover:bg-white">
              {playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-[0.5px]" />}
            </button>
            <button type="button" title="Tiến 1 frame (→)" onClick={() => seekToFrame(currentFrame + 1)}
              className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white">
              <StepForward className="size-3.5" />
            </button>
            <button type="button" title="Tới frame cuối" onClick={() => seekToFrame(totalFrames - 1)}
              className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white">
              <SkipForward className="size-3.5" />
            </button>
            <div className="ml-2 font-mono text-xs tabular-nums">
              <span className="font-semibold text-sky-400">{formatTimecode(currentFrame)}</span>
              <span className="text-zinc-500"> / {formatTimecode(totalFrames)}</span>
              <span className="ml-2 hidden rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] text-zinc-400 sm:inline">
                F{currentFrame}/{totalFrames}
              </span>
            </div>
          </div>

          {/* Cụm âm thanh & Phóng to/thu nhỏ từng frame */}
          <div className="flex items-center gap-2">
            {hasAudio && (
              <button
                type="button"
                title={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                onClick={() => setMuted((m) => !m)}
                className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              >
                {muted ? <VolumeX className="size-4 text-zinc-500" /> : <Volume2 className="size-4" />}
              </button>
            )}
            <div className="hidden items-center gap-1.5 sm:flex">
              <button type="button" aria-label="Thu nhỏ timeline"
                onClick={() => setZoom((z) => clamp(Math.round((z / 1.35) * 100) / 100, 0.5, 12))}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white">
                <Minus className="size-3.5" />
              </button>
              <Slider
                value={[zoom]}
                min={0.5}
                max={12}
                step={0.1}
                aria-label="Phóng to hoặc thu nhỏ timeline"
                onValueChange={([z]) => setZoom(z)}
                className="w-24"
              />
              <button type="button" aria-label="Phóng to từng frame"
                onClick={() => setZoom((z) => clamp(Math.round(z * 1.35 * 100) / 100, 0.5, 12))}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white">
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Khung cuộn ngang của Thước frame + Các Track */}
        <div ref={timelineScrollRef} className="relative flex-1 overflow-auto">
          <div
            style={{ width: `${LABEL_COL_W + timelineWidth + 48}px` }}
            className="relative min-h-full pb-3"
          >
            {/* Thước đo thời gian / frame */}
            <div className="sticky top-0 z-20 flex h-7 border-b border-zinc-800 bg-[#17171d]">
              <div
                style={{ width: `${LABEL_COL_W}px` }}
                className="sticky left-0 z-30 flex shrink-0 items-center border-r border-zinc-800 bg-[#17171d] px-2.5 text-[10px] font-medium text-zinc-500"
              >
                THƯỚC
              </div>
              <div
                ref={trackAreaRef}
                onPointerDown={beginScrub}
                onPointerMove={onTimelinePointerMove}
                onPointerUp={endTimelineDrag}
                onPointerCancel={endTimelineDrag}
                style={{ width: `${timelineWidth}px`, touchAction: 'none' }}
                className="relative h-full cursor-ew-resize"
              >
                {rulerTicks.map((t) => (
                  <div
                    key={t.frame}
                    style={{ left: `${t.frame * zoom}px` }}
                    className="pointer-events-none absolute bottom-0 flex flex-col items-start"
                  >
                    {t.major && (
                      <span className="-translate-x-1 pb-0.5 font-mono text-[10px] text-zinc-400">
                        {t.label}
                      </span>
                    )}
                    <span className={cn('w-px bg-zinc-600', t.major ? 'h-2.5 bg-zinc-400' : 'h-1.5')} />
                  </div>
                ))}
              </div>
            </div>

            {/* Các hàng lớp chữ (Text Tracks) */}
            <div className="divide-y divide-zinc-800/60">
              {lanes.map((lane, laneIdx) => (
                <div key={laneIdx} className="flex h-10 items-center">
                  <div
                    style={{ width: `${LABEL_COL_W}px` }}
                    className="sticky left-0 z-10 flex h-full shrink-0 items-center gap-1.5 border-r border-zinc-800 bg-[#131318] px-2.5 text-[11px] text-zinc-400"
                  >
                    <Type className="size-3 text-amber-400" />
                    <span>Chữ {lanes.length > 1 ? laneIdx + 1 : ''}</span>
                  </div>
                  <div
                    style={{ width: `${timelineWidth}px` }}
                    onPointerDown={(e) => {
                      if (e.target === e.currentTarget) {
                        setSelectedId(null);
                        seekToFrame(frameFromClientX(e.clientX));
                      }
                    }}
                    className="relative h-full bg-zinc-900/35"
                  >
                    {clips.length === 0 && laneIdx === 0 && (
                      <button
                        type="button"
                        onClick={addTextAtPlayhead}
                        className="absolute inset-y-1.5 left-2 flex items-center gap-1.5 rounded-md border border-dashed border-zinc-700 px-3 text-xs text-zinc-400 hover:border-sky-400 hover:text-sky-300"
                      >
                        <Plus className="size-3.5" /> Bấm để thêm lớp chữ đầu tiên tại frame này
                      </button>
                    )}

                    {lane.map((clip) => {
                      const left = clip.startFrame * zoom;
                      const width = Math.max(14, (clip.endFrame - clip.startFrame) * zoom);
                      const selected = clip.id === selectedId;
                      return (
                        <div
                          key={clip.id}
                          style={{ left: `${left}px`, width: `${width}px`, touchAction: 'none' }}
                          onPointerDown={(e) => beginClipTimelineDrag('clip-move', clip, e)}
                          onPointerMove={onTimelinePointerMove}
                          onPointerUp={endTimelineDrag}
                          onPointerCancel={endTimelineDrag}
                          className={cn(
                            'group absolute top-1 bottom-1 flex cursor-grab items-center overflow-hidden rounded-md border text-xs transition-colors active:cursor-grabbing',
                            selected
                              ? 'z-10 border-amber-300 bg-amber-500/25 text-amber-100 ring-1 ring-amber-300/60'
                              : 'border-amber-500/50 bg-amber-500/15 text-amber-200/90 hover:bg-amber-500/25',
                          )}
                        >
                          {/* Tay kéo cắt frame điểm đầu [ */}
                          <div
                            role="slider"
                            tabIndex={-1}
                            aria-label="Kéo điểm bắt đầu chữ"
                            aria-valuenow={clip.startFrame}
                            onPointerDown={(e) => beginClipTimelineDrag('clip-trim-l', clip, e)}
                            onPointerMove={onTimelinePointerMove}
                            onPointerUp={endTimelineDrag}
                            onPointerCancel={endTimelineDrag}
                            className={cn(
                              'flex h-full w-2.5 shrink-0 cursor-ew-resize items-center justify-center',
                              selected ? 'bg-amber-300 text-zinc-950' : 'bg-amber-500/40 opacity-0 group-hover:opacity-100',
                            )}
                          >
                            <span className="h-3 w-0.5 rounded bg-current" />
                          </div>

                          <span className=" pointer-events-none flex-1 truncate px-1.5 text-[11px] font-medium">
                            {clip.text.trim() || '(Trống)'}
                          </span>

                          {/* Tay kéo cắt frame điểm cuối ] */}
                          <div
                            role="slider"
                            tabIndex={-1}
                            aria-label="Kéo điểm kết thúc chữ"
                            aria-valuenow={clip.endFrame}
                            onPointerDown={(e) => beginClipTimelineDrag('clip-trim-r', clip, e)}
                            onPointerMove={onTimelinePointerMove}
                            onPointerUp={endTimelineDrag}
                            onPointerCancel={endTimelineDrag}
                            className={cn(
                              'flex h-full w-2.5 shrink-0 cursor-ew-resize items-center justify-center',
                              selected ? 'bg-amber-300 text-zinc-950' : 'bg-amber-500/40 opacity-0 group-hover:opacity-100',
                            )}
                          >
                            <span className="h-3 w-0.5 rounded bg-current" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Track Video Filmstrip theo từng đoạn khung hình */}
              <div className="flex h-14 items-center">
                <div
                  style={{ width: `${LABEL_COL_W}px` }}
                  className="sticky left-0 z-10 flex h-full shrink-0 items-center gap-1.5 border-r border-zinc-800 bg-[#131318] px-2.5 text-[11px] text-zinc-400"
                >
                  <Film className="size-3 text-sky-400" />
                  <span>Video</span>
                </div>
                <div
                  onPointerDown={beginScrub}
                  onPointerMove={onTimelinePointerMove}
                  onPointerUp={endTimelineDrag}
                  onPointerCancel={endTimelineDrag}
                  style={{ width: `${timelineWidth}px`, touchAction: 'none' }}
                  className="relative h-11 cursor-pointer overflow-hidden rounded-md border border-zinc-700/80 bg-zinc-900"
                >
                  {filmstrip.length > 0 ? (
                    <div className="pointer-events-none flex h-full w-full">
                      {filmstrip.map((src, i) => (
                        /* eslint-disable-next-line @next/next/no-img-element -- ảnh frame tạo từ canvas cục bộ */
                        <img
                          key={i}
                          src={src}
                          alt=""
                          className="h-full flex-1 object-cover opacity-85"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="flex h-full items-center px-3 text-xs text-zinc-500">
                      Đang tạo dải khung hình xem trước…
                    </div>
                  )}
                  <span className="pointer-events-none absolute bottom-1 left-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-zinc-200">
                    {title} · {(totalFrames / FPS).toFixed(1)}s
                  </span>
                </div>
              </div>
            </div>

            {/* Kim chỉ vị trí Frame hiện tại (Playhead) chạy dọc qua toàn bộ Timeline */}
            <div
              style={{ left: `${LABEL_COL_W + currentFrame * zoom}px` }}
              className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
            >
              <div
                onPointerDown={beginScrub}
                onPointerMove={onTimelinePointerMove}
                onPointerUp={endTimelineDrag}
                onPointerCancel={endTimelineDrag}
                style={{ touchAction: 'none' }}
                className="pointer-events-auto absolute top-0 -left-2 flex h-4 w-4 cursor-ew-resize items-center justify-center rounded-t-sm rounded-b-md bg-white text-[8px] font-bold text-zinc-950 shadow"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function PresetSwatch({ preset }: { preset: TextPreset }) {
  if (preset === 'none') {
    return <span className="rounded border border-dashed border-zinc-500 px-1.5 py-0.5 text-[11px] font-bold text-white">Aa</span>;
  }
  if (preset === 'box_dark') {
    return <span className="rounded bg-[#181818] px-1.5 py-0.5 text-[11px] font-bold text-white ring-1 ring-white/15">Aa</span>;
  }
  if (preset === 'box_light') {
    return <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-[#111111]">Aa</span>;
  }
  if (preset === 'box_yellow') {
    return <span className="rounded bg-[#FFE500] px-1.5 py-0.5 text-[11px] font-bold text-[#111111]">Aa</span>;
  }
  if (preset === 'shadow') {
    return (
      <span className="rounded bg-zinc-700 px-1.5 py-0.5 text-[11px] font-semibold text-white [text-shadow:1px_1px_3px_rgba(0,0,0,0.95)]">
        Aa
      </span>
    );
  }
  return (
    <span
      className="rounded bg-zinc-700 px-1.5 py-0.5 text-[11px] font-bold text-white"
      style={{ WebkitTextStroke: '2px #000', paintOrder: 'stroke fill' }}
    >
      Aa
    </span>
  );
}

function TikTokSafeZone() {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 text-[9px] font-medium text-white/75">
      <div className="absolute inset-x-0 top-0 flex h-[10%] items-center justify-center border-b border-dashed border-white/25 bg-black/20">
        <span className="flex items-center gap-1 opacity-80"><Shield className="size-2.5" /> Thanh trên TikTok</span>
      </div>
      <div className="absolute right-0 bottom-[25%] flex h-[34%] w-[15%] flex-col items-center justify-around border-l border-y border-dashed border-white/25 bg-black/15 py-2">
        <span className="size-3.5 rounded-full border border-white/35 bg-white/15" />
        <span className="size-3.5 rounded-full border border-white/35 bg-white/15" />
        <span className="size-3.5 rounded-full border border-white/35 bg-white/15" />
      </div>
      <div className="absolute inset-x-0 bottom-0 flex h-[25%] flex-col justify-end border-t border-dashed border-white/25 bg-black/25 p-2.5">
        <p className="text-[9px] opacity-80">Vùng caption & nút (tránh đặt chữ)</p>
      </div>
    </div>
  );
}
