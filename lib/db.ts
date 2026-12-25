import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DraftSchema, EMPTY_DRAFT } from './draft';

export const DATA_DIR = path.join(process.cwd(), 'data');

// Thêm migration mới vào cuối mảng; không sửa migration đã chạy.
const MIGRATIONS = [
  `CREATE TABLE project (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, platforms TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);
   CREATE TABLE asset (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
     kind TEXT NOT NULL CHECK (kind IN ('image','video','audio')),
     file_name TEXT NOT NULL, path TEXT NOT NULL, thumb_path TEXT,
     width INTEGER NOT NULL, height INTEGER NOT NULL, duration_ms INTEGER, created_at TEXT NOT NULL);
   CREATE INDEX asset_project ON asset(project_id, created_at);
   CREATE TABLE video (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id), title TEXT NOT NULL,
     draft TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE INDEX video_project ON video(project_id, updated_at);
   CREATE TABLE render (
     id TEXT PRIMARY KEY, video_id TEXT NOT NULL REFERENCES video(id),
     status TEXT NOT NULL CHECK (status IN ('queued','processing','done','failed','canceled')),
     progress INTEGER NOT NULL DEFAULT 0, timeline TEXT NOT NULL, output_path TEXT, error TEXT,
     created_at TEXT NOT NULL, finished_at TEXT);
   CREATE INDEX render_video ON render(video_id, created_at);`,
  `CREATE TABLE character (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id), name TEXT NOT NULL,
     description TEXT NOT NULL DEFAULT '', ref_ids TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);
   CREATE TABLE product (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id), name TEXT NOT NULL,
     link TEXT NOT NULL DEFAULT '', price TEXT NOT NULL DEFAULT '', facts TEXT NOT NULL DEFAULT '',
     avoid TEXT NOT NULL DEFAULT '', ref_ids TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);`,
  // Mã sản phẩm ở nguồn (TikTok Shop) để không nhập trùng một sản phẩm vào cùng kênh.
  `ALTER TABLE product ADD COLUMN source_id TEXT;
   CREATE UNIQUE INDEX product_source ON product(project_id, source_id) WHERE source_id IS NOT NULL;`,
  // 1 = nhân vật đã được cài sẵn trong Google Flow: prompt chỉ cần gọi tên, không kèm mô tả và ảnh tham chiếu.
  `ALTER TABLE character ADD COLUMN in_flow INTEGER NOT NULL DEFAULT 0;`,
  // Bài đăng Facebook mỗi ngày (ảnh tạo tay trong Flow theo image_prompt). hashtags là mảng JSON.
  `CREATE TABLE post (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id), topic TEXT NOT NULL,
     caption TEXT NOT NULL, hashtags TEXT NOT NULL, image_prompt TEXT NOT NULL, created_at TEXT NOT NULL);
   CREATE INDEX post_project ON post(project_id, created_at);`,
  // Mô tả hình ảnh sản phẩm bằng tiếng Anh (giữ đúng hàng thật khi ghép đồ) và tên brand (nhãn cạnh hông kiểu showcase).
  // Ảnh dùng lại của nhân vật, tạo một lần trong Flow: master đứng trong phòng quay (nền để ghép đồ) và ảnh "ở nhà" cho cảnh hook.
  `ALTER TABLE product ADD COLUMN visual_spec TEXT NOT NULL DEFAULT '';
   ALTER TABLE product ADD COLUMN brand TEXT NOT NULL DEFAULT '';
   ALTER TABLE character ADD COLUMN master_id TEXT;
   ALTER TABLE character ADD COLUMN home_id TEXT;`,
  // Cache kết quả tìm ảnh Pinterest / sản phẩm theo từ khóa để nhiều cảnh trong cùng video dùng chung, tiết kiệm lượt API miễn phí.
  `CREATE TABLE outfit_search_cache (
     cache_key TEXT PRIMARY KEY,
     items TEXT NOT NULL,
     created_at TEXT NOT NULL
   );`,
  // Lần xuất là bản làm nét của một lần xuất khác (id của lần đó).
  `ALTER TABLE render ADD COLUMN enhanced_from TEXT;`,
];

export type Project = { id: string; name: string; platforms: string; created_at: string };
export type Character = {
  id: string; project_id: string; name: string; description: string; ref_ids: string; in_flow: number;
  master_id: string | null; home_id: string | null; created_at: string;
};
export type Product = {
  id: string; project_id: string; name: string; link: string; price: string; facts: string; avoid: string; ref_ids: string;
  visual_spec: string; brand: string; source_id: string | null; created_at: string;
};
export type Asset = {
  id: string; project_id: string; kind: 'image' | 'video' | 'audio'; file_name: string; path: string;
  thumb_path: string | null; width: number; height: number; duration_ms: number | null; created_at: string;
};
export type Video = { id: string; project_id: string; title: string; draft: string; created_at: string; updated_at: string };
export type Post = { id: string; project_id: string; topic: string; caption: string; hashtags: string; image_prompt: string; created_at: string };
export type RenderStatus = 'queued' | 'processing' | 'done' | 'failed' | 'canceled';
export type Render = {
  id: string; video_id: string; status: RenderStatus; progress: number; timeline: string;
  output_path: string | null; error: string | null; created_at: string; finished_at: string | null; enhanced_from: string | null;
};

const SAMPLE = 'Mia Daily Style (kênh mẫu)';
const MIA = 'Mia, a fictional Korean-style woman in her mid-20s. Signature look: shoulder-length smoky ash-gray hair ' +
  '(the same cool smoky gray in every image) with soft see-through bangs. Natural makeup, slim build, warm friendly smile, ' +
  'minimalist chic fashion style.';
const g = globalThis as typeof globalThis & { __studioDb?: DatabaseSync; __studioMigrations?: number };
export const now = () => new Date().toISOString();

/** Chạy các migration chưa chạy. Trả về phiên bản của DB trước khi chạy. */
function migrate(d: DatabaseSync) {
  const { user_version } = d.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let v = user_version; v < MIGRATIONS.length; v++) {
    d.exec('BEGIN');
    d.exec(MIGRATIONS[v]);
    d.exec(`PRAGMA user_version = ${v + 1}`);
    d.exec('COMMIT');
  }
  g.__studioMigrations = MIGRATIONS.length;
  return user_version;
}

// Giữ một kết nối cho cả tiến trình; globalThis để hot reload khi dev không mở lại DB và không chạy lại bước khôi phục.
export function db(): DatabaseSync {
  if (g.__studioDb) {
    // Hot reload vừa nạp thêm migration mới: chạy ngay, không bắt phải tắt mở lại app.
    if (g.__studioMigrations !== MIGRATIONS.length) migrate(g.__studioDb);
    return g.__studioDb;
  }
  mkdirSync(DATA_DIR, { recursive: true });
  const d = new DatabaseSync(path.join(DATA_DIR, 'studio.sqlite'));
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const user_version = migrate(d);
  const addMia = (projectId: string) => d.prepare('INSERT INTO character (id, project_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(crypto.randomUUID(), projectId, 'Mia', MIA, now());
  const sample = d.prepare('SELECT id FROM project WHERE name = ?').get(SAMPLE) as { id: string } | undefined;
  if (user_version < 2 && sample) addMia(sample.id); // DB tạo trước khi có bảng nhân vật
  if (!d.prepare('SELECT 1 FROM project LIMIT 1').get()) {
    const id = crypto.randomUUID();
    d.prepare('INSERT INTO project (id, name, platforms, created_at) VALUES (?, ?, ?, ?)')
      .run(id, SAMPLE, JSON.stringify(['tiktok', 'facebook_reels']), now());
    addMia(id);
  }
  // Lần xuất nào còn dở khi app tắt thì không bao giờ xong được nữa.
  d.prepare(`UPDATE render SET status = 'failed', error = ?, finished_at = ? WHERE status IN ('queued','processing')`)
    .run('App đã tắt khi đang xuất video. Hãy bấm "Xuất video" lại.', now());
  return (g.__studioDb = d);
}

// node:sqlite trả object không có prototype; React không truyền được loại đó sang Client Component, nên chép ra object thường.
const all = <T>(sql: string, ...p: (string | number | null)[]) => db().prepare(sql).all(...p).map((r) => ({ ...r })) as T[];
const one = <T>(sql: string, ...p: (string | number | null)[]) => {
  const r = db().prepare(sql).get(...p);
  return (r && { ...r }) as T | undefined;
};

export const projects = () => all<Project>('SELECT * FROM project ORDER BY created_at');
export const project = (id: string) => one<Project>('SELECT * FROM project WHERE id = ?', id);
export function createProject(name: string, platforms: string[]) {
  const id = crypto.randomUUID();
  db().prepare('INSERT INTO project (id, name, platforms, created_at) VALUES (?, ?, ?, ?)').run(id, name, JSON.stringify(platforms), now());
  return id;
}

export const videos = (projectId: string) => all<Video>('SELECT * FROM video WHERE project_id = ? ORDER BY updated_at DESC', projectId);
export const video = (id: string) => one<Video>('SELECT * FROM video WHERE id = ?', id);
export function createVideo(projectId: string, title: string, draft = EMPTY_DRAFT) {
  const id = crypto.randomUUID(), t = now();
  db().prepare('INSERT INTO video (id, project_id, title, draft, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, projectId, title, JSON.stringify(draft), t, t);
  return id;
}
export function updateVideo(id: string, fields: { title?: string; draft?: string }) {
  const v = video(id);
  if (!v) return false;
  db().prepare('UPDATE video SET title = ?, draft = ?, updated_at = ? WHERE id = ?')
    .run(fields.title ?? v.title, fields.draft ?? v.draft, now(), id);
  return true;
}

/** Xóa video, các lần xuất và tệp MP4 đã xuất. Ảnh/clip vẫn nằm trong thư viện của kênh vì có thể dùng ở video khác. */
export function deleteVideo(id: string) {
  const d = db();
  d.exec('BEGIN');
  try {
    d.prepare('DELETE FROM render WHERE video_id = ?').run(id);
    d.prepare('DELETE FROM video WHERE id = ?').run(id);
    d.exec('COMMIT');
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
  rmSync(path.join(DATA_DIR, 'renders', id), { recursive: true, force: true });
}

export const assets = (projectId: string) => all<Asset>('SELECT * FROM asset WHERE project_id = ? ORDER BY created_at', projectId);
export const asset = (id: string) => one<Asset>('SELECT * FROM asset WHERE id = ?', id);
export function insertAsset(a: Asset) {
  db().prepare(`INSERT INTO asset (id, project_id, kind, file_name, path, thumb_path, width, height, duration_ms, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(a.id, a.project_id, a.kind, a.file_name, a.path, a.thumb_path, a.width, a.height, a.duration_ms, a.created_at);
}

export const renders = (videoId: string) => all<Render>('SELECT * FROM render WHERE video_id = ? ORDER BY created_at DESC LIMIT 10', videoId);
export const render = (id: string) => one<Render>('SELECT * FROM render WHERE id = ?', id);
export function createRender(videoId: string, timeline: string, enhancedFrom: string | null = null) {
  const id = crypto.randomUUID();
  db().prepare(`INSERT INTO render (id, video_id, status, timeline, created_at, enhanced_from) VALUES (?, ?, 'queued', ?, ?, ?)`)
    .run(id, videoId, timeline, now(), enhancedFrom);
  return id;
}
export function updateRender(id: string, f: Partial<Pick<Render, 'status' | 'progress' | 'output_path' | 'error' | 'timeline'>>) {
  const r = render(id)!;
  const done = f.status && !['queued', 'processing'].includes(f.status);
  db().prepare('UPDATE render SET status = ?, progress = ?, output_path = ?, error = ?, timeline = ?, finished_at = ? WHERE id = ?')
    .run(f.status ?? r.status, f.progress ?? r.progress, f.output_path ?? r.output_path, f.error ?? r.error, f.timeline ?? r.timeline, done ? now() : r.finished_at, id);
}

// ---- Thư viện: nhân vật và sản phẩm. Ảnh tham chiếu là asset của kênh, lưu danh sách id dạng JSON. ----
type LibTable = 'character' | 'product';
const LIB_FIELDS: Record<LibTable, string[]> = {
  character: ['name', 'description', 'ref_ids', 'in_flow', 'master_id', 'home_id'],
  product: ['name', 'link', 'price', 'facts', 'avoid', 'ref_ids', 'visual_spec', 'brand'],
};
export const characters = (projectId: string) => all<Character>('SELECT * FROM character WHERE project_id = ? ORDER BY created_at', projectId);
export const products = (projectId: string) => all<Product>('SELECT * FROM product WHERE project_id = ? ORDER BY created_at', projectId);
/** Đếm số video khác trong kênh đang gắn từng sản phẩm, để mặc định ẩn sản phẩm đã làm trước đó khi chọn cho video mới. */
export function productUsage(projectId: string, excludeVideoId?: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of videos(projectId)) {
    if (v.id === excludeVideoId) continue;
    try {
      const d = JSON.parse(v.draft) as { productIds?: unknown };
      if (!Array.isArray(d.productIds)) continue;
      for (const pid of new Set(d.productIds)) {
        if (typeof pid === 'string') counts[pid] = (counts[pid] ?? 0) + 1;
      }
    } catch { /* bỏ qua bản nháp lỗi nếu có */ }
  }
  return counts;
}
export const libItem = <T>(table: LibTable, id: string) => one<T>(`SELECT * FROM ${table} WHERE id = ?`, id);
export function createLibItem(table: LibTable, projectId: string, name: string) {
  const id = crypto.randomUUID();
  db().prepare(`INSERT INTO ${table} (id, project_id, name, created_at) VALUES (?, ?, ?, ?)`).run(id, projectId, name, now());
  return id;
}
/** Chỉ cập nhật các trường có trong danh sách cho phép của bảng. */
export function updateLibItem(table: LibTable, id: string, fields: Record<string, string | null>) {
  const keys = Object.keys(fields).filter((k) => LIB_FIELDS[table].includes(k));
  if (!keys.length) return;
  db().prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => fields[k]), id);
}
export const deleteLibItem = (table: LibTable, id: string) => db().prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);

export const productBySource = (projectId: string, sourceId: string) =>
  one<Product>('SELECT * FROM product WHERE project_id = ? AND source_id = ?', projectId, sourceId);
export function createProduct(p: Omit<Product, 'id' | 'created_at' | 'visual_spec' | 'brand'> & Partial<Pick<Product, 'visual_spec' | 'brand'>>) {
  const id = crypto.randomUUID();
  db().prepare(`INSERT INTO product (id, project_id, name, link, price, facts, avoid, ref_ids, source_id, visual_spec, brand, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, p.project_id, p.name, p.link, p.price, p.facts, p.avoid, p.ref_ids, p.source_id, p.visual_spec ?? '', p.brand ?? '', now());
  return id;
}

/** Dòng DB → dữ liệu dùng cho kịch bản và prompt (camelCase). */
export const toProductInfo = (x: Product) => ({
  id: x.id, name: x.name, price: x.price, facts: x.facts, avoid: x.avoid, visualSpec: x.visual_spec, brand: x.brand,
});
export const toCharacterInfo = (c: Character) => ({
  id: c.id, name: c.name, description: c.description, inFlow: c.in_flow === 1, masterId: c.master_id, homeId: c.home_id,
});

export const posts = (projectId: string, limit = 30) =>
  all<Post>('SELECT * FROM post WHERE project_id = ? ORDER BY created_at DESC LIMIT ?', projectId, limit);
export function createPost(p: Omit<Post, 'id' | 'created_at'>) {
  const id = crypto.randomUUID();
  db().prepare('INSERT INTO post (id, project_id, topic, caption, hashtags, image_prompt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, p.project_id, p.topic, p.caption, p.hashtags, p.image_prompt, now());
  return id;
}
export const deletePost = (id: string) => db().prepare('DELETE FROM post WHERE id = ?').run(id).changes > 0;

const SEARCH_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 ngày

/** Lấy kết quả tìm ảnh đã cache nếu còn hạn; trả null nếu chưa có hoặc đã cũ. */
export function getOutfitSearchCache<T>(cacheKey: string, maxAgeMs = SEARCH_CACHE_TTL_MS): T[] | null {
  const row = one<{ items: string; created_at: string }>(
    'SELECT items, created_at FROM outfit_search_cache WHERE cache_key = ?',
    cacheKey,
  );
  if (!row) return null;
  const age = Date.now() - Date.parse(row.created_at);
  if (!Number.isFinite(age) || age > maxAgeMs) return null;
  try {
    const parsed = JSON.parse(row.items);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

/** Lưu cache kết quả tìm ảnh và giữ tối đa 200 từ khóa gần nhất để DB gọn nhẹ. */
export function setOutfitSearchCache(cacheKey: string, items: unknown[]) {
  const d = db();
  d.prepare(
    `INSERT INTO outfit_search_cache (cache_key, items, created_at) VALUES (?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET items = excluded.items, created_at = excluded.created_at`,
  ).run(cacheKey, JSON.stringify(items), now());
  d.prepare(
    `DELETE FROM outfit_search_cache
     WHERE cache_key NOT IN (SELECT cache_key FROM outfit_search_cache ORDER BY created_at DESC LIMIT 200)`,
  ).run();
}

/** Danh sách assetId ảnh outfit mẫu đã từng dùng trong các video của kênh (mới nhất trước), để tái sử dụng không tốn lượt tìm. */
/** Bản phối (tóm tắt + màu) của `limit` video gần nhất có kịch bản, trừ video đang viết: để AI không lặp màu và phụ kiện. */
export function recentLooks(projectId: string, exceptVideoId: string, limit = 5): string[] {
  const perVideo: string[][] = [];
  for (const v of videos(projectId)) {
    if (v.id === exceptVideoId) continue;
    const { scenes } = DraftSchema.parse(JSON.parse(v.draft));
    const looks = [...new Set(scenes.filter((s) => s.purpose === 'content' && s.stylingSummary).map((s) => [s.stylingSummary, s.palette.join(' ')].filter(Boolean).join(' — ')))];
    if (looks.length) perVideo.push(looks);
    if (perVideo.length === limit) break;
  }
  return perVideo.flat();
}

export function recentRefOutfitIds(projectId: string, limit = 24): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of videos(projectId)) {
    try {
      const d = JSON.parse(v.draft) as { scenes?: { refOutfitId?: unknown }[] };
      if (!Array.isArray(d.scenes)) continue;
      for (const s of d.scenes) {
        if (typeof s?.refOutfitId === 'string' && !seen.has(s.refOutfitId)) {
          seen.add(s.refOutfitId);
          out.push(s.refOutfitId);
          if (out.length >= limit) return out;
        }
      }
    } catch { /* bỏ qua bản nháp lỗi nếu có */ }
  }
  return out;
}
