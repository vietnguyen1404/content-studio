import { z } from 'zod';
import { createLibItem, project } from '@/lib/db';

const Table = z.enum(['character', 'product']);
const Body = z.object({ projectId: z.uuid(), name: z.string().trim().min(1).max(100) });

export async function POST(req: Request, ctx: RouteContext<'/api/library/[table]'>) {
  const table = Table.safeParse((await ctx.params).table);
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!table.success || !body.success || !project(body.data.projectId)) return Response.json({ error: 'Hãy nhập tên.' }, { status: 400 });
  return Response.json({ id: createLibItem(table.data, body.data.projectId, body.data.name) });
}
