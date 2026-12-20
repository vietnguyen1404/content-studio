// Sản phẩm TikTok Shop bán chạy qua AccessTrade Publisher API (miễn phí, cần ACCESSTRADE_TOKEN trong .env).
// Tài liệu: developers.accesstrade.vn → "Tích hợp API Publisher AT cho chiến dịch TikTok Shop" (v2).
import { UserError } from './media';

const API = 'https://api.accesstrade.vn/v2/tiktokshop_product_feeds';
export const SORTS = {
  BEST_SELLERS: 'Bán chạy nhất',
  RECOMMENDED: 'Phù hợp nhất',
  HIGH_COMMISSION_RATE: 'Hoa hồng cao nhất',
  NEWLY_RELEASED: 'Mới lên kệ',
} as const;
export type Sort = keyof typeof SORTS;

export type HotProduct = {
  id: string; title: string; image: string; url: string; shop: string;
  price: number; sold: number; commissionPct: number; commissionVnd: number;
  categories?: string[]; inStock?: boolean;
};

type Raw = {
  id: string; title: string; main_image_url?: string; detail_link: string; units_sold?: number;
  has_inventory?: boolean; shop?: { name?: string };
  category_chains?: { id?: string; local_name?: string }[];
  sales_price?: { minimum_amount?: string }; original_price?: { minimum_amount?: string };
  commission?: { rate?: string | number; amount?: string };
};

/** API thật trả tỉ lệ hoa hồng dạng phân số ("0.11666" = 11,67%), khác tài liệu (3587 = 35,87%). */
export function toHot(p: Raw): HotProduct {
  const categories = (p.category_chains ?? [])
    .map((c) => c.local_name?.trim())
    .filter((x): x is string => Boolean(x));
  return {
    id: p.id, title: p.title.trim(), image: p.main_image_url ?? '', url: p.detail_link, shop: p.shop?.name ?? '',
    price: Math.round(Number(p.sales_price?.minimum_amount ?? p.original_price?.minimum_amount ?? 0)),
    sold: p.units_sold ?? 0,
    commissionPct: Math.round(Number(p.commission?.rate ?? 0) * 10000) / 100,
    commissionVnd: Math.round(Number(p.commission?.amount ?? 0)),
    ...(categories.length > 0 ? { categories } : {}),
    ...(p.has_inventory === false ? { inStock: false } : {}),
  };
}

// Lọc bằng từ khóa trên tiêu đề + tên shop + category_chains (nếu API trả về), không tốn phí gọi AI.
// Chuẩn hóa NFC trước khi so khớp để không trượt các tiêu đề gõ tổ hợp (NFD) từ macOS/iOS.
// \b của JS chỉ hiểu chữ Latin không dấu, nên dùng ranh giới chữ Unicode.
const words = (w: string) => new RegExp(`(?<!\\p{L})(${w})(?!\\p{L})`, 'iu');
const OUTFIT = words(
  'áo|váy|đầm|quần|set đồ|set bộ|set áo|set váy|bộ đồ|blazer|vest|croptop|crop top|jumpsuit|yếm|cardigan|sơ mi|jacket|hoodie|măng tô|khoác|tweed|gile|baby tee|tanktop|' +
  'giày|guốc|sục|sandal|loafer|mary jane|bốt|boots|túi xách|túi đeo|túi tote|túi kẹp nách|túi hến',
);
const WOMEN_HINT = words('nữ|women|woman|nàng|tiểu thư|chị em|váy|đầm|croptop|crop top|yếm|tôn dáng|hack dáng|mary jane|cao gót|guốc|túi xách');
const UNISEX = words('unisex');
const NOT_OUTFIT = words(
  // Đồ nam / menswear
  'nam|nam giới|menswear|men|mens|boy|boys|gentleman|quý ông|phái mạnh|bạn trai|chồng|đàn ông|cà vạt|cavat|sidetab|smart-tab|derby|boxer|sịp|' +
  // Đồ ngủ / nội y / trẻ em / bầu / trung niên
  'ngủ|pijama|pyjama|mặc nhà|trung niên|đồ lót|áo lót|quần lót|nội y|lót giày|bra|áo ngực|tất|vớ|bé gái|bé trai|trẻ em|cho bé|em bé|bầu|sau sinh|học sinh|cấp 3|' +
  // Dụng cụ / gia dụng trong nhà / phi thời trang
  'gia dụng|dụng cụ|vít|ốc vít|cờ lê|mỏ lết|kìm|búa|khoan|khuy cài|phụ kiện|kim loại|móng tay|móng chân|sơn móng|' +
  'kẹp tóc|kẹp điện thoại|kẹp quần áo|kẹp phơi|kẹp càng cua|kẹp giấy|móc treo|móc áo|móc quần|móc phơi|móc dán|móc khóa|' +
  'giàn phơi|cây phơi|dây phơi|giá treo|kệ|tủ vải|tủ nhựa|tủ quần áo|túi giặt|bàn ủi|bàn là|lăn bụi|' +
  'nước giặt|nước xả|nước tẩy|tẩy rửa|bồn cầu|nhà tắm|nhà bếp|lau nhà|cọ rửa|chổi|máy cạo râu|tỉa lông|' +
  'quà tặng|hộp quà|điện thoại|xe máy|ô tô|pin|bóng đèn|đèn led|ổ cắm|quạt|nồi|chảo|bình giữ nhiệt|' +
  'thảm|rèm|ga giường|chăn|gối|khăn lau|khăn mặt|khăn tắm|khăn giấy|khăn ướt|gương|bọc ghế|bọc sofa|bọc nệm|áo ghế|áo gối|áo nệm|áo mưa|tạp dề|găng tay|bao tay|khẩu trang|thú cưng|cho chó|cho mèo|' +
  // Đồng phục y tế / lao động / thể thao chuyên dụng
  'scrubs|bác sĩ|y tế|phòng mổ|phẫu thuật|đồng phục|bảo hộ lao động|công nhân|bảo vệ|đá bóng|bóng đá|bóng rổ',
);
const NOT_CATEGORY = words('thời trang nam|đồ nam|menswear|nhà cửa|gia dụng|dụng cụ|điện tử|mẹ & bé|thú cưng|ô tô|xe máy|sức khỏe|thực phẩm|mỹ phẩm');
const PLACE_NAM = new RegExp('(?<!\\p{L})(việt nam|viet nam|miền nam|hà nam|quảng nam|nam định|nam bộ)(?!\\p{L})', 'giu');
const HAS_WOMEN = words('nữ|women|woman');

/** Khi bật lọc đồ nữ, tự bổ sung "nữ" vào từ khóa để API AccessTrade trả ít đồ nam/gia dụng hơn. */
export function prepareKeyword(keyword: string, womenOnly: boolean) {
  const kw = keyword.trim().normalize('NFC');
  if (!womenOnly || !kw || HAS_WOMEN.test(kw)) return kw;
  return `${kw} nữ`;
}

export function isOutfit(p: HotProduct) {
  if (p.sold <= 0 || p.commissionPct <= 0 || p.inStock === false) return false;
  const title = p.title.normalize('NFC');
  const full = `${title} ${p.shop}`.normalize('NFC').replace(PLACE_NAM, ' ');
  const cats = (p.categories ?? []).join(' ').normalize('NFC');
  if (cats && NOT_CATEGORY.test(cats)) return false;
  if (!OUTFIT.test(title) || NOT_OUTFIT.test(full)) return false;
  if (UNISEX.test(full) && !WOMEN_HINT.test(full)) return false;
  return true;
}

function token() {
  const t = process.env.ACCESSTRADE_TOKEN;
  if (!t) throw new UserError('Chưa có ACCESSTRADE_TOKEN trong file .env. Thêm token rồi chạy lại app.');
  return t;
}

async function call(url: string, init: RequestInit = {}, retried = false): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { authorization: `Token ${token()}`, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError('Không kết nối được tới AccessTrade. Hãy kiểm tra mạng rồi thử lại.');
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 429 && !retried) { // giới hạn khoảng 1 lệnh/giây: chờ rồi thử lại một lần
    await new Promise((r) => setTimeout(r, Math.min(5, Number(body.retry_after) || 1) * 1000 + 200));
    return call(url, init, true);
  }
  if (res.status === 429) throw new UserError('AccessTrade đang giới hạn tốc độ. Hãy thử lại sau vài giây.');
  if (body.code === 'DL004') throw new UserError('Tài khoản AccessTrade chưa được duyệt vào chiến dịch TikTok Shop CPS, nên chưa tạo được link affiliate.');
  if (res.status === 401 || res.status === 403) throw new UserError('Token AccessTrade không đúng hoặc chưa tham gia chiến dịch TikTok Shop.');
  if (!res.ok || body.status === false) throw new UserError(`AccessTrade báo lỗi: ${String(body.message || res.status).slice(0, 200)}`);
  return body;
}

export async function searchHot(keyword: string, sort: Sort, pageToken?: string) {
  const qs = new URLSearchParams({ sort_field: sort, limit: '30', title_keywords: keyword });
  if (pageToken) qs.set('page_token', pageToken);
  const body = await call(`${API}?${qs}`);
  return {
    products: ((body.data?.products ?? []) as Raw[]).map(toHot),
    next: (body.data?.next_page_token as string) || null,
    total: (body.data?.total_count as number) ?? 0,
  };
}

/** Tra lại một sản phẩm theo ID (API bắt buộc có title_keywords nhưng bỏ qua nó khi có product_ids). */
export async function getHot(id: string) {
  const qs = new URLSearchParams({ sort_field: 'RECOMMENDED', limit: '1', title_keywords: 'a', product_ids: id });
  const p = ((await call(`${API}?${qs}`)).data?.products ?? [])[0] as Raw | undefined;
  return p && p.id === id ? toHot(p) : null;
}

/** Link affiliate cho sản phẩm. Lỗi không chặn việc làm video: trả lý do để hiện cho người dùng. */
export async function affiliateLink(p: Pick<HotProduct, 'id' | 'url'>): Promise<{ link: string } | { error: string }> {
  try {
    const body = await call(`${API}/create_link`, {
      method: 'POST',
      body: JSON.stringify({ product_url: p.url, product_id: p.id, utm_source: 'content-studio' }),
    });
    const link = body.data?.aff_short_url || body.data?.aff_url;
    return link ? { link } : { error: 'AccessTrade không trả về link affiliate.' };
  } catch (e) {
    return { error: e instanceof UserError ? e.message : 'Không tạo được link affiliate.' };
  }
}

/** Link gốc của TikTok Shop (chưa phải link affiliate). */
export const productPage = (id: string) => `https://shop.tiktok.com/view/product/${id}?region=VN`;
export const isRawLink = (link: string) => link.startsWith('https://shop.tiktok.com/');
