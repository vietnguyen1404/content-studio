import { createRender, video } from '@/lib/db';
import { DraftSchema } from '@/lib/draft';
import { enqueueRender, resolveFiles } from '@/lib/render';

// Chụp lại bản nháp hiện tại rồi xếp hàng dựng: sửa tiếp trong lúc dựng không ảnh hưởng lần xuất này.
export async function POST(_req: Request, ctx: RouteContext<'/api/videos/[id]/render'>) {
  const { id } = await ctx.params;
  const v = video(id);
  if (!v) return Response.json({ error: 'Không tìm thấy video.' }, { status: 404 });
  const draft = DraftSchema.parse(JSON.parse(v.draft));
  if (!draft.scenes.length) return Response.json({ error: 'Hãy thêm ít nhất một ảnh hoặc clip.' }, { status: 400 });
  const res = resolveFiles(draft, v.project_id);
  if ('error' in res) return Response.json({ error: res.error }, { status: 400 });
  const renderId = createRender(id, v.draft);
  enqueueRender(renderId);
  return Response.json({ id: renderId });
}
