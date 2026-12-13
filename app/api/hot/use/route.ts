// "Làm video" từ một sản phẩm bán chạy: thêm sản phẩm vào thư viện (ảnh, giá, link affiliate) rồi tạo video nháp.
// Mọi lời gọi ở đây đều miễn phí (AccessTrade, tải ảnh). Gemini chỉ chạy khi người dùng bấm "Viết kịch bản".
import { z } from 'zod';
import { affiliateLink, getHot, type HotProduct, isRawLink, productPage } from '@/lib/accesstrade';
import { characters, createProduct, createVideo, project, productBySource, updateLibItem } from '@/lib/db';
import { DraftSchema } from '@/lib/draft';
import { addAsset } from '@/lib/library';
import { UserError } from '@/lib/media';

const Body = z.object({ projectId: z.uuid(), productId: z.string().regex(/^\d{5,30}$/) });
const IMAGE_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Tải ảnh chính của sản phẩm. URL lấy từ AccessTrade ở server, không nhận từ trình duyệt. Lỗi thì bỏ qua ảnh. */
async function productImage(projectId: string, p: HotProduct) {
  try {
    if (new URL(p.image).protocol !== 'https:') return null;
    const res = await fetch(p.image, { signal: AbortSignal.timeout(30_000) });
    const ext = IMAGE_EXT[res.headers.get('content-type')?.split(';')[0].trim() ?? ''];
    if (!res.ok || !res.body || !ext) return null;
    return await addAsset(projectId, `sanpham-${p.id}.${ext}`, res.body, 15 * 1024 ** 2);
  } catch (e) {
    console.error('product image failed', p.id, e);
    return null;
  }
}

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !project(body.data.projectId)) return Response.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });
  const { projectId, productId } = body.data;
  try {
    const warnings: string[] = [];
    let product = productBySource(projectId, productId);
    if (!product) {
      const p = await getHot(productId);
      if (!p) return Response.json({ error: 'Không tìm thấy sản phẩm này trên AccessTrade nữa.' }, { status: 404 });
      const img = await productImage(projectId, p);
      if (!img) warnings.push('Không tải được ảnh sản phẩm; hãy thêm ảnh ở mục Sản phẩm.');
      createProduct({
        project_id: projectId, name: p.title.slice(0, 100), link: p.url,
        price: p.price ? `${p.price.toLocaleString('vi-VN')}đ (AccessTrade ${new Date().toLocaleDateString('vi-VN')})` : '',
        facts: p.title, avoid: '', ref_ids: JSON.stringify(img ? [img.id] : []), source_id: p.id,
      });
      product = productBySource(projectId, productId)!;
    }
    // Sản phẩm còn dùng link gốc (lần trước chưa tạo được): thử lại, ví dụ sau khi chiến dịch vừa được duyệt.
    if (isRawLink(product.link)) {
      const aff = await affiliateLink({ id: productId, url: productPage(productId) });
      if ('link' in aff) updateLibItem('product', product.id, { link: aff.link });
      else warnings.push(`${aff.error} Đang dùng link gốc; bấm "Làm video" lại sau khi được duyệt để tạo link.`);
    }
    const draft = DraftSchema.parse({
      scenes: [], music: null, topic: `Khoe outfit: ${product.name}`,
      characterId: characters(projectId)[0]?.id ?? null, productIds: [product.id],
    });
    return Response.json({ videoId: createVideo(projectId, product.name.slice(0, 60), draft), warnings });
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    console.error('hot use failed', e);
    return Response.json({ error: 'Không tạo được video từ sản phẩm này. Hãy thử lại.' }, { status: 500 });
  }
}
