import { z } from 'zod';
import { products, updateLibItem, video } from '@/lib/db';
import { REF_OUTFIT_MODES } from '@/lib/draft';
import { importRemoteOutfitImage } from '@/lib/image-search';
import { UserError } from '@/lib/media';

const Body = z.object({
  imageUrl: z.string().url().max(2000),
  thumbUrl: z.string().url().max(2000).optional(),
  mode: z.enum(REF_OUTFIT_MODES).default('inspo'),
  /** Nếu true và có productId: lưu thêm ảnh vừa chọn vào danh sách ảnh thật của sản phẩm đó. */
  addToProduct: z.boolean().optional(),
  productId: z.uuid().nullable().optional(),
});

// Tải ảnh outfit mẫu (Pinterest) hoặc ảnh sản phẩm đã chọn về thư viện của kênh để dùng làm Start Frame / Try-On.
export async function POST(req: Request, ctx: RouteContext<'/api/videos/[id]/scenes/pick-outfit'>) {
  const v = video((await ctx.params).id);
  if (!v) return Response.json({ error: 'Không tìm thấy video.' }, { status: 404 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Thông tin ảnh không hợp lệ.' }, { status: 400 });

  try {
    const prefix = body.data.mode === 'shop' ? 'shop-outfit' : 'pinterest-outfit';
    const asset = await importRemoteOutfitImage(v.project_id, body.data.imageUrl, body.data.thumbUrl, prefix);
    let addedToProduct = false;
    if (body.data.addToProduct && body.data.productId) {
      const prod = products(v.project_id).find((p) => p.id === body.data.productId);
      if (prod) {
        const current = JSON.parse(prod.ref_ids) as string[];
        if (!current.includes(asset.id)) {
          updateLibItem('product', prod.id, { ref_ids: JSON.stringify([...current, asset.id]) });
          addedToProduct = true;
        }
      }
    }
    return Response.json({ asset, addedToProduct });
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    console.error('pick-outfit failed', e);
    return Response.json({ error: 'Không tải được ảnh đã chọn. Hãy thử ảnh khác.' }, { status: 500 });
  }
}
