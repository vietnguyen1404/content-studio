import { expect, test } from 'vitest';
import { buildPostPrompt, fullImagePrompt, parsePost, parseTrends, postText } from '../lib/post';

const mia = { id: 'c1', name: 'Mia', description: 'a fictional woman in her mid-20s' };

test('đọc từ khóa trong RSS Google Trends, bỏ tiêu đề kênh, giải mã &amp;', () => {
  const xml = `<rss><channel><title>Daily Search Trends</title>
    <item>\n<title>áo dài tết</title><ht:approx_traffic>200+</ht:approx_traffic></item>
    <item><title>noel &amp; tất niên</title></item></channel></rss>`;
  expect(parseTrends(xml)).toEqual(['áo dài tết', 'noel & tất niên']);
});

test('đọc kết quả của Gemini; thiếu prompt ảnh thì báo lỗi', () => {
  const ok = { topic: 'Tất niên mặc gì', caption: 'Tất niên công ty mặc gì? A hay B?', hashtags: ['tatnien'], imagePrompt: 'Mirror shot of the woman…' };
  expect(parsePost(`\`\`\`json\n${JSON.stringify(ok)}\n\`\`\``)).toEqual({ data: ok });
  expect(parsePost(JSON.stringify({ ...ok, imagePrompt: undefined }))).toMatchObject({ error: expect.stringContaining('imagePrompt') });
});

test('caption để dán: thêm câu công khai AI và dấu # đúng một lần', () => {
  expect(postText('A hay B?', ['#tatnien', 'phoido', ' '])).toBe('A hay B?\n\nẢnh do AI tạo.\n\n#tatnien #phoido');
});

test('prompt ảnh: kèm mô tả nhân vật, hoặc chỉ gọi tên khi đã cài trong Flow', () => {
  expect(fullImagePrompt('The woman sits', mia)).toContain('a fictional woman in her mid-20s');
  expect(fullImagePrompt('The woman sits', { ...mia, inFlow: true })).not.toContain('mid-20s');
  expect(fullImagePrompt('The woman sits', mia)).toContain('wearing the outfit');
});

test('lệnh cho AI có ngày, từ khóa hot và chủ đề cũ cần tránh', () => {
  const p = buildPostPrompt({ channel: 'Mia', date: 'Chủ Nhật, 13/12/2026', trends: ['áo dài tết'], recentTopics: ['Đầy tủ không có gì mặc'], character: mia });
  expect(p).toContain('13/12/2026');
  expect(p).toContain('áo dài tết');
  expect(p).toContain('KHÔNG LẶP LẠI: Đầy tủ không có gì mặc');
  expect(p).toContain('KHÔNG đặt câu hỏi');
  expect(p).toContain('ĐANG MẶC');
});
