import { existsSync } from 'node:fs';
import path from 'node:path';
import { createRender, DATA_DIR, render } from '@/lib/db';
import { enqueueRender } from '@/lib/render';

// Làm nét một lần xuất đã xong thành một lần xuất mới: bản gốc giữ nguyên, bản mới vẫn sửa chữ được ở màn Edit.
export async function POST(_req: Request, ctx: RouteContext<'/api/renders/[id]/enhance'>) {
  const r = render((await ctx.params).id);
  if (r?.status !== 'done') return Response.json({ error: 'Chưa có video xuất hoàn chỉnh để làm nét.' }, { status: 404 });
  if (r.enhanced_from) return Response.json({ error: 'Video này đã được làm nét rồi.' }, { status: 400 });
  // Phải là bản chưa in chữ: dùng bản có chữ thì chữ sẽ bị in hai lần.
  if (!existsSync(path.join(DATA_DIR, 'renders', r.video_id, `${r.id}.mp4`)))
    return Response.json({ error: 'Không tìm thấy tệp video gốc trên máy. Hãy bấm "Xuất lại video".' }, { status: 404 });
  const id = createRender(r.video_id, r.timeline, r.id);
  enqueueRender(id);
  return Response.json({ id });
}
