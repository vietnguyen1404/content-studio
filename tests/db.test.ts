// Chạy trên thư mục tạm: DATA_DIR tính từ process.cwd() lúc nạp module, nên đổi cwd trước khi import.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, expect, test } from 'vitest';

const dir = mkdtempSync(path.join(tmpdir(), 'studio-db-'));
const cwd = process.cwd();
process.chdir(dir);
const db = await import('../lib/db');
const { blankScene, EMPTY_DRAFT } = await import('../lib/draft');
afterAll(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

test('xóa video: xóa cả các lần xuất và file MP4, giữ video khác', () => {
  const p = db.projects()[0].id;
  const keep = db.createVideo(p, 'giữ lại');
  const gone = db.createVideo(p, 'xóa');
  db.createRender(gone, '{}');
  mkdirSync(path.join(db.DATA_DIR, 'renders', gone), { recursive: true });
  writeFileSync(path.join(db.DATA_DIR, 'renders', gone, 'r.mp4'), 'x');

  db.deleteVideo(gone);

  expect(db.video(gone)).toBeUndefined();
  expect(db.renders(gone)).toEqual([]);
  expect(existsSync(path.join(db.DATA_DIR, 'renders', gone))).toBe(false);
  expect(db.video(keep)?.title).toBe('giữ lại');
});

test('xóa bài đăng: chỉ xóa đúng bài, id không có thì báo false', () => {
  const p = db.projects()[0].id;
  const base = { project_id: p, caption: 'c', hashtags: '[]', image_prompt: 'i' };
  const keep = db.createPost({ ...base, topic: 'giữ' });
  const gone = db.createPost({ ...base, topic: 'xóa' });

  expect(db.deletePost(gone)).toBe(true);
  expect(db.deletePost(gone)).toBe(false);
  expect(db.posts(p).map((x) => x.id)).toEqual([keep]);
});

test('lưu visual_spec, brand cho sản phẩm và master_id, home_id cho nhân vật', () => {
  const p = db.projects()[0].id;
  const prodId = db.createLibItem('product', p, 'Cardigan đỏ');
  db.updateLibItem('product', prodId, { brand: 'SHIRI HOUSE', visual_spec: 'deep red knit cardigan' });
  const prod = db.products(p).find((x) => x.id === prodId)!;
  expect(db.toProductInfo(prod)).toMatchObject({ brand: 'SHIRI HOUSE', visualSpec: 'deep red knit cardigan' });

  const charId = db.characters(p)[0].id;
  db.updateLibItem('character', charId, { master_id: 'a1', home_id: 'a2' });
  expect(db.toCharacterInfo(db.characters(p)[0])).toMatchObject({ masterId: 'a1', homeId: 'a2' });
  db.updateLibItem('character', charId, { master_id: null });
  expect(db.toCharacterInfo(db.characters(p)[0]).masterId).toBeNull();
});

test('productUsage đếm số video khác đang dùng từng sản phẩm và loại trừ video hiện tại', () => {
  const p = db.createProject('Kênh test usage', ['tiktok']);
  const p1 = db.createLibItem('product', p, 'Áo blazer');
  const p2 = db.createLibItem('product', p, 'Chân váy');
  const p3 = db.createLibItem('product', p, 'Túi xách mới');
  const v1 = db.createVideo(p, 'Video 1');
  const v2 = db.createVideo(p, 'Video 2');
  const v3 = db.createVideo(p, 'Video 3');
  db.updateVideo(v1, { draft: JSON.stringify({ productIds: [p1, p2] }) });
  db.updateVideo(v2, { draft: JSON.stringify({ productIds: [p1, p1] }) }); // trùng trong cùng video chỉ tính 1
  db.updateVideo(v3, { draft: JSON.stringify({ productIds: [] }) });

  expect(db.productUsage(p)).toEqual({ [p1]: 2, [p2]: 1 });
  expect(db.productUsage(p, v1)).toEqual({ [p1]: 1 });
  expect(db.productUsage(p, v3)[p3]).toBeUndefined();
});

test('cache kết quả tìm ảnh outfit và danh sách ảnh mẫu dùng gần đây', () => {
  const items = [{ id: '1', imageUrl: 'https://i.pinimg.com/a.jpg' }];
  db.setOutfitSearchCache('pinterest:ao-blazer', items);
  expect(db.getOutfitSearchCache('pinterest:ao-blazer')).toEqual(items);
  expect(db.getOutfitSearchCache('pinterest:ao-blazer', -1)).toBeNull(); // quá hạn

  const p = db.createProject('Kênh test recent outfits', ['tiktok']);
  const v1 = db.createVideo(p, 'V1');
  const v2 = db.createVideo(p, 'V2');
  db.updateVideo(v1, { draft: JSON.stringify({ scenes: [{ refOutfitId: 'a1' }, { refOutfitId: 'a2' }] }) });
  db.updateVideo(v2, { draft: JSON.stringify({ scenes: [{ refOutfitId: 'a2' }, { refOutfitId: 'a3' }] }) });
  expect(db.recentRefOutfitIds(p)).toEqual(['a2', 'a3', 'a1']);
});

test('recentLooks: lấy bản phối của các video gần nhất, bỏ video đang viết và cảnh trùng', () => {
  const p = db.createProject('Kênh test looks', ['tiktok']);
  const look = { ...blankScene(), purpose: 'content' as const, stylingSummary: 'Váy đen + túi navy', palette: ['#111111'] };
  const a = db.createVideo(p, 'A', { ...EMPTY_DRAFT, scenes: [{ ...look, purpose: 'hook', stylingSummary: 'Bản sai' }, look, { ...look }] });
  const b = db.createVideo(p, 'B', { ...EMPTY_DRAFT, scenes: [{ ...look, stylingSummary: 'Đang viết' }] });
  db.createVideo(p, 'Trống');
  expect(db.recentLooks(p, b)).toEqual(['Váy đen + túi navy — #111111']);
  expect(db.recentLooks(p, a)).toEqual(['Đang viết — #111111']);
});
