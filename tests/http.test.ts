import { expect, test } from 'vitest';
import { isAllowed, servablePath } from '../lib/http';

test('chỉ nhận yêu cầu từ chính máy này', () => {
  expect(isAllowed('GET', '127.0.0.1:3210', null)).toBe(true);
  expect(isAllowed('GET', 'localhost:3210', null)).toBe(true);
  expect(isAllowed('GET', 'evil.example:3210', null)).toBe(false); // DNS rebinding
  expect(isAllowed('POST', '127.0.0.1:3210', 'http://127.0.0.1:3210')).toBe(true);
  expect(isAllowed('POST', '127.0.0.1:3210', 'https://evil.example')).toBe(false); // CSRF
  expect(isAllowed('PATCH', '127.0.0.1:3210', null)).toBe(false);
});

test('chỉ phục vụ tệp media trong thư mục dữ liệu', () => {
  const root = '/data';
  expect(servablePath(root, ['media', 'p', 'a', 'thumb.jpg'])).toBe('/data/media/p/a/thumb.jpg');
  expect(servablePath(root, ['renders', 'v', 'r.mp4'])).toBe('/data/renders/v/r.mp4');
  expect(servablePath(root, ['media', '..', '..', 'etc', 'passwd.jpg'])).toBeNull();
  expect(servablePath(root, ['studio.sqlite'])).toBeNull();
  expect(servablePath(root, ['media', 'p', 'notes.txt'])).toBeNull();
});
