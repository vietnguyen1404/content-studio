// Đưa một tệp vào thư viện của kênh: ghi ra đĩa (giới hạn dung lượng), kiểm tra bằng ffprobe, lưu vào DB.
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { type Asset, DATA_DIR, insertAsset, now } from './db';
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
