// Bản nháp của một video: nguồn dữ liệu chỉnh sửa duy nhất (ADR-006, ADR-009).
// Dùng chung cho giao diện và server, nên không được import module của Node.
import { z } from 'zod';

export const FPS = 30;
export const TARGET_SEC = 28; // giữa khoảng 20–35 giây (ADR-015)

export const MOTIONS = ['zoom_in', 'pan_right', 'zoom_out', 'pan_left', 'pan_up', 'pan_down', 'none'] as const;
export type Motion = (typeof MOTIONS)[number];
export const MOTION_LABELS: Record<Motion, string> = {
  zoom_in: 'Phóng to dần',
  zoom_out: 'Thu nhỏ dần',
  pan_left: 'Lia sang trái',
  pan_right: 'Lia phải',
  pan_up: 'Lia lên',
  pan_down: 'Lia xuống',
  none: 'Đứng yên',
};

export const VIDEO_ZOOMS = ['auto', 'hook_buildup', 'zoom_in', 'zoom_out', 'breathe', 'punch_only', 'none'] as const;
export type VideoZoom = (typeof VIDEO_ZOOMS)[number];
export const VIDEO_ZOOM_LABELS: Record<VideoZoom, string> = {
  auto: 'Zoom theo nhịp (tự động)',
  hook_buildup: 'Zoom vào nén đà (Hook)',
  zoom_in: 'Đập nhịp + Zoom vào',
  zoom_out: 'Đập nhịp + Zoom ra',
  breathe: 'Zoom vào → ra (nhịp thở)',
  punch_only: 'Chỉ đập nhịp đầu cảnh',
  none: 'Đứng yên (không zoom)',
};

export const FITS = ['cover', 'contain'] as const;
export type Fit = (typeof FITS)[number];
export const FIT_LABELS: Record<Fit, string> = {
  cover: 'Lấp đầy khung',
  contain: 'Giữ trọn ảnh, nền mờ',
};

export const SHOT_SIZES = ['full', 'medium'] as const;
export type ShotSize = (typeof SHOT_SIZES)[number];
export const SHOT_SIZE_LABELS: Record<ShotSize, string> = {
  full: 'Toàn thân',
  medium: 'Trung cảnh (ngang đùi)',
};

const uuid = z.uuid();
export const STYLES = ['dance', 'vlog', 'walk', 'looks', 'showcase'] as const;
export type Style = (typeof STYLES)[number];
export const STYLE_LABELS: Record<Style, string> = {
  looks: 'Stylist 3 Bản Phối (Mặc cơ bản → Phối có gu)',
  showcase: 'Showcase 1 Set (Phòng thay đồ rèm trắng)',
  walk: 'Dạo phố thực tế (Mẹo chọn đồ theo điểm đến)',
  vlog: 'Daily Stylist Vlog (Thử & chốt outfit)',
  dance: 'Chuyển động theo nhịp nhạc',
};
/** Kiểu cắt cảnh theo thời lượng cố định của kịch bản: chỉ lấy phần đầu của clip Flow, không theo độ dài clip. */
export const FIXED_TIMING_STYLES: readonly Style[] = ['looks', 'showcase'];
export const isFixedTiming = (s: Style) => FIXED_TIMING_STYLES.includes(s);
/** Số ảnh outfit mẫu chọn ở bước 1: kiểu 3 bản phối mỗi bản một ảnh, mọi kiểu khác một ảnh cho cả video. */
export const maxLookRefs = (s: Style) => (s === 'looks' ? 3 : 1);
/** Khoảng tổng thời lượng nên có (giây). Kiểu đổi đồ/showcase: 8–16 giây nhịp gọn giữ chân kênh AI affiliate. */
export const STYLE_RANGE: Record<Style, [number, number]> = {
  dance: [8, 20], vlog: [12, 20], walk: [12, 20], looks: [8, 16], showcase: [8, 16],
};
export const MEDIA_SOURCES = ['flow', 'real_photo'] as const;
export const REF_OUTFIT_MODES = ['shop', 'inspo'] as const;
export type RefOutfitMode = (typeof REF_OUTFIT_MODES)[number];
export const PURPOSES = ['hook', 'content', 'product', 'cta'] as const;
export const PURPOSE_LABELS: Record<(typeof PURPOSES)[number], string> = {
  hook: 'Mở đầu', content: 'Nội dung', product: 'Sản phẩm', cta: 'Kết',
};
export const HOOK_MOTIONS = ['hand_wave', 'curtain_open', 'heel_kick', 'garment_play', 'quick_wave'] as const;
export type HookMotionId = (typeof HOOK_MOTIONS)[number];

export const TEXT_PRESETS = ['none', 'outline', 'shadow', 'box_dark', 'box_light', 'box_yellow'] as const;
export type TextPreset = (typeof TEXT_PRESETS)[number];
export const TEXT_PRESET_LABELS: Record<TextPreset, string> = {
  none: 'Không nền',
  outline: 'Viền đen',
  shadow: 'Đổ bóng',
  box_dark: 'Nền đen',
  box_light: 'Nền trắng',
  box_yellow: 'Nền vàng',
};
export const TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

/** Vị trí và kiểu chữ trên khung hình dọc 1080×1920. Tọa độ x, y là tâm khối chữ theo tỉ lệ 0..1. */
export const TextStyleSchema = z.object({
  x: z.number().min(0.05).max(0.95),
  y: z.number().min(0.05).max(0.95),
  size: z.number().int().min(36).max(160),
  maxWidth: z.number().min(0.3).max(0.96),
  align: z.enum(TEXT_ALIGNS),
  rotate: z.number().min(-45).max(45),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  preset: z.enum(TEXT_PRESETS),
  bold: z.boolean().default(true),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

/** Kiểu chữ mặc định: đặt phía trên đầu nhân vật để dễ đọc và không che mất người hay trang phục. */
export function defaultTextStyle(sceneIndex: number): TextStyle {
  return sceneIndex === 0
    ? { x: 0.5, y: 0.14, size: 100, maxWidth: 0.87, align: 'center', rotate: 0, color: '#FFFFFF', preset: 'outline', bold: true }
    : { x: 0.5, y: 0.14, size: 72, maxWidth: 0.85, align: 'center', rotate: 0, color: '#FFFFFF', preset: 'outline', bold: true };
}

/** Một lớp chữ trên thanh timeline theo từng frame (30 FPS) kiểu CapCut. */
export const TextClipSchema = z.object({
  id: z.string().min(1).max(64),
  text: z.string().max(300),
  startFrame: z.number().int().min(0).max(FPS * 600),
  endFrame: z.number().int().min(1).max(FPS * 600),
  style: TextStyleSchema,
}).refine((c) => c.endFrame > c.startFrame, { message: 'endFrame phải lớn hơn startFrame' });
export type TextClip = z.infer<typeof TextClipSchema>;

/** Tạo lớp chữ mới tại frame con trỏ hiện tại, dài mặc định 3 giây (tối thiểu 5 frame). */
export function newTextClip(startFrame: number, videoFrames: number): TextClip {
  const safeTotal = Math.max(10, videoFrames);
  const start = Math.max(0, Math.min(startFrame, safeTotal - 5));
  const end = Math.min(safeTotal, Math.max(start + 5, start + 3 * FPS));
  return {
    id: crypto.randomUUID(),
    text: 'Nhập chữ…',
    startFrame: start,
    endFrame: end,
    style: { x: 0.5, y: 0.5, size: 84, maxWidth: 0.84, align: 'center', rotate: 0, color: '#FFFFFF', preset: 'outline', bold: true },
  };
}

/** Định dạng frame sang timecode chuẩn `MM:SS:FF` (30 FPS). */
export function formatTimecode(frame: number): string {
  const f = Math.max(0, Math.round(frame));
  const totalSec = Math.floor(f / FPS);
  const ff = f % FPS;
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}

/** Tách chuỗi có *từ nổi bật* thành từng đoạn để hiển thị giống nhau ở giao diện xem trước và khi xuất video. */
export function parseTextRuns(text: string): { text: string; highlight: boolean }[] {
  const runs: { text: string; highlight: boolean }[] = [];
  const re = /\*([^*]+)\*/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) runs.push({ text: text.slice(last, idx), highlight: false });
    runs.push({ text: m[1], highlight: true });
    last = idx + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), highlight: false });
  return runs;
}

/** Màu chữ nổi bật cho *từ* sao cho luôn tương phản tốt với màu nền và màu chữ chính. */
export function highlightColorFor(style: Pick<TextStyle, 'color' | 'preset'>): string {
  const c = style.color.toUpperCase();
  if (style.preset === 'box_yellow' || style.preset === 'box_light') return '#E11D48';
  if (style.preset === 'none') {
    const r = Number.parseInt(c.slice(1, 3), 16), g = Number.parseInt(c.slice(3, 5), 16), b = Number.parseInt(c.slice(5, 7), 16);
    if (0.299 * r + 0.587 * g + 0.114 * b < 110) return '#E11D48';
  }
  if (c === '#FFE500' || c === '#FACC15') return '#FFFFFF';
  return '#FFE500';
}

// Các trường có .default() để bản nháp lưu từ phiên bản cũ vẫn đọc được.
// Bản nháp cũ có imagePrompt + motionPrompt thay vì videoPrompt: ghép lại để prompt không biến mất.
const legacyPrompt = (s: unknown) => {
  if (!s || typeof s !== 'object' || 'videoPrompt' in s) return s;
  const o = s as Record<string, unknown>;
  const joined = [o.imagePrompt, o.motionPrompt].filter((x) => typeof x === 'string' && x.trim()).join(' ').slice(0, 2000);
  return joined ? { ...o, videoPrompt: joined } : s;
};
export const SceneSchema = z.preprocess(legacyPrompt, z.object({
  id: z.string().min(1).max(64),
  assetId: uuid.nullable(), // null: cảnh chưa có ảnh/clip (vừa được AI viết kịch bản)
  durationFrames: z.number().int().min(FPS / 2).max(FPS * 120),
  motion: z.enum(MOTIONS),
  /** Hiệu ứng zoom hậu kỳ cho clip video (kiểu CapCut): 'auto' tự chọn theo vị trí & kiểu video. */
  videoZoom: z.enum(VIDEO_ZOOMS).catch('auto').default('auto'),
  fit: z.enum(FITS),
  text: z.string().max(300).default(''),
  /** Chữ bồi tùy chọn ở nửa sau cảnh Hook (không bắt buộc — để trống nếu câu Hook đã trọn ý). */
  subText: z.string().max(120).catch('').default(''),
  /** Kiểu diễn mở đầu toàn thân đang chọn cho cảnh Hook. */
  hookMotion: z.enum(HOOK_MOTIONS).nullable().catch(null).default(null),
  purpose: z.enum(PURPOSES).default('content'),
  videoPrompt: z.string().max(2000).default(''), // prompt cho Google Flow
  showsProduct: z.boolean().default(false),
  /** 'real_photo': cảnh cận chất vải dùng ảnh/clip quay thật thay vì clip Flow. */
  mediaSource: z.enum(MEDIA_SOURCES).catch('flow').default('flow'),
  /** Món phối kèm, giày, túi, tóc của look này (tiếng Anh) để ghép ảnh khung đầu (Try-On). */
  stylingNote: z.string().transform((s) => s.slice(0, 1000)).catch('').default(''),
  /** Tóm tắt outfit + phụ kiện bằng tiếng Việt để người dùng duyệt gu nhanh trước khi ghép ảnh. */
  stylingSummary: z.string().transform((s) => s.slice(0, 500)).catch('').default(''),
  /** 2–3 mã màu hex (#RRGGBB) chủ đạo của look để kiểm tra độ ăn nhập bảng màu. */
  palette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(3).catch([]).default([]),
  /** Nhãn chủ đề nhỏ cạnh hông (XUÂN, THU/ĐÔNG → TẾT…). */
  tag: z.string().max(40).catch('').default(''),
  /** Ảnh outfit mẫu (từ shop hoặc ảnh tham khảo) để chép nguyên bộ phối sang nhân vật (Outfit Transfer). */
  refOutfitId: uuid.nullable().catch(null).default(null),
  /** 'shop': ảnh mẫu của chính shop (2 ảnh: nhân vật + ảnh shop); 'inspo': ảnh phối tham khảo từ nguồn khác (3 ảnh). */
  refOutfitMode: z.enum(REF_OUTFIT_MODES).catch('shop').default('shop'),
  /** Cỡ cảnh quay/ghép ảnh: 'full' (toàn thân) hoặc 'medium' (trung cảnh từ ngang đùi lên để đổi nhịp thị giác). */
  shotSize: z.enum(SHOT_SIZES).catch('full').default('full'),
  /** Bối cảnh riêng của cảnh này (tiếng Anh/Việt) khi bật chế độ Đa bối cảnh; để trống sẽ theo bối cảnh chung. */
  sceneSetting: z.string().max(300).catch('').default(''),
}));

export const DraftSchema = z.object({
  scenes: z.array(SceneSchema).max(200),
  textClips: z.array(TextClipSchema).max(200).default([]),
  /** true: lớp chữ do app tự sinh từ kịch bản, tự tính lại khi đổi thời lượng cảnh. Sửa tay trong màn Edit thì thành false. */
  textAuto: z.boolean().default(false),
  /** Câu kêu gọi bình luận ở 1,5 giây cuối (mọi kiểu video). */
  ctaText: z.string().max(80).default(''),
  /** 3 phương án hook do AI gợi ý để chọn nhanh ở cảnh mở đầu. */
  hookOptions: z.array(z.string().max(150)).max(5).default([]),
  music: z.object({ assetId: uuid, volume: z.number().min(0).max(1) }).nullable(),
  topic: z.string().max(500).default(''),
  style: z.enum(STYLES).default('vlog'),
  setting: z.string().max(300).default(''), // bối cảnh do người dùng chọn; trống thì AI tự chọn
  /** true: review ở ngoài, prompt ghép đồ thay nền ảnh Master bằng `setting`. false: giữ nguyên nền ảnh Master. */
  outdoor: z.boolean().default(false),
  /** true: bật Format Phản biện ❌/✅ + Đa bối cảnh đời thật từng cảnh + Xen kẽ Toàn thân/Trung cảnh. */
  multiScene: z.boolean().catch(false).default(false),
  /** Kiểu dance: true là một clip liền sửa từ video dance mẫu (Flow video-to-video); false là AI tự viết 4–5 cảnh. */
  motionRef: z.boolean().catch(true).default(true),
  characterId: uuid.nullable().default(null),
  productIds: z.array(uuid).max(10).default([]),
  /** Ảnh outfit mẫu chọn trước khi viết kịch bản, theo thứ tự STYLE 01–03 (kiểu khác chỉ dùng ảnh đầu). */
  lookRefIds: z.array(uuid).max(3).catch([]).default([]),
  caption: z.string().max(2200).default(''),
  /** 3–4 phương án caption ngắn tự nhiên theo nhiều màu sắc để chọn nhanh. */
  captionOptions: z.array(z.string().max(300)).max(5).default([]),
  hashtags: z.array(z.string().max(60)).max(30).default([]),
});
export type Scene = z.infer<typeof SceneSchema>;
export type Draft = z.infer<typeof DraftSchema>;
export const isMotionDance = (d: Pick<Draft, 'style' | 'motionRef'>) => d.style === 'dance' && d.motionRef;
export const EMPTY_DRAFT: Draft = DraftSchema.parse({ scenes: [], music: null });

export type MediaInfo = { id: string; kind: 'image' | 'video' | 'audio'; width: number; height: number; durationMs: number | null };

/** Ảnh mẫu chính là ảnh sản phẩm, hoặc chưa có ảnh sản phẩm: chép nguyên bộ từ ảnh mẫu ('shop'); còn lại là phối tham khảo ('inspo'). */
export const refModeFor = (refId: string | null, productRefIds: string[]): RefOutfitMode =>
  refId && productRefIds.length && !productRefIds.includes(refId) ? 'inspo' : 'shop';

/**
 * Dance theo video mẫu không cần kịch bản: tự có sẵn một cảnh, outfit và sản phẩm của cảnh đi theo lựa chọn ở bước 1.
 * Cảnh không có videoPrompt nên dài đúng bằng clip thả vào và không bị cắt đầu khi dựng, giữ khớp nhạc.
 * Đang có cảnh viết theo kịch bản thì để yên; rời kiểu này thì bỏ cảnh nhảy còn trống.
 */
export function syncMotionDance(d: Draft, productRefIds: string[]): Draft {
  if (!isMotionDance(d)) {
    const untouched = d.scenes.length === 1 && d.scenes.every((s) => s.purpose === 'hook' && !s.assetId && !s.videoPrompt && !s.text);
    return untouched ? { ...d, scenes: [] } : d;
  }
  if (d.scenes.some((s) => s.videoPrompt.trim())) return d;
  const refOutfitId = d.lookRefIds[0] ?? null;
  const scenes: Scene[] = d.scenes.length ? d.scenes : [{ ...blankScene(), purpose: 'hook', durationFrames: 10 * FPS }]; // 10 giây chỉ là số tạm khi chưa có clip
  return { ...d, scenes: scenes.map((s) => ({ ...s, refOutfitId, refOutfitMode: refModeFor(refOutfitId, productRefIds), showsProduct: d.productIds.length > 0 })) };
}

export const totalFrames = (scenes: Scene[]) => scenes.reduce((s, c) => s + c.durationFrames, 0);
const half = (sec: number) => Math.round(sec * 2) / 2;

/** Thời lượng mỗi ảnh khi thả `count` tệp vào video đang dài `existingSec` giây: chia đều phần còn thiếu tới ~28 giây. */
export function imageSeconds(count: number, existingSec: number) {
  return Math.min(5, Math.max(2, half((TARGET_SEC - existingSec) / Math.max(1, count))));
}

/** Cảnh mới cho một tệp vừa thêm. `index` là vị trí của cảnh trong video, dùng để xoay vòng kiểu chuyển động. */
export function newScene(media: MediaInfo, index: number, imageSec: number): Scene {
  return {
    ...blankScene(),
    assetId: media.id,
    durationFrames: Math.max(FPS / 2, Math.round(imageSec * FPS)),
    ...mediaDefaults(media, index), // clip: thay bằng độ dài của clip
  };
}

export function blankScene(): Scene {
  return SceneSchema.parse({ id: crypto.randomUUID(), assetId: null, durationFrames: 3 * FPS, motion: 'zoom_in', fit: 'cover', text: '' });
}

/** Chuyển động và cách đặt khung hợp với tệp vừa gắn vào cảnh thứ `index`. */
export function mediaDefaults(media: MediaInfo, index: number): Partial<Scene> & Pick<Scene, 'motion' | 'fit'> {
  return {
    motion: media.kind === 'video' ? 'none' : MOTIONS[index % 4], // 4 kiểu đầu: phóng, lia phải, thu, lia trái
    fit: media.width / media.height >= 0.9 ? 'contain' : 'cover', // ảnh ngang/vuông: giữ trọn, nền mờ
    // Clip từ Flow: cảnh dài đúng bằng clip (tối đa 15 giây) thay vì thời lượng kịch bản đoán trước.
    ...(media.kind === 'video' && media.durationMs ? { durationFrames: Math.max(FPS / 2, Math.round(Math.min(15, media.durationMs / 1000) * FPS)) } : {}),
  };
}

export const EXT_KIND: Record<string, 'image' | 'video' | 'audio'> = {
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image',
  mp4: 'video', mov: 'video', m4v: 'video', webm: 'video',
  mp3: 'audio', m4a: 'audio', aac: 'audio', wav: 'audio', ogg: 'audio',
};
export const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');

/** Lỗi định dạng nói bằng lời thường; null nếu phần mở rộng được hỗ trợ. */
export function extError(fileName: string): string | null {
  const ext = extOf(fileName);
  if (EXT_KIND[ext]) return null;
  if (ext === 'heic' || ext === 'heif')
    return `"${fileName}" là ảnh HEIC của iPhone, app chưa đọc được. Hãy chuyển sang JPG (trên iPhone: Cài đặt → Camera → Định dạng → Tương thích nhất).`;
  return `"${fileName}" không phải ảnh, clip hay nhạc mà app đọc được. Hỗ trợ: JPG, PNG, WEBP, MP4, MOV, WEBM, MP3, M4A, WAV.`;
}
