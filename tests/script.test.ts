import { expect, test } from 'vitest';
import { EMPTY_DRAFT, FPS, mediaDefaults, syncMotionDance } from '../lib/draft';
import { buildTextClips } from '../lib/overlay';
import { midGrooveSkipSec } from '../lib/render';
import { cleanProductKeyword, pinterestUrl } from '../lib/outfit-query';
import {
  applyScript, buildDescribeOutfitPrompt, buildHookVideoPrompt, buildScriptPrompt, DEFAULT_ROOM_EN, detectHookMotion,
  fixedSeconds, fullOutfitTransferPrompt, fullTryOnPrompt, fullVideoPrompt, homePhotoPrompt, HOOK_MOTION_PRESETS,
  lookCountFor, masterPhotoPrompt, DANCE_ROOM_EN, motionDancePrompt, parseOutfitRead, parseScript, sceneLocation, type Script, upcomingOccasions,
} from '../lib/script';

const script: Script = {
  title: 'Blazer màu be',
  scenes: [
    { purpose: 'hook', seconds: 2.8, onScreenText: '3 cách phối blazer', videoPrompt: 'Full body, the woman steps forward in the sunlit room', showsProduct: false },
    { purpose: 'product', seconds: 4, onScreenText: 'Blazer be dáng suông', videoPrompt: 'Close-up, the woman tugs the blazer lapel', showsProduct: true },
  ],
  caption: 'Lưu lại nhé!',
  hashtags: ['#blazer', 'phoido'],
};
const mia = { id: 'c1', name: 'Mia', description: 'a fictional woman in her mid-20s' };
const blazer = {
  id: 'p1', name: 'Blazer be', price: '459.000đ', facts: 'Màu be\nDáng suông', avoid: 'Chống nhăn',
  visualSpec: 'warm beige double-breasted linen blazer with 4 tortoiseshell buttons', brand: 'SHIRI HOUSE',
};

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

test('áp kịch bản: cảnh chưa có ảnh, thời lượng làm tròn 0,5 giây, tự sinh lớp chữ, hashtag bỏ dấu #', () => {
  const d = applyScript({ ...EMPTY_DRAFT, music: { assetId: crypto.randomUUID(), volume: 0.5 } }, script);
  expect(d.scenes.map((s) => [s.assetId, s.durationFrames, s.purpose])).toEqual([[null, 3 * FPS, 'hook'], [null, 4 * FPS, 'product']]);
  expect(d.hashtags).toEqual(['blazer', 'phoido']);
  expect(d.music?.volume).toBe(0.5);
  expect(d.textAuto).toBe(true);
  expect(d.textClips).toHaveLength(2);
  // Kiểu không cố định nhịp (vlog, dạo phố, nhảy) cũng giữ câu mời bình luận của AI.
  const vlog = applyScript({ ...EMPTY_DRAFT, style: 'vlog' }, { ...script, ctaText: ' Team váy hay team quần? ' });
  expect(vlog.ctaText).toBe('Team váy hay team quần?');
  expect(vlog.textClips.at(-1)?.text).toBe('Team váy hay team quần?');
});

test('lệnh cho AI chứa điểm được nói, không được nói, visualSpec và brand của sản phẩm', () => {
  const p = buildScriptPrompt({ topic: 'phối blazer', style: 'dance', setting: '', seconds: 30, channel: 'Mia', character: mia, products: [blazer], forChat: true });
  expect(p).toContain('- Dáng suông');
  expect(p).toContain('Không được nói:\n  - Chống nhăn');
  expect(p).toContain('SHIRI HOUSE');
  expect(p).toContain('tortoiseshell buttons');
  expect(p).toContain('khoảng 30 giây');
  expect(p).toContain('"videoPrompt"');
});

test('prompt video: thêm mô tả nhân vật, chỉ thêm yêu cầu giữ đúng sản phẩm ở cảnh có sản phẩm', () => {
  const [hook, product] = applyScript(EMPTY_DRAFT, script).scenes;
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('mid-20s');
  expect(fullVideoPrompt(hook, mia, [blazer])).not.toContain('Blazer be');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Outfit lock: Blazer be (warm beige double-breasted');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Preserve every detail from the starting frame');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('close-up shot');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Clip length: 6 seconds');
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('Clip length: 4 seconds');
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('Alive, not posed');
  expect(fullVideoPrompt(product, mia, [blazer])).not.toContain('Alive, not posed');
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('top quarter of the frame empty');
  expect(fullVideoPrompt(product, mia, [blazer])).not.toContain('top quarter of the frame empty');
});

test('nhân vật đã cài trong Flow: prompt chỉ gọi tên, không kèm mô tả', () => {
  const [hook] = applyScript(EMPTY_DRAFT, script).scenes;
  const p = fullVideoPrompt(hook, { ...mia, inFlow: true }, [blazer]);
  expect(p).toContain('The main person is Mia.');
  expect(p).not.toContain('mid-20s');
});

test('purpose lạ do AI tự đặt không làm hỏng kịch bản', () => {
  const r = parseScript(JSON.stringify({ ...script, scenes: [{ ...script.scenes[0], purpose: 'styling' }, script.scenes[1]] }));
  expect('script' in r && r.script.scenes[0].purpose).toBe('content');
});

test('lệnh cho AI theo kiểu video và không gian đã chọn', () => {
  const base = { topic: 'phối blazer', seconds: 30, channel: 'Mia', products: [] };
  expect(buildScriptPrompt({ ...base, style: 'dance', setting: '' })).toContain('Editorial Rhythm');
  const vlog = buildScriptPrompt({ ...base, style: 'vlog', setting: 'phố Hội An buổi sáng' });
  expect(vlog).toContain('Daily Stylist Vlog');
  expect(vlog).toContain('KHÔNG GIAN CHỮ KÝ: phố Hội An buổi sáng');
  expect(vlog).not.toContain('Riêng kiểu dạo phố');
  const walk = buildScriptPrompt({ ...base, style: 'walk', setting: 'phố cổ Hội An' });
  expect(walk).toContain('phụ nữ 25–34');
  expect(walk).toContain('9. Riêng kiểu dạo phố: mỗi cảnh giữa có onScreenText là một mẹo');
  expect(walk).not.toContain('Outfit được chốt');
});

test('kiểu looks (Sunlit Atelier): Mặc Cơ Bản → 3 Bản Phối Có Gu (2,2s + 3×3,4s + 1,5s = 13,9s), bỏ hẳn đồ ngủ/lô cuốn tóc và không dùng hàng thật', () => {
  expect(lookCountFor(10)).toBe(3);
  expect(lookCountFor(18)).toBe(3);
  expect(fixedSeconds('looks', ['hook', 'content', 'content', 'content'])).toEqual([2.2, 3.4, 3.4, 4.9]);

  const base = { topic: 'cardigan đỏ mặc Tết', channel: 'Mia', character: mia, products: [blazer], style: 'looks' as const, setting: '', today: new Date(2026, 11, 19) };
  const p = buildScriptPrompt({ ...base, seconds: 12 });
  expect(p).toContain('Sunlit Fitting Atelier');
  expect(p).toContain('ĐỘ DÀI: khoảng 13.9 giây');
  expect(p).toContain('Chia ĐÚNG 4 cảnh');
  expect(p).toContain('STYLE 01–03');
  expect(p).toContain('Model Off-Duty');
  expect(p).toContain('quần short len tăm cạp cao');
  expect(p).toContain('TUYỆT ĐỐI KHÔNG dùng "product", "real_photo"');
  expect(p).toContain('LUẬT STYLIST ĐỘC BẢN CỦA KÊNH');
  expect(p).toContain('MỖI BỘ CHỈ MỘT ĐIỂM NHẤN');
  expect(p).not.toMatch(/đủ cả 4 lớp|CẤM combo an toàn/);
  expect(p).toContain('1 dòng công thức tỷ lệ / phối chất liệu siêu gọn 4–7 từ');
  expect(p).not.toContain('mediaSource "real_photo"');

  const applied = applyScript({ ...EMPTY_DRAFT, style: 'looks' }, {
    ...script,
    hookOptions: ['Mặc blazer *buông xuôi* dễ cứng 👀', 'Mặc blazer sao không giống *đi họp*?'],
    caption: 'Đổi dáng quần cái nhìn thanh thoát hẳn ✨',
    captionOptions: ['Đổi dáng quần cái nhìn thanh thoát hẳn ✨', 'Mấy bà hợp Style 01 hay 02 hơn?'],
    scenes: [
      { purpose: 'hook', seconds: 2.2, onScreenText: 'Mặc blazer *buông xuôi* dễ cứng 👀', videoPrompt: 'Hook prompt', showsProduct: true },
      {
        purpose: 'content', seconds: 1.9, onScreenText: 'Quần xếp ly cao: gọn eo', videoPrompt: 'Style 01 prompt',
        showsProduct: true, stylingNote: 'charcoal pleated trousers', stylingSummary: 'Quần xếp ly xám + slingback đỏ rượu', palette: ['#F5F0E6', '#111111'], tag: 'ĐI LÀM',
      },
      { purpose: 'product', seconds: 2, onScreenText: 'Cận vải', videoPrompt: 'Close-up', showsProduct: true, mediaSource: 'real_photo' },
    ],
  });
  expect(applied.scenes).toHaveLength(2);
  expect(applied.scenes.every((s) => s.mediaSource === 'flow')).toBe(true);
  expect(applied.textClips.some((c) => c.text === 'STYLE 01')).toBe(true);
  expect(applied.textClips.some((c) => c.text === 'OOTD')).toBe(false);

  const lookPrompt = fullVideoPrompt(applied.scenes[1], mia, [blazer], 'looks');
  expect(lookPrompt).toContain('bright lamp-lit fitting studio');
  expect(lookPrompt).toContain('One clean, physics-driven editorial lookbook motion');
  expect(lookPrompt).toContain('trims up to ~0.75s from the start');
  expect(lookPrompt).not.toContain('pajama');
  expect(lookPrompt).not.toContain('milky-ivory porcelain');

  const hookPrompt = fullVideoPrompt(applied.scenes[0], mia, [blazer], 'looks');
  expect(hookPrompt).toContain('personal-stylist opening action already underway on frame 0');
  expect(hookPrompt).toContain('Do NOT perform TikTok wrist-dances');
  expect(hookPrompt).toContain('trims up to ~0.8s from the start');

  // 5 preset chuyển động Editorial Stylist tự nhận diện chính xác, không còn bất kỳ dấu vết đồ ngủ hay tham chiếu kênh cũ.
  expect(HOOK_MOTION_PRESETS).toHaveLength(5);
  for (const preset of HOOK_MOTION_PRESETS) {
    const generated = buildHookVideoPrompt(preset.id, { style: 'looks', productName: 'Blazer be', seconds: 2.2 });
    expect(detectHookMotion(generated)).toBe(preset.id);
    expect(generated).not.toContain('pajama');
    expect(generated).not.toContain('hair roller');
  }
  const baseKick = buildHookVideoPrompt('heel_kick', { style: 'showcase', seconds: 2.2 });
  expect(baseKick).toContain('cream ribbed cropped camisole top');
  expect(baseKick).toContain('lounge shorts');
  expect(baseKick).toContain('brushed-brass garment rack');
});

test('kiểu showcase (Sunlit Atelier): 3 cảnh AI Flow (2,2s Base Tối Giản + 3,2s chính diện + 4,7s nắng xiên & CTA = 10,1s)', () => {
  expect(fixedSeconds('showcase', ['hook', 'content', 'content'])).toEqual([2.2, 3.2, 4.7]);
  const p = buildScriptPrompt({
    topic: 'Tết miền Nam mặc gì với quần jean', channel: 'Mia', products: [blazer],
    style: 'showcase', setting: '', seconds: 10, today: new Date(2026, 11, 19), forChat: true,
  });
  expect(p).toContain('Sunlit Atelier');
  expect(p).toContain('ĐỘ DÀI: khoảng 10.1 giây');
  expect(p).toContain('Chia ĐÚNG 3 cảnh');
  expect(p).toContain('showsProduct là false');
  expect(p).toContain('Model Off-Duty');
  expect(p).not.toContain('pajama');

  const d = applyScript({ ...EMPTY_DRAFT, style: 'showcase' }, {
    ...script,
    scenes: [
      { purpose: 'hook', seconds: 2.2, onScreenText: 'Tết *miền Nam* mặc sao sang?', videoPrompt: 'Hook', showsProduct: true, stylingNote: 'should be cleared' },
      { purpose: 'content', seconds: 3.2, onScreenText: 'Tông be chấm đỏ rượu: sáng da', videoPrompt: 'Front', showsProduct: true },
      { purpose: 'content', seconds: 3.2, onScreenText: 'Đi cùng slingback hợp tiệc', videoPrompt: 'Side', showsProduct: true },
      { purpose: 'product', seconds: 2.5, onScreenText: 'Cúc thật', videoPrompt: 'Zoom', showsProduct: true, mediaSource: 'real_photo' },
    ],
    ctaText: 'Diện mùng mấy hợp nhất?',
  }, { brand: 'SHIRI HOUSE' });
  expect(d.scenes).toHaveLength(3);
  expect(d.scenes.map((s) => s.durationFrames / FPS)).toEqual([2.2, 3.2, 4.7]);
  expect(d.scenes[0].showsProduct).toBe(false);
  expect(d.scenes[0].stylingNote).toBe('');
  expect(d.textClips.some((c) => c.text === 'SHIRI HOUSE')).toBe(true);
  expect(d.textClips.some((c) => c.text === 'OOTD')).toBe(false);
  expect(fullVideoPrompt({ ...d.scenes[0], showsProduct: true }, mia, [blazer], 'showcase')).not.toContain('Outfit lock:');
  expect(fullVideoPrompt(d.scenes[1], mia, [blazer], 'showcase')).toContain('Outfit lock: Blazer be');
});

test('prompt ghép đồ (Try-On) và bộ ảnh nền Sunlit Atelier dùng lại của nhân vật (không còn đồ ngủ/lô cuốn tóc)', () => {
  const tryOn = fullTryOnPrompt(blazer, 'paired with black pleated skirt', { outdoorSetting: 'warm atelier' });
  expect(tryOn).toContain('elevated stylist outfit centered on the exact hero garment');
  expect(tryOn).toContain('Blazer be (warm beige double-breasted');
  expect(tryOn).toContain('NO strap, scarf, or accessory covers the front');
  expect(tryOn).toContain('warm atelier');

  const offDutyHook = fullTryOnPrompt(blazer, '', { atHome: true });
  expect(offDutyHook).toContain('model off-duty before styling');
  expect(offDutyHook).toContain('lounge shorts');
  expect(offDutyHook).toContain('cropped camisole top');
  expect(offDutyHook).toContain('claw clip');
  expect(offDutyHook).not.toContain('pajama');
  expect(offDutyHook).not.toContain('hair roller');

  expect(masterPhotoPrompt(mia)).toContain('LED neon sign');
  // Đèn tên của kênh: có trong ảnh và clip ở phòng mặc định, không lọt sang không gian riêng.
  expect(masterPhotoPrompt(mia)).toContain('no text anywhere except the Minh Anh neon sign');
  expect(masterPhotoPrompt(mia, 'phố cổ Hội An')).not.toMatch(/neon|Minh Anh/);
  const lookScene = { ...applyScript(EMPTY_DRAFT, script).scenes[1], purpose: 'content' as const };
  expect(fullVideoPrompt(lookScene, mia, [blazer], 'looks')).toContain('neon name sign on the wall stays exactly');
  expect(fullVideoPrompt(lookScene, mia, [blazer], 'looks', 'phố cổ Hội An')).not.toContain('neon');
  expect(DEFAULT_ROOM_EN).not.toContain('"'); // AI chép đoạn này vào JSON
  // Đã cài trong Flow vẫn phải kèm mô tả, nếu không Flow tự đoán màu da, tóc, dáng.
  for (const p of [masterPhotoPrompt, homePhotoPrompt]) expect(p({ ...mia, inFlow: true })).toContain(`Mia, ${mia.description}`);
  expect(homePhotoPrompt({ ...mia, inFlow: true })).toContain('chic off-duty fashion model');
  expect(homePhotoPrompt({ ...mia, inFlow: true })).toContain('lounge shorts');
  expect(homePhotoPrompt({ ...mia, inFlow: true })).not.toContain('pajama');
  // Màu da của mọi ảnh ghép đồ chép từ hai ảnh gốc này.
  for (const p of [masterPhotoPrompt(mia), homePhotoPrompt(mia)]) {
    expect(p).toContain('very fair, bright porcelain-white skin');
    expect(p.indexOf('her skin:')).toBeLessThan(p.indexOf('wearing')); // tả da trước đồ mặc và phòng, để cuối prompt AI hay bỏ qua
    expect(p).not.toMatch(/sunlit|sunbeam|sunlight|daylight|curtain/); // nắng từ phía sau làm da tối
    expect(p).toContain('eyes locked on the lens');
    expect(p).not.toContain('head to shoes');
  }
  expect(homePhotoPrompt(mia)).toContain('Barefoot');
  expect(homePhotoPrompt(mia)).toContain('square to the lens'); // chính diện để thấy rõ mặt trước món đồ khi ghép
  expect(homePhotoPrompt(mia) + offDutyHook).not.toContain('flat slides');
});

test('lịch mùa vụ trả về các dịp trong 60 ngày tới theo thứ tự gần nhất trước', () => {
  const dec = upcomingOccasions(new Date(2026, 11, 19), 60);
  expect(dec[0]).toBe('Giáng sinh (24/12)');
  expect(dec).toContain('Tết Nguyên đán (6/2)');
  expect(dec).toContain('Valentine (14/2)');
});

test('đọc được JSON mô tả ảnh outfit mẫu', () => {
  const parsed = parseOutfitRead(`\`\`\`json
{
  "onScreenText": "Váy lụa kem + boots nhăn: tôn chân",
  "tag": "TIỆC TỐI",
  "stylingNote": "cream lace-trim satin midi skirt, cream slouchy knee-high boots",
  "stylingSummary": "Váy lụa kem viền ren + boots kem cao cổ",
  "palette": ["#F5F0E6", "#7A1F2B"]
}
\`\`\``);
  expect('result' in parsed && parsed.result).toMatchObject({
    onScreenText: 'Váy lụa kem + boots nhăn: tôn chân',
    tag: 'TIỆC TỐI',
    palette: ['#F5F0E6', '#7A1F2B'],
  });
});

test('chép outfit từ ảnh mẫu (Shop 2 ảnh / Pinterest 3 ảnh), prompt đọc ảnh Vision và link tìm ảnh phối', () => {
  const shop = fullOutfitTransferPrompt('shop', blazer, { outdoorSetting: 'sunlit atelier' });
  expect(shop).toContain('Complete outfit transfer (from Image 2)');
  expect(shop).toContain('sunlit atelier');

  const inspo = fullOutfitTransferPrompt('inspo', blazer);
  expect(inspo).toContain('Hero garment (from Image 2 — STRICT COLOR LOCK)');
  expect(inspo).toContain('IMPORTANT COLOR HARMONIZATION');

  const visionPrompt = buildDescribeOutfitPrompt({ topic: 'croptop', mode: 'inspo', setting: '', product: blazer });
  expect(visionPrompt).toContain('Sunlit Fitting Atelier');
  expect(visionPrompt).toContain('công thức phối / tỷ lệ siêu gọn 4–7 từ');

  expect(cleanProductKeyword('[Hàng NEW]Áo Thun polo Tay Ngắn Màu Sắc Đơn Giản Top Nữ P1')).toBe('Áo Thun polo Tay Ngắn');
  expect(cleanProductKeyword('SẴN KHO Áo khoác len nữ cardigan cúc đồng chất len lông thỏ dầy mềm mịn SUMIISHOP mã AL28'))
    .toBe('Áo khoác len cardigan cúc đồng');
  expect(cleanProductKeyword('[ MÀU MỚI ] Áo Thắt Eo Ôm Body DILYSHOP 315 - Cổ Tròn Tay Ngắn')).toBe('Áo Thắt Eo Ôm Body Cổ');
  expect(pinterestUrl('[Hàng NEW]Áo Thun polo Tay Ngắn Nữ P1')).toBe(`https://www.pinterest.com/search/pins/?q=${encodeURIComponent('phối đồ Áo Thun polo Tay Ngắn nữ hàn quốc')}`);
});

test('stylingNote dài > 300 ký tự không bị Zod âm thầm xóa trắng khi đọc kịch bản', () => {
  const longNote = 'paired with high-waisted deep-pleated charcoal wide-leg trousers, French tuck with slim black leather belt and gold buckle, burgundy pointed-toe slingback heels, glossy burgundy baguette bag tucked neatly at her side, sleek low bun secured with tortoiseshell claw clip, thin square-face gold watch, and delicate gold hoop earrings';
  const parsed = parseScript(JSON.stringify({
    ...script,
    scenes: [{ ...script.scenes[0], stylingNote: longNote, stylingSummary: 'Quần âu xám + slingback đỏ rượu' }, script.scenes[1]],
  }));
  expect('script' in parsed && parsed.script.scenes[0].stylingNote).toBe(longNote);
});

test('luật chống viết sai chủ đề: chủ đề ưu tiên, hình khớp hook, đúng bối cảnh, không lặp bản phối, có CTA và nhịp gọn', () => {
  const base = { topic: '1m58 mặc váy dài: bản sai là áo len phủ ngoài', channel: 'Mia', products: [blazer], forChat: true };
  const setting = 'phòng ngủ có "gương đứng"';
  for (const style of ['looks', 'showcase', 'vlog', 'walk', 'dance'] as const) {
    const p = buildScriptPrompt({ ...base, style, setting, seconds: 15, recentLooks: ['Váy lụa + boots — #111111'] });
    expect(p).toContain('ƯU TIÊN CAO NHẤT — BÁM CHỦ ĐỀ');
    expect(p).toContain('HÌNH KHỚP CHỮ');
    expect(p).toContain('- Váy lụa + boots — #111111');
    expect(p).toContain('ctaText (BẮT BUỘC');
    expect(p).toContain('để ở link');
    expect(p).not.toContain('LED neon sign'); // không gian riêng thay hẳn phòng thay đồ, kể cả trong mẫu JSON
    expect(p).not.toMatch(/undefined|90%/);
    expect(() => JSON.parse(p.slice(p.lastIndexOf('\n{\n')))).not.toThrow();
  }
  const looks = buildScriptPrompt({ ...base, style: 'looks', setting: '', seconds: 10 });
  expect(looks).toContain('Trường hợp này CẤM croptop');
  expect(looks).toContain('LED neon sign');
  expect(looks).not.toContain('BẢN PHỐI CỦA CÁC VIDEO GẦN ĐÂY');
  expect(buildScriptPrompt({ ...base, style: 'vlog', setting: '', seconds: 15 })).toContain('CHỈ được là 2.5, 3 hoặc 3.5');

  // Ghép ảnh cảnh 1: có ghi đồ mặc (bản sai) thì mặc đúng vậy, không ép croptop; nền giữ theo ảnh gốc.
  const wrong = fullTryOnPrompt(blazer, 'oversized sweater worn untucked, flat shoes', { atHome: true });
  expect(wrong).toContain('oversized sweater worn untucked');
  expect(wrong).not.toMatch(/camisole|lounge shorts/);
  const scene = { ...applyScript(EMPTY_DRAFT, script).scenes[0] };
  expect(fullVideoPrompt(scene, mia, [blazer], 'looks', setting)).not.toMatch(/neon|fitting studio/);
});

test('mọi prompt ghép đồ: trong phòng khóa nền ảnh Master, chỉ ở ngoài mới thay nền', () => {
  const build = [
    (outdoorSetting?: string) => fullOutfitTransferPrompt('shop', blazer, { outdoorSetting }),
    (outdoorSetting?: string) => fullOutfitTransferPrompt('inspo', blazer, { outdoorSetting }),
    (outdoorSetting?: string) => fullTryOnPrompt(blazer, 'black skirt', { outdoorSetting }),
    (outdoorSetting?: string) => fullTryOnPrompt(blazer, '', { outdoorSetting, atHome: true }),
  ];
  for (const p of build) {
    for (const indoor of [p(), p('  ')]) {
      expect(indoor).toContain('Edit Image 1');
      expect(indoor).toContain('Background lock (from Image 1');
      // Không tả phòng bằng chữ hay đòi ảnh mới: hai thứ này làm AI vẽ lại phòng.
      expect(indoor).not.toMatch(/fresh new image|garment rack|neon|Background \(REPLACE\)/);
    }
    const outside = p('phố cổ Hội An');
    expect(outside).toContain('place the person in this location: phố cổ Hội An');
    expect(outside).not.toMatch(/Background lock|Edit Image 1|empty wall|baseboard/);
  }
});

test('mỗi clip phải có một điểm nhấn rõ, không còn lệnh nhún nhẹ và xoay vai qua lại', () => {
  const weak = /shoulders about 1\d degrees|15–20°|20–25°|đổi trụ hông|unhurried weight|softly through the last frame|subtle 20-degree/;
  for (const style of ['looks', 'showcase'] as const) {
    const p = buildScriptPrompt({ topic: 'phối blazer', style, setting: '', seconds: 10, channel: 'Mia', products: [blazer], forChat: true });
    expect(p).toContain('ĐÚNG MỘT ĐIỂM NHẤN');
    expect(p).toContain('plants her front foot in a crisp stop');
    expect(p.replace(/- CẤM dùng làm động tác chính.*/g, '')).not.toMatch(weak);
    const scenes = applyScript({ ...EMPTY_DRAFT, style }, { ...script, scenes: [script.scenes[0], { ...script.scenes[1], purpose: 'content' }, { ...script.scenes[1], purpose: 'content' }] }).scenes;
    // Đỉnh động tác phải nằm trong đoạn clip được giữ lại sau khi cắt đầu.
    for (const s of scenes) {
      const v = fullVideoPrompt(s, mia, [blazer], style);
      expect(v).toContain('not swaying in place');
      expect(v).not.toMatch(weak);
      const peak = Number(v.match(/peak at about ([\d.]+)s/)![1]);
      expect(peak).toBeGreaterThan(0.8);
      expect(peak).toBeLessThan(0.75 + s.durationFrames / FPS);
    }
  }
  const describe = buildDescribeOutfitPrompt({ topic: 'x', mode: 'shop', setting: '', product: blazer });
  expect(describe).toContain('SẢI BƯỚC & DỪNG DỨT KHOÁT');
});

test('chế độ mặc định khóa cứng nền gốc cho Ảnh ở nhà và Ảnh Master (kể cả khi AI trả thừa sceneSetting)', () => {
  const prompt = buildScriptPrompt({ topic: 'Áo sơ mi kẻ sọc', seconds: 12, channel: 'Mia', style: 'looks', setting: '', products: [blazer], forChat: true });
  expect(prompt).not.toContain('sceneSetting');
  expect(prompt).not.toContain('voiceText');
  expect(prompt).toContain('CẤM hỏi so sánh món đồ không hề có trên hình');

  const applied = applyScript({ ...EMPTY_DRAFT, style: 'looks', multiScene: false }, {
    ...script,
    scenes: [
      { ...script.scenes[0], shotSize: 'medium', sceneSetting: 'office corridor' },
      { ...script.scenes[1], purpose: 'content', shotSize: 'medium', sceneSetting: 'sunlit cafe' },
    ],
  });
  expect(applied.scenes[0].sceneSetting).toBe('');
  expect(applied.scenes[0].shotSize).toBe('full');
  expect(applied.scenes[1].sceneSetting).toBe('');
  expect(applied.scenes[1].shotSize).toBe('full');

  for (const atHome of [true, false]) {
    for (const shotSize of ['full', 'medium'] as const) {
      const p = fullTryOnPrompt(blazer, 'cream pleated trousers', { outdoorSetting: '', shotSize, atHome });
      expect(p).toContain('Edit Image 1:');
      expect(p).toContain('Background lock (from Image 1 — HIGHEST PRIORITY)');
      expect(p).not.toContain('Background (REPLACE)');
    }
  }
});

test('ảnh outfit mẫu chọn trước: lệnh tả đúng thứ tự ảnh, kịch bản tự gắn ảnh vào từng bản phối', () => {
  const base = { topic: 'phối blazer', setting: '', seconds: 10, channel: 'Mia', products: [blazer] };
  const p = buildScriptPrompt({ ...base, style: 'looks', productImage: true, lookRefs: 2 });
  expect(p).toContain('Ảnh 1: SẢN PHẨM CHÍNH');
  expect(p).toContain('Ảnh 2: OUTFIT MẪU cho STYLE 01');
  expect(p).toContain('Ảnh 3: OUTFIT MẪU cho STYLE 02');
  expect(p).not.toContain('Ảnh 4:');
  expect(p).toContain('Bản phối không có ảnh mẫu thì tự phối');
  expect(buildScriptPrompt({ ...base, style: 'looks', lookRefs: 3 })).toContain('Ảnh 1: OUTFIT MẪU cho STYLE 01');
  expect(buildScriptPrompt({ ...base, style: 'looks', lookRefs: 3 })).not.toContain('Bản phối không có ảnh mẫu');
  expect(buildScriptPrompt({ ...base, style: 'showcase', productImage: true, lookRefs: 3 })).not.toContain('Ảnh 3:');
  expect(buildScriptPrompt({ ...base, style: 'vlog', productImage: true, lookRefs: 1 })).toContain('Ảnh 2: OUTFIT MẪU cho ĐÚNG HAI CẢNH CUỐI');
  expect(buildScriptPrompt({ ...base, style: 'walk', productImage: true, lookRefs: 3 })).toMatch(/Ảnh 2: OUTFIT MẪU cho MỌI cảnh(?![^]*Ảnh 3:)/);
  expect(buildScriptPrompt({ ...base, style: 'looks' })).not.toContain('ẢNH ĐÍNH KÈM');

  const [a, b, prod] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const content = { ...script.scenes[1], purpose: 'content' as const };
  const s = { ...script, scenes: [script.scenes[0], content, content, content] };
  const refsOf = (style: 'looks' | 'showcase' | 'vlog' | 'walk', lookRefIds: string[], productRefIds: string[]) =>
    applyScript({ ...EMPTY_DRAFT, style, lookRefIds }, s, { productRefIds }).scenes.map((x) => [x.refOutfitId, x.refOutfitMode]);
  expect(refsOf('looks', [a, b], [prod])).toEqual([[null, 'shop'], [a, 'inspo'], [b, 'inspo'], [null, 'shop']]);
  expect(refsOf('looks', [prod], [prod])[1]).toEqual([prod, 'shop']); // ảnh shop đã phối sẵn
  expect(refsOf('looks', [a], [])[1]).toEqual([a, 'shop']); // chưa có ảnh sản phẩm riêng
  expect(refsOf('showcase', [a, b], [prod]).slice(1)).toEqual([[a, 'inspo'], [a, 'inspo'], [a, 'inspo']]);
  expect(refsOf('vlog', [a, b], [prod]).map(([id]) => id)).toEqual([null, null, a, a]); // hai cảnh đầu là bản thử bị loại
  expect(refsOf('walk', [a, b], [prod]).map(([id]) => id)).toEqual([a, a, a, a]);
  expect(refsOf('walk', [], [prod]).map(([id]) => id)).toEqual([null, null, null, null]);
  expect(sceneLocation({ videoPrompt: 'a lantern street' }, ' phố cổ Hội An ')).toBe('phố cổ Hội An');
  expect(sceneLocation({ videoPrompt: 'a lantern street' }, '')).toContain('"a lantern street"');
});

test('dance theo video mẫu: tự có một cảnh, không cần kịch bản, clip giữ trọn độ dài và không bị cắt đầu', () => {
  const [ref, prod] = [crypto.randomUUID(), crypto.randomUUID()];
  const picked = syncMotionDance({ ...EMPTY_DRAFT, style: 'dance' }, []); // vừa chọn kiểu dance: có sẵn một cảnh
  expect(picked.scenes).toHaveLength(1);
  expect(picked.scenes[0]).toMatchObject({ videoPrompt: '', text: '', refOutfitId: null, showsProduct: false });
  const d = syncMotionDance({ ...picked, lookRefIds: [ref], productIds: [prod] }, [prod]); // chọn outfit sau: cảnh đi theo
  expect(d.scenes).toHaveLength(1);
  expect(d.scenes[0]).toMatchObject({ id: picked.scenes[0].id, refOutfitId: ref, refOutfitMode: 'inspo', showsProduct: true });
  expect(buildTextClips(d)).toEqual([]); // dance không cần chữ
  expect(syncMotionDance({ ...d, style: 'vlog' }, []).scenes).toEqual([]); // đổi kiểu: bỏ cảnh nhảy còn trống
  const withClip = { ...d, scenes: [{ ...d.scenes[0], assetId: ref }] };
  expect(syncMotionDance({ ...withClip, style: 'vlog' }, []).scenes).toEqual(withClip.scenes); // đã có clip thì giữ
  const scripted = applyScript({ ...EMPTY_DRAFT, style: 'dance' }, script);
  expect(syncMotionDance({ ...scripted, lookRefIds: [ref] }, []).scenes).toEqual(scripted.scenes); // cảnh theo kịch bản: để yên

  const clip = { ...d.scenes[0], ...mediaDefaults({ id: ref, kind: 'video', width: 1080, height: 1920, durationMs: 9_500 }, 0) };
  expect(clip.durationFrames).toBe(9.5 * FPS);
  expect(midGrooveSkipSec({ ...clip, durationFrames: 6 * FPS }, 9.5, false)).toBe(0); // rút ngắn cảnh vẫn không lệch nhạc
  expect(motionDancePrompt()).toContain('Keep the exact body motion');

  // Nền mặc định: căn hộ cao cấp có đèn tên; không gian người dùng nhập thì thay hẳn, không kèm đèn tên.
  expect(DANCE_ROOM_EN).toMatch(/luxury high-rise apartment.*Minh Anh/);
  expect(DANCE_ROOM_EN).not.toContain('"');
  expect(motionDancePrompt()).toContain('exact location in the attached image'); // nền theo ảnh ghép, không tả lại bằng lời để khỏi chọi nhau
  expect(motionDancePrompt()).not.toContain(DANCE_ROOM_EN);
  expect(motionDancePrompt('', false)).toContain(DANCE_ROOM_EN);
  expect(masterPhotoPrompt(mia, DANCE_ROOM_EN)).toMatch(/luxury high-rise apartment[^]*no text anywhere except the Minh Anh neon sign/);
  expect(masterPhotoPrompt(mia, DANCE_ROOM_EN)).not.toContain('fitting atelier');
  expect(motionDancePrompt('', false)).toContain('ignore the background of the attached image');
  expect(motionDancePrompt('rooftop', false)).toContain('rooftop');
  expect(motionDancePrompt('rooftop')).not.toMatch(/neon|Minh Anh/);
  for (const mode of ['shop', 'inspo'] as const) {
    expect(fullOutfitTransferPrompt(mode, blazer, { outdoorSetting: DANCE_ROOM_EN })).toContain('No added text except the Minh Anh neon sign');
    expect(fullOutfitTransferPrompt(mode, blazer)).toContain('No added text, no watermark');
  }
});
