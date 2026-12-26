import { z } from 'zod';
import { asset, deleteLibItem, libItem, updateLibItem } from '@/lib/db';

const Table = z.enum(['character', 'product']);
const Body = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(2000),
  link: z.string().max(2000),
  price: z.string().max(100),
  facts: z.string().max(3000),
  avoid: z.string().max(3000),
  refIds: z.array(z.uuid()).max(20),
  inFlow: z.boolean(),
  visual_spec: z.string().max(1000),
  brand: z.string().max(60),
  masterId: z.uuid().nullable(),
  homeId: z.uuid().nullable(),
  danceMasterId: z.uuid().nullable(),
}).partial();

// Tự lưu từ trang Thư viện. Ảnh tham chiếu phải là ảnh của cùng kênh.
export async function PATCH(req: Request, ctx: RouteContext<'/api/library/[table]/[id]'>) {
  const { table: t, id } = await ctx.params;
  const table = Table.safeParse(t);
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!table.success || !body.success) return Response.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });
  const item = libItem<{ project_id: string }>(table.data, id);
  if (!item) return Response.json({ error: 'Không tìm thấy.' }, { status: 404 });
  const { refIds, inFlow, masterId, homeId, danceMasterId, ...rest } = body.data;
  const bad = (r: string | null | undefined) => { if (!r) return false; const a = asset(r); return !a || a.project_id !== item.project_id || a.kind !== 'image'; };
  if (refIds?.some(bad) || bad(masterId) || bad(homeId) || bad(danceMasterId))
    return Response.json({ error: 'Ảnh tham chiếu không hợp lệ.' }, { status: 400 });
  updateLibItem(table.data, id, {
    ...rest,
    ...(refIds && { ref_ids: JSON.stringify(refIds) }),
    ...(inFlow !== undefined && { in_flow: inFlow ? '1' : '0' }),
    ...(masterId !== undefined && { master_id: masterId }),
    ...(homeId !== undefined && { home_id: homeId }),
    ...(danceMasterId !== undefined && { dance_master_id: danceMasterId }),
  });
  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: RouteContext<'/api/library/[table]/[id]'>) {
  const { table, id } = await ctx.params;
  const t = Table.safeParse(table);
  if (!t.success) return Response.json({ error: 'Không tìm thấy.' }, { status: 404 });
  deleteLibItem(t.data, id);
  return Response.json({ ok: true });
}
