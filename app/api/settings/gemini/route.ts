import { z } from 'zod';
import { clearKey, hasKey, setKey } from '@/lib/gemini';
import { UserError } from '@/lib/media';

export function GET() {
  return Response.json({ connected: hasKey() });
}

export async function POST(req: Request) {
  const body = z.object({ apiKey: z.string().trim().min(10).max(200) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Hãy dán API key.' }, { status: 400 });
  try {
    await setKey(body.data.apiKey);
    return Response.json({ connected: true });
  } catch (e) {
    return Response.json({ error: e instanceof UserError ? e.message : 'Không kiểm tra được key.' }, { status: 400 });
  }
}

export function DELETE() {
  clearKey();
  return Response.json({ connected: hasKey() });
}
