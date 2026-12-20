import { z } from 'zod';
import { libItem, type Product } from '@/lib/db';
import { analyzeProductForSearch, searchOutfitImages, searchStatus } from '@/lib/image-search';
import { UserError } from '@/lib/media';
import { buildOutfitQuery, type ProductVisualProfile } from '@/lib/outfit-query';

const Query = z.object({
  q: z.string().trim().max(200).optional(),
  mode: z.enum(['pinterest', 'product']).default('pinterest'),
  productId: z.uuid().optional(),
  tag: z.string().trim().max(40).optional(),
  topic: z.string().trim().max(200).optional(),
  auto: z.enum(['0', '1', 'true', 'false']).optional(),
  refresh: z.enum(['0', '1', 'true', 'false']).optional(),
});

// Tìm ảnh phối đồ Pinterest hoặc ảnh sản phẩm thật.
// Khi auto=1 và có productId: tự dùng Gemini Vision đọc ảnh sản phẩm (cache 30 ngày) để tạo từ khóa khớp đúng mẫu & màu thật.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = Query.safeParse({
    q: url.searchParams.get('q') ?? undefined,
    mode: url.searchParams.get('mode') ?? 'pinterest',
    productId: url.searchParams.get('productId') || undefined,
    tag: url.searchParams.get('tag') ?? undefined,
    topic: url.searchParams.get('topic') ?? undefined,
    auto: url.searchParams.get('auto') ?? undefined,
    refresh: url.searchParams.get('refresh') ?? undefined,
  });
  if (!parsed.success) return Response.json({ error: 'Tham số tìm ảnh không hợp lệ.' }, { status: 400 });

  const { mode, productId, tag, topic } = parsed.data;
  const isAuto = parsed.data.auto === '1' || parsed.data.auto === 'true';
  const forceRefresh = parsed.data.refresh === '1' || parsed.data.refresh === 'true';

  let detected: ProductVisualProfile | null = null;
  let searchQuery = (parsed.data.q ?? '').trim();
  let fallbackQuery: string | undefined;

  if (productId && (isAuto || !searchQuery)) {
    const prod = libItem<Product>('product', productId);
    detected = await analyzeProductForSearch(productId);
    if (isAuto || !searchQuery) {
      searchQuery = buildOutfitQuery({
        mode,
        productName: prod?.name,
        visualSpec: detected?.visualSpec || prod?.visual_spec,
        enGarment: detected?.enGarment,
        viGarment: detected?.viGarment,
        brand: prod?.brand,
        tag,
        topic,
      });
      if (mode === 'pinterest' && detected?.enGarment) {
        fallbackQuery = `${detected.enGarment} outfit women`;
      }
    }
  }

  if (!searchQuery) return Response.json({ error: 'Hãy nhập từ khóa tìm ảnh.' }, { status: 400 });

  try {
    const result = await searchOutfitImages(searchQuery, mode, { forceRefresh, fallbackQuery });
    return Response.json({ ...result, detected });
  } catch (e) {
    if (e instanceof UserError) {
      const needsConfig = !searchStatus().connected;
      return Response.json({ error: e.message, needsConfig, detected }, { status: 400 });
    }
    console.error('outfit-search failed', e);
    return Response.json({ error: 'Không tìm được ảnh lúc này. Hãy thử lại.' }, { status: 500 });
  }
}
