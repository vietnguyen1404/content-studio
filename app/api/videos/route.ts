import { z } from 'zod';
import { createVideo, project } from '@/lib/db';

export async function POST(req: Request) {
  const body = z.object({ projectId: z.uuid() }).safeParse(await req.json().catch(() => null));
  if (!body.success || !project(body.data.projectId)) return Response.json({ error: 'Không tìm thấy kênh.' }, { status: 404 });
  const title = `Video ${new Date().toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`;
  return Response.json({ id: createVideo(body.data.projectId, title) });
}
