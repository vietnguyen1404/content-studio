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
  pan_right: 'Lia sang phải',
  pan_up: 'Lia lên',
  pan_down: 'Lia xuống',
  none: 'Đứng yên',
};

export const FITS = ['cover', 'contain'] as const;
export type Fit = (typeof FITS)[number];
export const FIT_LABELS: Record<Fit, string> = {
  cover: 'Lấp đầy khung',
  contain: 'Giữ trọn ảnh, nền mờ',
};

const uuid = z.uuid();
export const STYLES = ['dance', 'vlog', 'walk', 'looks'] as const;
export type Style = (typeof STYLES)[number];
export const STYLE_LABELS: Record<Style, string> = { dance: 'Nhảy theo trend TikTok', vlog: 'Daily vlog', walk: 'Dạo phố khoe outfit', looks: 'Một món, nhiều cách phối' };
export const PURPOSES = ['hook', 'content', 'product', 'cta'] as const;
export const PURPOSE_LABELS: Record<(typeof PURPOSES)[number], string> = {
  hook: 'Mở đầu', content: 'Nội dung', product: 'Sản phẩm', cta: 'Kết',
};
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
  fit: z.enum(FITS),
  text: z.string().max(300),
  purpose: z.enum(PURPOSES).default('content'),
  videoPrompt: z.string().max(2000).default(''), // prompt cho Google Flow
  showsProduct: z.boolean().default(false),
}));
export const DraftSchema = z.object({
  scenes: z.array(SceneSchema).max(200),
  music: z.object({ assetId: uuid, volume: z.number().min(0).max(1) }).nullable(),
  topic: z.string().max(500).default(''),
  style: z.enum(STYLES).default('vlog'), // kiểu nhảy cần chép động tác từ video mẫu, Flow không làm được (thử 2026-12-12)
  setting: z.string().max(300).default(''), // bối cảnh do người dùng chọn; trống thì AI tự chọn
  characterId: uuid.nullable().default(null),
  productIds: z.array(uuid).max(10).default([]),
  caption: z.string().max(2200).default(''),
  hashtags: z.array(z.string().max(60)).max(30).default([]),
});
export type Scene = z.infer<typeof SceneSchema>;
export type Draft = z.infer<typeof DraftSchema>;
export const EMPTY_DRAFT: Draft = DraftSchema.parse({ scenes: [], music: null });

export type MediaInfo = { id: string; kind: 'image' | 'video' | 'audio'; width: number; height: number; durationMs: number | null };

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
