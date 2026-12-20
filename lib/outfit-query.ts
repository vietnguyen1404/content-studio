// Tạo từ khóa tìm ảnh outfit Pinterest và ảnh sản phẩm. Dùng chung cho giao diện và server (không import module Node).

export type OutfitSearchMode = 'pinterest' | 'product';

export type OutfitImageItem = {
  id: string;
  imageUrl: string;
  thumbUrl: string;
  title: string;
  sourceUrl: string;
  source: string;
  width: number | null;
  height: number | null;
};

export type ProductVisualProfile = {
  enGarment: string;
  viGarment: string;
  visualSpec: string;
};

export const OUTFIT_VIBE_CHIPS = [
  { label: 'Hàn Quốc', en: 'korean outfit women', vi: 'nữ hàn quốc' },
  { label: 'Đi làm', en: 'office outfit women', vi: 'đi làm' },
  { label: 'Quần ống rộng', en: 'wide leg pants outfit', vi: 'quần ống rộng' },
  { label: 'Chân váy', en: 'skirt outfit korean', vi: 'chân váy' },
  { label: 'Quần jeans', en: 'jeans outfit women', vi: 'quần jean' },
  { label: 'Hẹn hò', en: 'feminine date outfit', vi: 'hẹn hò' },
  { label: 'Dạo phố', en: 'street style outfit women', vi: 'dạo phố' },
  { label: 'Sang chảnh', en: 'minimalist chic outfit', vi: 'sang chảnh' },
  { label: 'Douyin', en: 'douyin style outfit', vi: 'style douyin' },
] as const;

// Cụm từ quảng cáo / rác phổ biến trên TikTok Shop & Shopee cần loại bỏ trước khi tìm ảnh.
const BRACKET_TAG = /[\[\(【][^\]\)】]{1,40}[\]\)】]/g;
const NOISE_PHRASES =
  /(?<!\p{L})(?:sẵn kho|hàng new|hàng mới|màu mới|có sẵn|có bigsize|bigsize|màu sắc đơn giản|co dãn \d+ chiều|co giãn \d+ chiều|mềm mại|thoáng khí|dầy mềm mịn|dày mềm mịn|vibe nàng thơ|vibe tiểu thư|nàng thơ|tiểu thư|sang trọng|quý phái|style hàn quốc|hàn quốc|mùa hè|mùa đông|mùa thu|mùa xuân|cao cấp|trẻ trung|siêu hot|hot trend|giá rẻ|giá sốc|mẫu mới|mới nhất|hàng có sẵn|chính hãng|freeship|free ship|fullbox|deal duy nhất|đuy nhất|thời trang|form rộng|sang chảnh|ulzzang|xinh|đẹp|top nữ|top|nữ|sale|mã\s+[a-z0-9_-]+)(?!\p{L})/giu;
const SKU_OR_SHOP = /(?<!\p{L})(?:[A-Za-z]{1,3}\d{1,5}|\d{2,5}|[A-Za-z0-9]+(?:shop|store|vn|official|boutique)(?:_[A-Za-z0-9]+)?)(?!\p{L})/giu;

/** Rút gọn tên sản phẩm (bỏ tag [Hàng NEW], SẴN KHO, mã SKU, tên shop và từ quảng cáo) để giữ đúng tên món đồ. */
export function cleanProductKeyword(raw: string, maxWords = 6): string {
  const withoutBrackets = raw.replace(BRACKET_TAG, ' ');
  const withoutShopSku = withoutBrackets.replace(SKU_OR_SHOP, ' ');
  const cleaned = withoutShopSku
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(NOISE_PHRASES, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Loại bỏ từ lặp liên tiếp (VD: "trơn trơn")
  const words: string[] = [];
  for (const w of cleaned.split(' ').filter(Boolean)) {
    if (words.length > 0 && words[words.length - 1].toLowerCase() === w.toLowerCase()) continue;
    words.push(w);
    if (words.length >= maxWords) break;
  }
  return words.join(' ');
}

/** Từ điển ánh xạ món đồ Việt phổ biến sang cụm tiếng Anh chuẩn Pinterest khi chưa có Gemini Vision. */
const VI_TO_EN_GARMENT: [RegExp, string][] = [
  [/áo\s*(?:thun\s*)?polo/i, 'polo shirt'],
  [/cardigan/i, 'knit cardigan'],
  [/blazer|áo\s*vest/i, 'blazer'],
  [/babydoll/i, 'babydoll blouse'],
  [/crop\s*top|crotop/i, 'crop top'],
  [/sơ\s*mi/i, 'button up shirt'],
  [/áo\s*thun|t-?shirt|baby\s*tee/i, 't-shirt'],
  [/áo\s*len|sweater/i, 'knit sweater'],
  [/áo\s*khoác|jacket/i, 'jacket'],
  [/chân\s*váy/i, 'skirt'],
  [/váy\s*jum|jumpsuit/i, 'jumpsuit'],
  [/đầm|váy/i, 'dress'],
  [/quần\s*jean/i, 'jeans'],
  [/quần\s*âu|quần\s*tây/i, 'wide leg trousers'],
  [/quần/i, 'pants'],
  [/set\s*(?:đồ|áo|váy|bộ|tơ)/i, 'two piece set'],
];

const VI_TO_EN_COLOR: [RegExp, string][] = [
  [/trắng|kem|be\b|ivory/i, 'cream white'],
  [/đen/i, 'black'],
  [/đỏ\s*đô|burgundy/i, 'burgundy'],
  [/đỏ/i, 'red'],
  [/hồng/i, 'pink'],
  [/nâu|mocha/i, 'brown'],
  [/xám|ghi/i, 'grey'],
  [/xanh\s*(?:than|navy)/i, 'navy'],
  [/xanh/i, 'blue'],
  [/vàng|bơ/i, 'butter yellow'],
];

/** Suy cụm tiếng Anh ngắn cho Pinterest từ visualSpec hoặc tên sản phẩm tiếng Việt. */
export function inferEnglishGarment(visualSpec?: string, productName?: string): string {
  if (visualSpec?.trim()) {
    const clean = visualSpec
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean)
      .slice(0, 5)
      .join(' ');
    if (clean) return clean;
  }
  const src = cleanProductKeyword(productName || '', 10);
  if (!src) return '';
  const garment = VI_TO_EN_GARMENT.find(([re]) => re.test(src))?.[1] ?? '';
  if (!garment) return '';
  const color = VI_TO_EN_COLOR.find(([re]) => re.test(src))?.[1] ?? '';
  const shortSleeve = /tay\s*ngắn|ngắn\s*tay/i.test(src) ? 'short sleeve' : '';
  const fitted = /ôm\s*body|thắt\s*eo|ôm/i.test(src) ? 'fitted' : '';
  return [color, shortSleeve, fitted, garment].filter(Boolean).join(' ').trim();
}

/** Ánh xạ nhãn cảnh tiếng Việt sang cụm vibe tiếng Anh ngắn chuẩn Pinterest. */
export function mapTagToEnglishVibe(tag?: string): string {
  const t = (tag ?? '').trim().toLowerCase();
  if (!t) return 'korean outfit women';
  if (/làm|công sở|họp/.test(t)) return 'office outfit women';
  if (/cafe|cà phê|trà/.test(t)) return 'korean casual outfit';
  if (/hẹn hò|date/.test(t)) return 'feminine date outfit';
  if (/dạo phố|đi chơi|street/.test(t)) return 'street style outfit women';
  if (/tiệc|tất niên|party|noel|giáng sinh/.test(t)) return 'chic outfit women';
  if (/tết|xuân/.test(t)) return 'korean outfit women';
  return 'korean outfit women';
}

/** Kiểm tra chuỗi có dấu tiếng Việt hay không (để chọn vùng tìm kiếm Google Images phù hợp). */
export function isVietnameseQuery(q: string): boolean {
  return /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(q);
}

/** Rút gọn visualSpec tiếng Anh thành cụm ngắn gọn dùng tìm lookbook quốc tế trên Pinterest. */
export function buildEnglishOutfitQuery(visualSpec: string, vibe = 'korean outfit women'): string {
  const clean = visualSpec
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 5)
    .join(' ');
  return clean ? `${clean} ${vibe}`.trim() : `minimalist ${vibe}`;
}

/** Tạo từ khóa tìm kiếm mặc định chuẩn và ngắn gọn cho một cảnh hoặc sản phẩm. */
export function buildOutfitQuery(o: {
  mode: OutfitSearchMode;
  productName?: string;
  visualSpec?: string;
  enGarment?: string;
  viGarment?: string;
  brand?: string;
  tag?: string;
  topic?: string;
  vibeEn?: string;
  vibeVi?: string;
  preferVietnamese?: boolean;
}): string {
  const viCore = o.viGarment?.trim() || cleanProductKeyword(o.productName || o.topic || '', 5);

  if (o.mode === 'product') {
    const brand = o.brand?.trim();
    const parts = [brand, viCore || 'thời trang nữ'].filter(Boolean);
    return parts.join(' ').trim();
  }

  // Trên Pinterest, từ khóa tiếng Anh ngắn (5–8 từ) khớp đúng sản phẩm & nhiều ảnh lookbook Hàn/Douyin hơn hẳn câu tiếng Việt dài.
  const enCore = o.enGarment?.trim() || inferEnglishGarment(o.visualSpec, o.productName || o.topic);
  if (!o.preferVietnamese && enCore) {
    const vibe = o.vibeEn?.trim() || mapTagToEnglishVibe(o.tag);
    return `${enCore} ${vibe}`.replace(/\s+/g, ' ').trim();
  }

  const vibeVi = o.vibeVi?.trim() || 'nữ hàn quốc';
  return `phối đồ ${viCore || 'outfit'} ${vibeVi}`.replace(/\s+/g, ' ').trim();
}
