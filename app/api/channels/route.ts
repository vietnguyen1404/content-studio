import { z } from 'zod';
import { createProject } from '@/lib/db';

const Body = z.object({
  name: z.string().trim().min(1).max(100),
  platforms: z.array(z.enum(['tiktok', 'facebook_reels', 'youtube_shorts'])).max(3),
});

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Hãy nhập tên kênh.' }, { status: 400 });
  return Response.json({ id: createProject(body.data.name, body.data.platforms) });
}
