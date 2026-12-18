// Chạy trên thư mục tạm: DATA_DIR tính từ process.cwd() lúc nạp module, nên đổi cwd trước khi import.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, expect, test } from 'vitest';

const dir = mkdtempSync(path.join(tmpdir(), 'studio-db-'));
const cwd = process.cwd();
process.chdir(dir);
const db = await import('../lib/db');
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
