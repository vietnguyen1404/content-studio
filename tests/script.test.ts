import { expect, test } from 'vitest';
import { EMPTY_DRAFT, FPS } from '../lib/draft';
import { applyScript, buildScriptPrompt, fullVideoPrompt, parseScript, type Script } from '../lib/script';

const script: Script = {
  title: 'Blazer màu be',
  scenes: [
    { purpose: 'hook', seconds: 2.8, onScreenText: '3 cách phối blazer', videoPrompt: 'Full body, the woman spins and waves at the camera', showsProduct: false },
    { purpose: 'product', seconds: 4, onScreenText: 'Blazer be dáng suông', videoPrompt: 'Close-up, the woman tugs the blazer lapel', showsProduct: true },
  ],
  caption: 'Lưu lại nhé!',
  hashtags: ['#blazer', 'phoido'],
};
const mia = { id: 'c1', name: 'Mia', description: 'a fictional woman in her mid-20s' };
const blazer = { id: 'p1', name: 'Blazer be', price: '459.000đ', facts: 'Màu be\nDáng suông', avoid: 'Chống nhăn' };

test('đọc được câu trả lời dán từ chatbot: rào ```json, chữ thừa, dấu phẩy thừa', () => {
  const messy = `Đây là kịch bản của bạn:\n\`\`\`json\n${JSON.stringify(script, null, 2).replace(/"phoido"\n/, '"phoido",\n')}\n\`\`\`\nChúc bạn thành công!`;
  const r = parseScript(messy);
  expect('script' in r && r.script.scenes).toHaveLength(2);
});

test('kết quả hỏng hoặc thiếu trường: báo lỗi bằng lời thường', () => {
  expect(parseScript('xin lỗi, tôi không làm được')).toMatchObject({ error: expect.stringContaining('JSON') });
  expect(parseScript('{"title": "x", "scenes": [')).toMatchObject({ error: expect.stringContaining('lỗi định dạng') });
  const missing = parseScript(JSON.stringify({ ...script, scenes: [{ ...script.scenes[0], videoPrompt: undefined }, script.scenes[1]] }));
  expect(missing).toMatchObject({ error: expect.stringContaining('videoPrompt') });
});

test('áp kịch bản: cảnh chưa có ảnh, thời lượng làm tròn 0,5 giây, hashtag bỏ dấu #', () => {
  const d = applyScript({ ...EMPTY_DRAFT, music: { assetId: crypto.randomUUID(), volume: 0.5 } }, script);
  expect(d.scenes.map((s) => [s.assetId, s.durationFrames, s.purpose])).toEqual([[null, 3 * FPS, 'hook'], [null, 4 * FPS, 'product']]);
  expect(d.hashtags).toEqual(['blazer', 'phoido']);
  expect(d.music?.volume).toBe(0.5); // giữ nhạc đã chọn
});

test('lệnh cho AI chứa điểm được nói và không được nói của sản phẩm', () => {
  const p = buildScriptPrompt({ topic: 'phối blazer', style: 'dance', setting: '', seconds: 30, channel: 'Mia', character: mia, products: [blazer], forChat: true });
  expect(p).toContain('- Dáng suông');
  expect(p).toContain('Không được nói:\n  - Chống nhăn');
  expect(p).toContain('khoảng 30 giây');
  expect(p).toContain('"videoPrompt"'); // có mẫu JSON khi dùng chatbot
});

test('prompt video: thêm mô tả nhân vật, chỉ thêm yêu cầu mặc đúng sản phẩm ở cảnh có sản phẩm', () => {
  const [hook, product] = applyScript(EMPTY_DRAFT, script).scenes;
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('mid-20s');
  expect(fullVideoPrompt(hook, mia, [blazer])).not.toContain('Blazer be');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Match the attached product photos exactly');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Vertical 9:16 video');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Length: 4 seconds.');
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('Length: 3 seconds.'); // 2,8 giây được làm tròn tới 0,5
  // Chữ hook nằm phía trên khung hình của cảnh mở đầu: chỉ cảnh đó cần chừa trống trên đầu nhân vật.
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('top quarter of the frame empty');
  expect(fullVideoPrompt(product, mia, [blazer])).not.toContain('top quarter of the frame empty');
});

test('nhân vật đã cài trong Flow: prompt chỉ gọi tên, không kèm mô tả hay ảnh tham chiếu', () => {
  const [hook] = applyScript(EMPTY_DRAFT, script).scenes;
  const p = fullVideoPrompt(hook, { ...mia, inFlow: true }, [blazer]);
  expect(p).toContain('The main person is Mia.');
  expect(p).not.toContain('mid-20s');
  expect(p).not.toContain('reference photos');
});

test('purpose lạ do AI tự đặt không làm hỏng kịch bản', () => {
  const r = parseScript(JSON.stringify({ ...script, scenes: [{ ...script.scenes[0], purpose: 'styling' }, script.scenes[1]] }));
  expect('script' in r && r.script.scenes[0].purpose).toBe('content');
});

test('lệnh cho AI theo kiểu video và bối cảnh đã chọn', () => {
  const base = { topic: 'phối blazer', seconds: 30, channel: 'Mia', products: [] };
  expect(buildScriptPrompt({ ...base, style: 'dance', setting: '' })).toContain('trend TikTok');
  expect(buildScriptPrompt({ ...base, style: 'dance', setting: '' })).toContain('bạn tự chọn một bối cảnh');
  const vlog = buildScriptPrompt({ ...base, style: 'vlog', setting: 'phố Hội An buổi sáng' });
  expect(vlog).toContain('Daily vlog');
  expect(vlog).not.toContain('trend TikTok');
  expect(vlog).toContain('BỐI CẢNH: phố Hội An buổi sáng');
  expect(vlog).toContain('Biến hình');
  expect(vlog).not.toContain('Riêng kiểu dạo phố');
  // Dạo phố: nói với người xem nữ, mỗi cảnh giữa một mẹo, không khoe ngoại hình nhân vật.
  const walk = buildScriptPrompt({ ...base, style: 'walk', setting: 'phố cổ Hội An' });
  expect(walk).toContain('phụ nữ 25–34');
  expect(walk).toContain('9. Riêng kiểu dạo phố: mỗi cảnh giữa có onScreenText là một mẹo');
  expect(walk).not.toContain('nhìn thẳng vào ống kính');
  expect(walk).not.toContain('Biến hình');
  expect(walk).not.toContain('Outfit được chốt');
});

test('kiểu một món nhiều cách phối: hook 1,5 giây, mỗi look 3 giây, máy và chỗ đứng cố định', () => {
  const base = { topic: 'cardigan đỏ mặc Tết', channel: 'Mia', products: [], style: 'looks' as const, setting: '' };
  const p = buildScriptPrompt({ ...base, seconds: 12 });
  expect(p).toContain('ĐỘ DÀI: khoảng 13.5 giây'); // 1,5 + 4 look × 3
  expect(p).toContain('Chia đúng 5 cảnh');
  expect(p).toContain('Cấm câu chỉ hỏi về món đồ mà không có dịp'); // hook phải gắn với một dịp hoặc tình huống
  expect(p).toContain('BỐI CẢNH: góc phòng có tường trơn');
  expect(p).toContain('video nhảy đổi đồ, không phải video giới thiệu quần áo');
  expect(p).not.toContain('chỉnh cổ tay áo'); // động tác kiểu review đã bỏ
  // Luật của các kiểu khác trái với định dạng này phải vắng mặt.
  for (const s of ['CHỈ được là 4, 6 hoặc 8', 'khác cỡ cảnh', 'không phải phòng trống', 'công thức phối', 'Outfit được chốt', 'Biến hình', 'Riêng kiểu dạo phố'])
    expect(p).not.toContain(s);
  expect(buildScriptPrompt({ ...base, seconds: 35 })).toContain('Chia đúng 7 cảnh'); // tối đa 6 look
  expect(buildScriptPrompt({ ...base, seconds: 12, setting: 'studio tường xám' })).toContain('BỐI CẢNH: studio tường xám');
  // Prompt cho Flow: mọi cảnh cùng khung hình, người nhún nhảy tại chỗ.
  const [, look] = applyScript(EMPTY_DRAFT, script).scenes;
  const f = fullVideoPrompt(look, mia, [blazer], 'looks');
  expect(f).toContain('dances lightly on the spot');
  expect(f).toContain('feet stay on the same spot');
  expect(f).toContain('top quarter of the frame empty');
  expect(f).not.toContain('no standing still');
  expect(fullVideoPrompt(look, mia, [blazer])).toContain('no standing still'); // các kiểu khác không đổi
});
