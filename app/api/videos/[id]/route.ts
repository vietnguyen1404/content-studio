import { z } from 'zod';
import { deleteVideo, renders, updateVideo, video } from '@/lib/db';
import { DraftSchema } from '@/lib/draft';

const Body = z.object({ title: z.string().trim().min(1).max(200).optional(), draft: DraftSchema.optional() });

// Tự lưu từ trình soạn. Tệp trong bản nháp được kiểm tra quyền sở hữu lúc xuất video.
export async function PATCH(req: Request, ctx: RouteContext<'/api/videos/[id]'>) {
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });
  const draft = body.data.draft && JSON.stringify(body.data.draft);
  if (!updateVideo(id, { title: body.data.title, draft })) return Response.json({ error: 'Không tìm thấy video.' }, { status: 404 });
  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: RouteContext<'/api/videos/[id]'>) {
  const { id } = await ctx.params;
  if (!video(id)) return Response.json({ error: 'Không tìm thấy video.' }, { status: 404 });
  // Đang xuất mà xóa thì tiến trình dựng ghi vào video không còn tồn tại.
  if (renders(id).some((r) => r.status === 'queued' || r.status === 'processing'))
    return Response.json({ error: 'Video đang được xuất. Hãy dừng hoặc chờ xuất xong rồi xóa.' }, { status: 409 });
  deleteVideo(id);
  return Response.json({ ok: true });
}
