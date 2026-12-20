import { z } from 'zod';
import { clearSearchKey, getSerpApiQuota, searchStatus, setSearchKey } from '@/lib/image-search';
import { UserError } from '@/lib/media';

const Provider = z.enum(['serpapi', 'serper']);

export async function GET() {
  const status = searchStatus();
  let quota = null;
  if (status.serpapi) {
    try { quota = await getSerpApiQuota(); } catch { /* không làm hỏng trang cài đặt nếu mất mạng */ }
  }
  return Response.json({ ...status, quota });
}

export async function POST(req: Request) {
  const body = z.object({
    provider: Provider,
    apiKey: z.string().trim().min(10).max(200),
  }).safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Hãy dán API key hợp lệ.' }, { status: 400 });
  try {
    const quota = await setSearchKey(body.data.provider, body.data.apiKey);
    return Response.json({ ...searchStatus(), quota });
  } catch (e) {
    return Response.json({ error: e instanceof UserError ? e.message : 'Không kiểm tra được key.' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = z.object({ provider: Provider.optional() }).safeParse(raw ?? {});
  clearSearchKey(parsed.success ? parsed.data.provider : undefined);
  return Response.json(searchStatus());
}
