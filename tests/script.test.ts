import { expect, test } from 'vitest';
import { EMPTY_DRAFT, FPS } from '../lib/draft';
import {
  applyScript, buildDescribeOutfitPrompt, buildHookVideoPrompt, buildRestylePrompt, buildScriptPrompt, detectHookMotion,
  fixedSeconds, fullOutfitTransferPrompt, fullTryOnPrompt, fullVideoPrompt, homePhotoPrompt, HOOK_MOTION_PRESETS,
  lookCountFor, masterPhotoPrompt, outfitSearchUrls, parseRestyle, parseScript, type Script, upcomingOccasions,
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
  expect(p).toContain('TƯƠNG PHẢN CHẤT LIỆU');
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
  expect(lookPrompt).toContain('sunlit home fitting studio');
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
  expect(baseKick).toContain('walnut garment rack');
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

  expect(masterPhotoPrompt(mia)).toContain('walnut-and-brushed-brass garment rack');
  // Đã cài trong Flow vẫn phải kèm mô tả, nếu không Flow tự đoán màu da, tóc, dáng.
  for (const p of [masterPhotoPrompt, homePhotoPrompt]) expect(p({ ...mia, inFlow: true })).toContain(`Mia, ${mia.description}`);
  expect(homePhotoPrompt({ ...mia, inFlow: true })).toContain('chic off-duty fashion model');
  expect(homePhotoPrompt({ ...mia, inFlow: true })).toContain('lounge shorts');
  expect(homePhotoPrompt({ ...mia, inFlow: true })).not.toContain('pajama');
});

test('lịch mùa vụ trả về các dịp trong 60 ngày tới theo thứ tự gần nhất trước', () => {
  const dec = upcomingOccasions(new Date(2026, 11, 19), 60);
  expect(dec[0]).toBe('Giáng sinh (24/12)');
  expect(dec).toContain('Tết Nguyên đán (6/2)');
  expect(dec).toContain('Valentine (14/2)');
});

test('đổi bản phối riêng cho 1 cảnh: kèm luật stylist độc bản, tránh trùng và đọc được JSON trả về', () => {
  const prompt = buildRestylePrompt({
    topic: 'phối áo croptop trắng',
    style: 'looks',
    setting: '',
    current: { text: 'Jeans suông', stylingSummary: 'Jeans xanh + sneaker trắng', stylingNote: 'blue jeans', tag: 'DẠO PHỐ' },
    others: [{ stylingSummary: 'Váy chữ A be + loafer nâu', stylingNote: 'beige skirt', tag: 'HẸN HÒ' }],
    products: [blazer],
    note: 'muốn sang hơn, có boots cao cổ',
  });
  expect(prompt).toContain('BỎ HẲN hướng phối này');
  expect(prompt).toContain('LUẬT STYLIST ĐỘC BẢN CỦA KÊNH');
  expect(prompt).toContain('công thức phối / mẹo tỷ lệ đáng bấm LƯU');

  const parsed = parseRestyle(`\`\`\`json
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

  const urls = outfitSearchUrls('ÁO THUN CROPTOP TRƠN FORM RỘNG TRẺ TRUNG Mùa Hè Nữ Cổ Tròn');
  expect(urls.pinterest).toContain('pinterest.com/search/pins/?q=');
  expect(urls.google).toContain('google.com/search?tbm=isch&q=');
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
    expect(p).not.toContain('honey-oak wood floor'); // không gian riêng thay hẳn phòng thay đồ, kể cả trong mẫu JSON
    expect(p).not.toMatch(/undefined|90%/);
    expect(() => JSON.parse(p.slice(p.lastIndexOf('\n{\n')))).not.toThrow();
  }
  const looks = buildScriptPrompt({ ...base, style: 'looks', setting: '', seconds: 10 });
  expect(looks).toContain('Trường hợp này CẤM croptop');
  expect(looks).toContain('honey-oak wood floor');
  expect(looks).not.toContain('BẢN PHỐI CỦA CÁC VIDEO GẦN ĐÂY');
  expect(buildScriptPrompt({ ...base, style: 'vlog', setting: '', seconds: 15 })).toContain('CHỈ được là 2.5, 3 hoặc 3.5');

  // Ghép ảnh cảnh 1: có ghi đồ mặc (bản sai) thì mặc đúng vậy, không ép croptop; nền giữ theo ảnh gốc.
  const wrong = fullTryOnPrompt(blazer, 'oversized sweater worn untucked, flat shoes', { atHome: true });
  expect(wrong).toContain('oversized sweater worn untucked');
  expect(wrong).not.toMatch(/camisole|lounge shorts/);
  const scene = { ...applyScript(EMPTY_DRAFT, script).scenes[0] };
  expect(fullVideoPrompt(scene, mia, [blazer], 'looks', setting)).not.toMatch(/sunbeam|fitting studio/);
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
      expect(indoor).not.toMatch(/fresh new image|garment rack|sunbeam|Background \(REPLACE\)/);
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
  const restyle = buildRestylePrompt({ topic: 'x', style: 'looks', setting: '', current: { text: '', stylingSummary: '', stylingNote: '', tag: '' }, others: [], products: [blazer] });
  const describe = buildDescribeOutfitPrompt({ topic: 'x', mode: 'shop', setting: '', product: blazer });
  for (const p of [restyle, describe]) expect(p).toContain('SẢI BƯỚC & DỪNG DỨT KHOÁT');
});
