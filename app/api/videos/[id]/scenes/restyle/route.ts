import { z } from 'zod';
import { products, toProductInfo, video } from '@/lib/db';
import { STYLES } from '@/lib/draft';
import { generate } from '@/lib/gemini';
import { UserError } from '@/lib/media';
import { buildRestylePrompt, parseRestyle } from '@/lib/script';

const SceneBrief = z.object({
  text: z.string().max(300).default(''),
  stylingSummary: z.string().max(500).default(''),
  stylingNote: z.string().max(1000).default(''),
  tag: z.string().max(40).default(''),
});

const Body = z.object({
  topic: z.string().max(500).default(''),
  style: z.enum(STYLES),
  setting: z.string().max(300).default(''),
  productIds: z.array(z.uuid()).max(10).default([]),
  current: SceneBrief,
  others: z.array(SceneBrief).max(20).default([]),
  note: z.string().max(200).optional(),
});

// Gợi ý lại outfit cho RIÊNG 1 cảnh bằng Gemini, không đụng tới các cảnh còn lại.
export async function POST(req: Request, ctx: RouteContext<'/api/videos/[id]/scenes/restyle'>) {
  const v = video((await ctx.params).id);
  if (!v) return Response.json({ error: 'Không tìm thấy video.' }, { status: 404 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Dữ liệu cảnh không hợp lệ.' }, { status: 400 });

  const { topic, style, setting, productIds, current, others, note } = body.data;
  const prompt = buildRestylePrompt({
    topic: topic.trim() || v.title,
    style,
    setting,
    current,
    others,
    products: products(v.project_id).filter((p) => productIds.includes(p.id)).map(toProductInfo),
    note,
  });

  try {
    for (let attempt = 0; ; attempt++) {
      const parsed = parseRestyle(await generate(prompt));
      if ('result' in parsed) return Response.json(parsed.result);
      if (attempt === 1) return Response.json({ error: 'Gemini trả kết quả chưa đúng khuôn. Hãy bấm thử lại.' }, { status: 502 });
    }
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    console.error('restyle failed', e);
    return Response.json({ error: 'Không gợi ý được outfit mới. Hãy thử lại.' }, { status: 500 });
  }
}
