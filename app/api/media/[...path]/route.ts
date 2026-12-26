// Phát và tải tệp trong thư mục dữ liệu. Hỗ trợ Range vì Safari cần nó để phát video.
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { DATA_DIR } from '@/lib/db';
import { EXT_KIND } from '@/lib/draft';
import { MEDIA_TYPES, servablePath } from '@/lib/http';
import { starFreeImage } from '@/lib/media';

export async function GET(req: Request, ctx: RouteContext<'/api/media/[...path]'>) {
  let file = servablePath(DATA_DIR, (await ctx.params).path);
  let download = new URL(req.url).searchParams.get('download');
  // Ảnh tải về là để đưa vào Flow: gỡ sẵn ngôi sao, nếu không sao sẽ dính vào clip.
  if (file && download && EXT_KIND[path.extname(file).slice(1).toLowerCase()] === 'image') {
    const clean = await starFreeImage(file).catch((e) => { console.error('Không gỡ được ngôi sao trên ảnh:', e); return file!; });
    if (clean !== file) download = download.replace(/\.\w+$/, '') + path.extname(clean);
    file = clean;
  }
  let size: number;
  try { size = file ? statSync(file).size : -1; } catch { size = -1; }
  if (!file || size < 0) return new Response('Not found', { status: 404 });

  const headers = new Headers({ 'Content-Type': MEDIA_TYPES[path.extname(file).toLowerCase()], 'Accept-Ranges': 'bytes' });
  if (download) headers.set('Content-Disposition', `attachment; filename="video.mp4"; filename*=UTF-8''${encodeURIComponent(download)}`);

  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  let [start, end] = [0, size - 1];
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  headers.set('Content-Length', String(end - start + 1));
  const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
  return new Response(body, { status: m && (m[1] || m[2]) ? 206 : 200, headers });
}
