// Đưa một tệp vào thư viện của kênh: ghi ra đĩa (giới hạn dung lượng), kiểm tra bằng ffprobe, lưu vào DB.
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { type Asset, DATA_DIR, insertAsset, now } from './db';
import type { InlineImage } from './gemini';
import { importFile, UserError } from './media';

/** `fileName` phải có phần mở rộng được hỗ trợ (kiểm bằng extError trước). Lỗi thì dọn sạch thư mục tạm. */
export async function addAsset(projectId: string, fileName: string, body: ReadableStream | globalThis.ReadableStream, maxBytes: number) {
  const id = crypto.randomUUID();
  const dir = path.join(DATA_DIR, 'media', projectId, id);
  const src = path.join(dir, `original${path.extname(fileName).toLowerCase()}`);
  mkdirSync(dir, { recursive: true });
  try {
    let size = 0;
    const limit = new Transform({
      transform(chunk, _enc, cb) {
        size += chunk.length;
        cb(size > maxBytes ? new UserError(`"${fileName}" lớn hơn ${Math.round(maxBytes / 1024 ** 2)} MB.`) : null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(body as ReadableStream), limit, createWriteStream(src));
    const m = await importFile(DATA_DIR, src, fileName);
    const a: Asset = {
      id, project_id: projectId, kind: m.kind, file_name: fileName, path: m.path, thumb_path: m.thumbPath,
      width: m.width, height: m.height, duration_ms: m.durationMs, created_at: now(),
    };
    insertAsset(a);
    return a;
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

const IMAGE_MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
// Gemini nhận tối đa 20 MB mỗi lần gọi (tính cả base64); tối đa 4 ảnh × 3 MB vẫn lọt. Ảnh gốc nặng hơn thì gửi ảnh nhỏ.
const MAX_INLINE_BYTES = 3 * 1024 ** 2;

/** Đọc ảnh trong thư viện để gửi kèm cho Gemini. Trả về null nếu không phải ảnh hoặc tệp không còn. */
export function inlineImage(a: Asset | undefined): InlineImage | null {
  if (a?.kind !== 'image') return null;
  for (const rel of [a.path, a.thumb_path]) {
    const file = rel && path.join(DATA_DIR, rel);
    const mimeType = file && IMAGE_MIME[path.extname(file).toLowerCase()];
    if (mimeType && existsSync(file) && statSync(file).size <= MAX_INLINE_BYTES) return { mimeType, data: readFileSync(file).toString('base64') };
  }
  return null;
}
