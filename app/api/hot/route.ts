import { isOutfit, prepareKeyword, searchHot, SORTS, type Sort } from '@/lib/accesstrade';
import { UserError } from '@/lib/media';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const keyword = (q.get('keyword') ?? '').trim().slice(0, 100);
  const sort = (q.get('sort') ?? 'BEST_SELLERS') as Sort;
  const womenOnly = q.get('womenOnly') === '1';
  if (!keyword || !(sort in SORTS)) return Response.json({ error: 'Hãy nhập từ khóa.' }, { status: 400 });
  try {
    const r = await searchHot(prepareKeyword(keyword, womenOnly), sort, q.get('page') ?? undefined);
    return Response.json({ ...r, products: r.products.map((p) => ({ ...p, outfit: isOutfit(p) })) });
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    console.error('hot search failed', e);
    return Response.json({ error: 'Không lấy được danh sách sản phẩm. Hãy thử lại.' }, { status: 500 });
  }
}
