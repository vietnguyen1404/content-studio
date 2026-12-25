import { z } from 'zod';
import { characters, products, project, recentLooks, toCharacterInfo, toProductInfo, video } from '@/lib/db';
import { STYLES } from '@/lib/draft';
import { generate } from '@/lib/gemini';
import { UserError } from '@/lib/media';
import { buildScriptPrompt, parseScript } from '@/lib/script';

const Body = z.object({
  topic: z.string().trim().min(3).max(500),
  style: z.enum(STYLES),
  setting: z.string().max(300),
  seconds: z.number().int().min(8).max(90),
  characterId: z.uuid().nullable(),
  productIds: z.array(z.uuid()).max(10),
});

// Viết kịch bản bằng Gemini. Không lưu: giao diện áp kết quả vào bản nháp rồi tự lưu.
export async function POST(req: Request, ctx: RouteContext<'/api/videos/[id]/script'>) {
  const v = video((await ctx.params).id);
  if (!v) return Response.json({ error: 'Không tìm thấy video.' }, { status: 404 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Hãy nhập chủ đề (ít nhất vài chữ).' }, { status: 400 });
  const { topic, style, setting, seconds, characterId, productIds } = body.data;
  const c = characters(v.project_id).find((c) => c.id === characterId);
  const prompt = buildScriptPrompt({
    topic, style, setting, seconds, channel: project(v.project_id)!.name, forChat: true,
    character: c && toCharacterInfo(c),
    products: products(v.project_id).filter((p) => productIds.includes(p.id)).map(toProductInfo),
    recentLooks: recentLooks(v.project_id, v.id),
  });
  try {
    for (let attempt = 0; ; attempt++) { // đọc lỗi thì thử lại một lần: model đôi khi trả JSON chưa đúng khuôn
      const parsed = parseScript(await generate(prompt));
      if ('script' in parsed) return Response.json(parsed.script);
      if (attempt === 1) return Response.json({ error: 'Gemini trả kết quả chưa đúng khuôn. Hãy bấm viết lại.' }, { status: 502 });
    }
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    console.error('script failed', e);
    return Response.json({ error: 'Không viết được kịch bản. Hãy thử lại.' }, { status: 500 });
  }
}
