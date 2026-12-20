import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { asset, DATA_DIR, products, toProductInfo, video } from '@/lib/db';
import { REF_OUTFIT_MODES } from '@/lib/draft';
import { generate, type InlineImage } from '@/lib/gemini';
import { UserError } from '@/lib/media';
import { buildDescribeOutfitPrompt, parseRestyle } from '@/lib/script';

const Body = z.object({
  refOutfitId: z.uuid(),
  mode: z.enum(REF_OUTFIT_MODES),
  topic: z.string().max(500).default(''),
  setting: z.string().max(300).default(''),
  productId: z.uuid().nullable().optional(),
});

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};

function readInlineImage(relPath: string): InlineImage | null {
  const abs = path.join(DATA_DIR, relPath);
  if (!existsSync(abs)) return null;
  const ext = path.extname(abs).toLowerCase();
  return { mimeType: MIME[ext] ?? 'image/jpeg', data: readFileSync(abs).toString('base64') };
}

// Dùng Gemini Vision đọc ảnh outfit mẫu (shop / Pinterest) để viết chữ, bảng màu và tóm tắt khớp 100% ảnh thật.
export async function POST(req: Request, ctx: RouteContext<'/api/videos/[id]/scenes/describe-outfit'>) {
  const v = video((await ctx.params).id);
  if (!v) return Response.json({ error: 'Không tìm thấy video.' }, { status: 404 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Thiếu ảnh outfit mẫu hợp lệ.' }, { status: 400 });

  const ref = asset(body.data.refOutfitId);
  if (!ref || ref.project_id !== v.project_id || ref.kind !== 'image') {
    return Response.json({ error: 'Không tìm thấy ảnh outfit mẫu của kênh này.' }, { status: 404 });
  }
  const refImg = readInlineImage(ref.thumb_path || ref.path);
  if (!refImg) return Response.json({ error: 'Không đọc được tệp ảnh trên máy.' }, { status: 404 });

  const prod = body.data.productId ? products(v.project_id).find((p) => p.id === body.data.productId) : undefined;
  const images: InlineImage[] = [];
  if (body.data.mode === 'inspo' && prod) {
    const firstProdRefId = (JSON.parse(prod.ref_ids) as string[])[0];
    const prodAsset = firstProdRefId ? asset(firstProdRefId) : undefined;
    const prodImg = prodAsset ? readInlineImage(prodAsset.thumb_path || prodAsset.path) : null;
    if (prodImg) images.push(prodImg);
  }
  images.push(refImg);

  const prompt = buildDescribeOutfitPrompt({
    topic: body.data.topic.trim() || v.title,
    mode: images.length >= 2 ? body.data.mode : 'shop',
    setting: body.data.setting,
    product: prod ? toProductInfo(prod) : undefined,
  });

  try {
    for (let attempt = 0; ; attempt++) {
      const parsed = parseRestyle(await generate(prompt, images));
      if ('result' in parsed) return Response.json(parsed.result);
      if (attempt === 1) return Response.json({ error: 'Gemini đọc ảnh chưa đúng khuôn JSON. Hãy thử lại.' }, { status: 502 });
    }
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    console.error('describe-outfit failed', e);
    return Response.json({ error: 'Không đọc được ảnh outfit mẫu. Hãy thử lại.' }, { status: 500 });
  }
}
