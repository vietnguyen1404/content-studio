import { render } from '@/lib/db';
import { cancelRender } from '@/lib/render';

export async function GET(_req: Request, ctx: RouteContext<'/api/renders/[id]'>) {
  const r = render((await ctx.params).id);
  if (!r) return Response.json({ error: 'Không tìm thấy.' }, { status: 404 });
  const { timeline, ...rest } = r;
  return Response.json(rest);
}

export async function DELETE(_req: Request, ctx: RouteContext<'/api/renders/[id]'>) {
  cancelRender((await ctx.params).id);
  return Response.json({ ok: true });
}
