// Tìm ảnh outfit Pinterest & ảnh sản phẩm qua SerpApi (250 lượt/tháng miễn phí, tự reset) hoặc Serper.dev (2.500 lượt miễn phí).
// Kết quả được cache vào SQLite theo từ khóa để nhiều cảnh trong cùng video dùng chung mà không tốn thêm lượt.
import { lookup } from 'node:dns/promises';
import { existsSync, readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';
import { z } from 'zod';
import {
  type Asset, asset, DATA_DIR, getOutfitSearchCache, libItem, type Product, setOutfitSearchCache, updateLibItem,
} from './db';
import { generate, hasKey as hasGeminiKey, type InlineImage } from './gemini';
import { addAsset } from './library';
import { UserError } from './media';
import {
  isVietnameseQuery, type OutfitImageItem, type OutfitSearchMode, type ProductVisualProfile,
} from './outfit-query';
import { parseAiJson } from './script';

export type SearchProvider = 'serpapi' | 'serper';
export type KeySource = 'app' | 'env' | null;

type MemoryKeys = Partial<Record<SearchProvider, string>>;
const g = globalThis as typeof globalThis & { __imageSearchKeys?: MemoryKeys };
const mem = () => (g.__imageSearchKeys ??= {});

export function keySource(provider: SearchProvider): KeySource {
  if (mem()[provider]) return 'app';
  const envKey = provider === 'serpapi' ? process.env.SERPAPI_API_KEY : process.env.SERPER_API_KEY;
  return envKey?.trim() ? 'env' : null;
}

function getKey(provider: SearchProvider): string {
  const inMem = mem()[provider]?.trim();
  if (inMem) return inMem;
  return (provider === 'serpapi' ? process.env.SERPAPI_API_KEY : process.env.SERPER_API_KEY)?.trim() ?? '';
}

export function searchStatus() {
  const serpapi = keySource('serpapi');
  const serper = keySource('serper');
  // Ưu tiên SerpApi vì có gói miễn phí tái cấp hàng tháng (250 lượt/tháng).
  const activeProvider: SearchProvider | null = serpapi ? 'serpapi' : serper ? 'serper' : null;
  return {
    connected: activeProvider !== null,
    activeProvider,
    serpapi,
    serper,
  };
}

export type SerpApiQuota = {
  planName: string;
  searchesPerMonth: number;
  searchesLeft: number;
};

/** Kiểm tra hạn mức miễn phí còn lại của SerpApi (endpoint /account.json hoàn toàn miễn phí, không trừ lượt). */
export async function getSerpApiQuota(apiKey = getKey('serpapi')): Promise<SerpApiQuota | null> {
  if (!apiKey) return null;
  let res: Response;
  try {
    res = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(apiKey)}`, {
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new UserError('Không kết nối được tới SerpApi. Hãy kiểm tra mạng rồi thử lại.');
  }
  const body = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok || body.error) {
    const msg = String(body.error ?? res.status);
    if (res.status === 401 || /invalid api key/i.test(msg)) {
      throw new UserError('API key SerpApi không đúng. Hãy copy lại từ trang Manage API Key của SerpApi.');
    }
    throw new UserError(`SerpApi báo lỗi: ${msg.slice(0, 200)}`);
  }
  return {
    planName: String(body.plan_name ?? 'Free'),
    searchesPerMonth: Number(body.searches_per_month ?? 0),
    searchesLeft: Number(body.plan_searches_left ?? body.total_searches_left ?? 0),
  };
}

/** Kiểm tra và lưu API key vào bộ nhớ trong phiên chạy hiện tại. */
export async function setSearchKey(provider: SearchProvider, apiKey: string) {
  const clean = apiKey.trim();
  if (clean.length < 10) throw new UserError('API key quá ngắn. Hãy copy đầy đủ key rồi dán lại.');
  if (provider === 'serpapi') {
    const quota = await getSerpApiQuota(clean);
    mem().serpapi = clean;
    return quota;
  }
  // Serper không có endpoint kiểm tra miễn phí riêng; gửi 1 truy vấn nhỏ để xác thực key.
  let res: Response;
  try {
    res = await fetch('https://google.serper.dev/images', {
      method: 'POST',
      headers: { 'X-API-KEY': clean, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: 'site:pinterest.com korean outfit', num: 1 }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new UserError('Không kết nối được tới Serper. Hãy kiểm tra mạng rồi thử lại.');
  }
  if (res.status === 401 || res.status === 403) {
    throw new UserError('API key Serper không đúng hoặc đã hết hạn. Hãy kiểm tra lại trên serper.dev.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { message?: string };
    throw new UserError(`Serper báo lỗi: ${String(body.message || res.status).slice(0, 200)}`);
  }
  mem().serper = clean;
  return null;
}

export function clearSearchKey(provider?: SearchProvider) {
  if (!provider) {
    delete mem().serpapi;
    delete mem().serper;
    return;
  }
  delete mem()[provider];
}

// ---- Dùng Gemini Vision đọc ảnh sản phẩm 1 lần (có cache 30 ngày) để tạo từ khóa tìm Pinterest đúng mẫu & màu thật ----

const ProductVisualSchema = z.object({
  enGarment: z.string().trim().min(2).max(80),
  viGarment: z.string().trim().min(2).max(80),
  visualSpec: z.string().trim().min(5).max(300),
});

const LOCAL_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};

function readProductInlineImage(relPath: string): InlineImage | null {
  const abs = path.join(DATA_DIR, relPath);
  if (!existsSync(abs)) return null;
  const ext = path.extname(abs).toLowerCase();
  return { mimeType: LOCAL_MIME[ext] ?? 'image/jpeg', data: readFileSync(abs).toString('base64') };
}

/**
 * Đọc ảnh sản phẩm bằng Gemini Vision để rút ra màu sắc, chất liệu, kiểu dáng thật (VD: "cream knit polo shirt"),
 * giúp tìm ảnh phối đồ Pinterest khớp đúng mẫu thay vì tìm sai theo tên dài nhiều chữ quảng cáo.
 * Cache 30 ngày trong SQLite và tự điền luôn visual_spec cho sản phẩm nếu đang để trống.
 */
export async function analyzeProductForSearch(productId: string): Promise<ProductVisualProfile | null> {
  const prod = libItem<Product>('product', productId);
  if (!prod) return null;

  let firstRefId = '';
  try {
    const refs = JSON.parse(prod.ref_ids) as string[];
    firstRefId = typeof refs[0] === 'string' ? refs[0] : '';
  } catch { /* bỏ qua */ }
  if (!firstRefId) return null;

  const cacheKey = `product_visual:v1:${prod.id}:${firstRefId}`;
  const cached = getOutfitSearchCache<ProductVisualProfile>(cacheKey, 30 * 24 * 60 * 60 * 1000);
  if (cached && cached[0]) return cached[0];

  if (!hasGeminiKey()) return null;
  const a = asset(firstRefId);
  if (!a || a.kind !== 'image') return null;
  const img = readProductInlineImage(a.thumb_path || a.path);
  if (!img) return null;

  const prompt = `Look at the attached product photo and identify ONLY the main hero garment being sold (product title hint: "${prod.name}").
Ignore any other styling items in the photo (e.g. if the hero product is a top/polo/shirt, ignore the skirt/pants/sunglasses on the mannequin).

Return ONLY a JSON object with these 3 fields:
- "enGarment": 3 to 5 concise English words for Pinterest outfit search: exact color + fabric/key detail + garment type (e.g. "cream knit polo shirt", "burgundy button cardigan", "white lace babydoll blouse", "black fitted crop top"). Do NOT include words like "women", "outfit", "korean", or brand names.
- "viGarment": 3 to 5 concise Vietnamese words for the exact same garment (e.g. "áo polo len kem", "áo cardigan đỏ đô").
- "visualSpec": 10 to 25 concise English words describing exact color shade, fabric texture, neckline/collar, buttons, sleeve length, and fit for AI Try-On accuracy.

Example:
{"enGarment":"cream waffle knit polo shirt","viGarment":"áo polo len tăm kem","visualSpec":"cream ivory waffle-knit short-sleeve polo shirt with classic collar, 2 matching buttons, rolled-up cuffs, relaxed fit"}`;

  try {
    const raw = await generate(prompt, [img]);
    const parsed = parseAiJson(raw, ProductVisualSchema);
    if (!('data' in parsed)) return null;
    const profile: ProductVisualProfile = parsed.data;
    setOutfitSearchCache(cacheKey, [profile]);
    if (!prod.visual_spec.trim()) {
      updateLibItem('product', prod.id, { visual_spec: profile.visualSpec });
    }
    return profile;
  } catch {
    return null;
  }
}

// ---- Lọc & xếp hạng kết quả tìm ảnh ----

const BAD_EXT = /\.(?:svg|gif|ico)(?:$|\?)/i;
const SPAM_TITLE = /(?:gái xinh|hình nền|wallpaper|meme|anime|cartoon|chibi|drawing|sketch|clipart|vector|quotes|avatar|tranh vẽ|tô màu|sewing pattern|crochet pattern)/i;
const QUERY_STOPWORDS = new Set([
  'site', 'pinterest', 'com', 'outfit', 'outfits', 'women', 'woman', 'female', 'girl', 'korean', 'style',
  'street', 'casual', 'office', 'date', 'chic', 'minimalist', 'aesthetic', 'lookbook', 'douyin', 'feminine',
  'phối', 'đồ', 'nữ', 'hàn', 'quốc', 'ảnh', 'thật', 'đi', 'làm', 'chơi', 'cafe', 'hẹn', 'hò', 'dạo', 'phố',
  'mặc', 'gì', 'đẹp', 'xinh', 'tết', 'wide', 'leg', 'pants', 'skirt', 'jeans',
]);

function extractGarmentTokens(query: string): string[] {
  return query
    .replace(/\bsite:\S+/gi, ' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !QUERY_STOPWORDS.has(w));
}

function safeHttps(u?: string | null): string {
  if (!u) return '';
  try {
    const parsed = new URL(u.trim());
    if (parsed.protocol !== 'https:') return '';
    if (BAD_EXT.test(parsed.pathname)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

type RawCandidate = {
  imageUrl?: string;
  thumbUrl?: string;
  title?: string;
  sourceUrl?: string;
  source?: string;
  width?: number | null;
  height?: number | null;
};

/** Lọc ảnh hợp lệ, bỏ ảnh rác/quá nhỏ/trùng lặp, ưu tiên ảnh khớp đúng tên món đồ & dáng dọc Pinterest. */
export function normalizeImageResults(raw: RawCandidate[], mode: OutfitSearchMode, query = ''): OutfitImageItem[] {
  const seen = new Set<string>();
  const tokens = extractGarmentTokens(query);
  const scored: { item: OutfitImageItem; score: number }[] = [];

  for (const r of raw) {
    const imageUrl = safeHttps(r.imageUrl);
    const thumbUrl = safeHttps(r.thumbUrl) || imageUrl;
    if (!imageUrl && !thumbUrl) continue;
    const finalUrl = imageUrl || thumbUrl;
    const dedupKey = finalUrl.split('?')[0].toLowerCase();
    if (seen.has(dedupKey)) continue;

    const title = (r.title ?? '').trim().slice(0, 140);
    if (title && SPAM_TITLE.test(title)) continue;

    const width = typeof r.width === 'number' && Number.isFinite(r.width) && r.width > 0 ? Math.round(r.width) : null;
    const height = typeof r.height === 'number' && Number.isFinite(r.height) && r.height > 0 ? Math.round(r.height) : null;
    if (width && height && (width < 200 || height < 240)) continue;
    // Tab Pinterest: bỏ ảnh banner ngang (không phải ảnh lookbook dọc toàn thân)
    if (mode === 'pinterest' && width && height && width > height * 1.35) continue;

    seen.add(dedupKey);
    const sourceUrl = safeHttps(r.sourceUrl);
    const host = new URL(finalUrl).hostname.toLowerCase();
    const titleLower = title.toLowerCase();

    let score = 0;
    if (tokens.length > 0 && titleLower) {
      let matched = 0;
      for (const tok of tokens) {
        if (titleLower.includes(tok)) matched++;
      }
      score += Math.min(12, matched * 4);
    }

    if (mode === 'pinterest') {
      if (host.endsWith('pinimg.com')) score += 3;
      else if (sourceUrl.includes('pinterest.')) score += 2;
      if (width && height && height >= width * 1.1) score += 2; // ưu tiên ảnh dọc toàn thân
      if (height && height >= 600) score += 1;
    } else {
      if (width && height && width >= 400 && height >= 400) score += 2;
      if (host.endsWith('pinimg.com')) score -= 1; // tab sản phẩm ưu tiên ảnh shop thật hơn pin
    }

    scored.push({
      score,
      item: {
        id: dedupKey.slice(-40) + '-' + scored.length,
        imageUrl: finalUrl,
        thumbUrl: thumbUrl || finalUrl,
        title,
        sourceUrl,
        source: (r.source ?? '').trim().slice(0, 80) || host.replace(/^www\./, ''),
        width,
        height,
      },
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 36)
    .map((x) => x.item);
}

function buildProviderQuery(query: string, mode: OutfitSearchMode): string {
  const q = query.trim().replace(/\s+/g, ' ');
  if (mode === 'pinterest' && !/\bsite:pinterest\./i.test(q)) {
    return `site:pinterest.com ${q}`;
  }
  return q;
}

function localeFor(query: string, mode: OutfitSearchMode): { gl: string; hl: string } {
  if (mode === 'product' || isVietnameseQuery(query)) return { gl: 'vn', hl: 'vi' };
  return { gl: 'us', hl: 'en' };
}

async function querySerpApi(q: string, mode: OutfitSearchMode, apiKey: string): Promise<OutfitImageItem[]> {
  const { gl, hl } = localeFor(q, mode);
  const qs = new URLSearchParams({
    engine: 'google_images',
    q,
    gl,
    hl,
    safe: 'active',
    api_key: apiKey,
  });
  let res: Response;
  try {
    res = await fetch(`https://serpapi.com/search.json?${qs}`, { signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new UserError('Không kết nối được tới SerpApi. Hãy kiểm tra mạng rồi thử lại.');
  }
  const body = await res.json().catch(() => ({})) as {
    error?: string;
    images_results?: {
      original?: string;
      thumbnail?: string;
      title?: string;
      link?: string;
      source?: string;
      original_width?: number;
      original_height?: number;
    }[];
  };
  if (!res.ok || body.error) {
    const msg = String(body.error ?? res.status);
    if (res.status === 401 || /invalid api key/i.test(msg)) {
      throw new UserError('API key SerpApi không đúng. Vào mục Cài đặt AI để kiểm tra lại.');
    }
    if (res.status === 429 || /run out of searches|exceeded/i.test(msg)) {
      throw new UserError('SerpApi đã hết 250 lượt miễn phí trong tháng này (sẽ tự làm mới vào tháng sau, hoặc thêm key Serper dự phòng ở Cài đặt AI).');
    }
    throw new UserError(`SerpApi báo lỗi: ${msg.slice(0, 200)}`);
  }
  const raw: RawCandidate[] = (body.images_results ?? []).map((x) => ({
    imageUrl: x.original,
    thumbUrl: x.thumbnail,
    title: x.title,
    sourceUrl: x.link,
    source: x.source,
    width: x.original_width ?? null,
    height: x.original_height ?? null,
  }));
  return normalizeImageResults(raw, mode, q);
}

async function querySerper(q: string, mode: OutfitSearchMode, apiKey: string): Promise<OutfitImageItem[]> {
  const { gl, hl } = localeFor(q, mode);
  let res: Response;
  try {
    res = await fetch('https://google.serper.dev/images', {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, gl, hl, num: 40 }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new UserError('Không kết nối được tới Serper. Hãy kiểm tra mạng rồi thử lại.');
  }
  const body = await res.json().catch(() => ({})) as {
    message?: string;
    images?: {
      imageUrl?: string;
      thumbnailUrl?: string;
      title?: string;
      link?: string;
      source?: string;
      imageWidth?: number;
      imageHeight?: number;
    }[];
  };
  if (res.status === 401 || res.status === 403) {
    throw new UserError('API key Serper không đúng. Vào mục Cài đặt AI để kiểm tra lại.');
  }
  if (res.status === 429 || /credit|limit/i.test(String(body.message ?? ''))) {
    throw new UserError('Tài khoản Serper đã hết lượt miễn phí. Hãy dùng SerpApi (250 lượt/tháng miễn phí) ở Cài đặt AI.');
  }
  if (!res.ok) {
    throw new UserError(`Serper báo lỗi: ${String(body.message || res.status).slice(0, 200)}`);
  }
  const raw: RawCandidate[] = (body.images ?? []).map((x) => ({
    imageUrl: x.imageUrl,
    thumbUrl: x.thumbnailUrl,
    title: x.title,
    sourceUrl: x.link,
    source: x.source,
    width: x.imageWidth ?? null,
    height: x.imageHeight ?? null,
  }));
  return normalizeImageResults(raw, mode, q);
}

export type OutfitSearchResponse = {
  items: OutfitImageItem[];
  cached: boolean;
  provider: SearchProvider | 'cache';
  query: string;
};

async function runProviderQuery(providerQuery: string, mode: OutfitSearchMode): Promise<{ items: OutfitImageItem[]; used: SearchProvider }> {
  const serpapiKey = getKey('serpapi');
  const serperKey = getKey('serper');
  if (!serpapiKey && !serperKey) {
    throw new UserError('Chưa kết nối API tìm ảnh miễn phí. Vào mục "Cài đặt AI" để dán key SerpApi (250 lượt/tháng miễn phí).');
  }
  if (serpapiKey) {
    try {
      return { items: await querySerpApi(providerQuery, mode, serpapiKey), used: 'serpapi' };
    } catch (e) {
      if (serperKey && e instanceof UserError && e.message.includes('hết 250 lượt')) {
        return { items: await querySerper(providerQuery, mode, serperKey), used: 'serper' };
      }
      throw e;
    }
  }
  return { items: await querySerper(providerQuery, mode, serperKey), used: 'serper' };
}

/** Tìm ảnh outfit Pinterest / ảnh sản phẩm (có cache SQLite v2 7 ngày theo từ khóa). */
export async function searchOutfitImages(
  rawQuery: string,
  mode: OutfitSearchMode,
  opts: { forceRefresh?: boolean; fallbackQuery?: string } = {},
): Promise<OutfitSearchResponse> {
  const cleanQuery = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 200);
  if (!cleanQuery) throw new UserError('Hãy nhập từ khóa để tìm ảnh.');

  const cacheKey = `v2:${mode}:${cleanQuery.toLowerCase()}`;
  if (!opts.forceRefresh) {
    const cached = getOutfitSearchCache<OutfitImageItem>(cacheKey);
    if (cached && cached.length > 0) {
      return { items: cached, cached: true, provider: 'cache', query: cleanQuery };
    }
  }

  let { items, used } = await runProviderQuery(buildProviderQuery(cleanQuery, mode), mode);
  let effectiveQuery = cleanQuery;

  // Nếu từ khóa quá hẹp ra dưới 6 ảnh và có từ khóa rộng hơn (bỏ bớt chữ vibe phụ), tự nới 1 lần để luôn ra đủ ảnh đúng món đồ.
  const fb = opts.fallbackQuery?.trim().replace(/\s+/g, ' ');
  if (items.length < 6 && fb && fb.toLowerCase() !== cleanQuery.toLowerCase()) {
    const broader = await runProviderQuery(buildProviderQuery(fb, mode), mode);
    if (broader.items.length > items.length) {
      items = broader.items;
      used = broader.used;
      effectiveQuery = fb;
    }
  }

  if (items.length > 0) setOutfitSearchCache(cacheKey, items);
  return { items, cached: false, provider: used, query: effectiveQuery };
}

// ---- Tải ảnh người dùng chọn về thư viện kênh (chặn SSRF tới mạng nội bộ) ----

const IMAGE_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (isIP(lower) === 4) {
    const parts = lower.split('.').map(Number);
    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (isIP(lower) === 6) {
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;
    const v4 = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4) return isPrivateIp(v4[1]);
  }
  return false;
}

/** Kiểm tra URL ảnh ngoài là https công khai, không trỏ vào localhost / IP nội bộ. */
export async function assertPublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new UserError('Đường dẫn ảnh không hợp lệ.');
  }
  if (parsed.protocol !== 'https:') throw new UserError('Chỉ hỗ trợ tải ảnh qua HTTPS.');
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new UserError('Địa chỉ ảnh không được phép.');
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new UserError('Địa chỉ ảnh không được phép.');
    return parsed;
  }
  try {
    const resolved = await lookup(host, { all: true });
    if (!resolved.length || resolved.some((r) => isPrivateIp(r.address))) {
      throw new UserError('Địa chỉ ảnh không được phép.');
    }
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError('Không tìm thấy máy chủ chứa ảnh này.');
  }
  return parsed;
}

async function fetchImageResponse(url: URL): Promise<{ res: Response; ext: string }> {
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8',
  };
  if (url.hostname.toLowerCase().endsWith('pinimg.com')) {
    headers.Referer = 'https://www.pinterest.com/';
  }
  const res = await fetch(url.toString(), {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  // Kiểm tra lại địa chỉ cuối sau redirect (nếu có).
  if (res.url && res.url !== url.toString()) await assertPublicHttpsUrl(res.url);
  const ct = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  let ext = IMAGE_EXT[ct];
  if (!ext) {
    const pathExt = url.pathname.split('.').pop()?.toLowerCase() ?? '';
    if (pathExt === 'jpg' || pathExt === 'jpeg') ext = 'jpg';
    else if (pathExt === 'png' || pathExt === 'webp') ext = pathExt;
  }
  if (!ext) throw new Error(`Định dạng không hỗ trợ (${ct || 'unknown'})`);
  return { res, ext };
}

/** Tải ảnh từ Pinterest/Google về lưu vào thư viện kênh; nếu ảnh gốc bị chặn hotlink thì tự lùi sang ảnh thumbnail. */
export async function importRemoteOutfitImage(
  projectId: string,
  imageUrl: string,
  thumbUrl?: string,
  prefix = 'pinterest',
): Promise<Asset> {
  const candidates = [imageUrl, thumbUrl].filter((x): x is string => Boolean(x && x.trim()));
  let lastErr: unknown = null;
  for (const raw of candidates) {
    try {
      const url = await assertPublicHttpsUrl(raw);
      const { res, ext } = await fetchImageResponse(url);
      const slug = `${prefix}-${Date.now().toString(36)}.${ext}`;
      return await addAsset(projectId, slug, res.body!, 15 * 1024 ** 2);
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr instanceof UserError) throw lastErr;
  throw new UserError('Không tải được ảnh này (trang gốc chặn tải). Hãy chọn ảnh khác nhé.');
}
