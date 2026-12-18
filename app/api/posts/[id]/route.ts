import { deletePost } from '@/lib/db';

export async function DELETE(_req: Request, ctx: RouteContext<'/api/posts/[id]'>) {
  const { id } = await ctx.params;
  if (!deletePost(id)) return Response.json({ error: 'Không tìm thấy bài đăng.' }, { status: 404 });
  return Response.json({ ok: true });
}
