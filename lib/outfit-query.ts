// Tạo link tìm ảnh phối đồ trên Pinterest từ tên sản phẩm.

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

/** Trang tìm kiếm Pinterest cho món đồ: người dùng tự chọn và tải ảnh về làm ảnh outfit mẫu. */
export const pinterestUrl = (raw: string) =>
  `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(`phối đồ ${cleanProductKeyword(raw, 5) || 'outfit'} nữ hàn quốc`)}`;
