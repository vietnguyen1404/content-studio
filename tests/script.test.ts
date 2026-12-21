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
    { purpose: 'hook', seconds: 2.8, onScreenText: '3 cách phối blazer', videoPrompt: 'Full body, the woman spins and waves at the camera', showsProduct: false },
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
  expect(d.music?.volume).toBe(0.5); // giữ nhạc đã chọn
  expect(d.textAuto).toBe(true);
  expect(d.textClips).toHaveLength(2);
});

test('lệnh cho AI chứa điểm được nói, không được nói, visualSpec và brand của sản phẩm', () => {
  const p = buildScriptPrompt({ topic: 'phối blazer', style: 'dance', setting: '', seconds: 30, channel: 'Mia', character: mia, products: [blazer], forChat: true });
  expect(p).toContain('- Dáng suông');
  expect(p).toContain('Không được nói:\n  - Chống nhăn');
  expect(p).toContain('SHIRI HOUSE');
  expect(p).toContain('tortoiseshell buttons');
  expect(p).toContain('khoảng 30 giây');
  expect(p).toContain('"videoPrompt"'); // có mẫu JSON khi dùng chatbot
});

test('prompt video: thêm mô tả nhân vật, chỉ thêm yêu cầu giữ đúng sản phẩm ở cảnh có sản phẩm', () => {
  const [hook, product] = applyScript(EMPTY_DRAFT, script).scenes;
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('mid-20s');
  expect(fullVideoPrompt(hook, mia, [blazer])).not.toContain('Blazer be');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Outfit lock: Blazer be (warm beige double-breasted');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Preserve every detail from the starting frame');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('close-up shot');
  expect(fullVideoPrompt(product, mia, [blazer])).toContain('Length: 4 seconds.');
  expect(fullVideoPrompt(hook, mia, [blazer])).toContain('Length: 3 seconds.'); // 2,8 giây được làm tròn tới 0,5
  // Chữ hook nằm phía trên khung hình của cảnh mở đầu: chỉ cảnh đó cần chừa trống trên đầu nhân vật.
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

test('kiểu looks (Format A): cố định 3 outfit (3,7s hook + 3×1,8s look + 1,5s CTA = 10,6s), máy khóa cứng', () => {
  expect(lookCountFor(10)).toBe(3);
  expect(lookCountFor(12)).toBe(3);
  expect(lookCountFor(16)).toBe(3);
  expect(lookCountFor(18)).toBe(3);
  expect(fixedSeconds('looks', ['hook', 'content', 'content', 'content'])).toEqual([3.7, 1.8, 1.8, 3.3]); // cảnh cuối +1.5s CTA

  const base = { topic: 'cardigan đỏ mặc Tết', channel: 'Mia', character: mia, products: [blazer], style: 'looks' as const, setting: '', today: new Date(2026, 11, 19) };
  const p = buildScriptPrompt({ ...base, seconds: 12 });
  expect(p).toContain('ĐỘ DÀI: khoảng 10.6 giây'); // 3,7 + 3×1,8 + 1,5
  expect(p).toContain('Chia đúng 4 hoặc 5 cảnh');
  expect(p).toContain('đúng 3 outfit (3 look');
  expect(p).toContain('Trải đều đúng 3 sắc thái rõ rệt');
  expect(p).toContain('Giáng sinh (24/12)'); // lịch mùa vụ
  expect(p).toContain('Tết Nguyên đán (6/2)');
  expect(p).toContain('xưng "Mia" / "tui" / "mình"');
  expect(p).toContain('Đời thường / Bắt mood tự nhiên như người thật');
  expect(p).toContain('Nỗi ngại thật của CHÍNH món đồ đó');
  expect(p).toContain('các cảnh look ("content") ĐỂ TRỐNG chuỗi ""');
  expect(p).toContain('LUẬT STYLIST CAO CẤP');
  expect(p).toContain('CẤM combo an toàn nhàm chán');
  expect(p).toContain('TƯƠNG PHẢN CHẤT LIỆU');
  expect(p).toContain('Phụ kiện bắt buộc đủ 4 lớp');
  expect(p).toContain('hookOptions');
  expect(p).toContain('BỐI CẢNH: góc phòng tối giản');
  expect(p).toContain('ctaText');
  for (const s of ['CHỈ được là 4, 6 hoặc 8', 'khác cỡ cảnh', 'không phải phòng trống', 'công thức phối', 'Outfit được chốt', 'Riêng kiểu dạo phố'])
    expect(p).not.toContain(s);
  expect(buildScriptPrompt({ ...base, seconds: 35 })).toContain('Chia đúng 4 hoặc 5 cảnh'); // luôn cố định 3 outfit để tiết kiệm credit Flow
  expect(buildScriptPrompt({ ...base, seconds: 12, setting: 'studio tường xám' })).toContain('BỐI CẢNH: studio tường xám');

  const applied = applyScript({ ...EMPTY_DRAFT, style: 'looks' }, {
    ...script,
    hookOptions: ['Mua 1 mặc *4 mùa*?', 'Mặc blazer sao cho *đỡ già*?', '10 điểm cho chiếc áo này, *vì*…'],
    caption: 'Nôn Tết chưaaaa 🧧',
    captionOptions: ['Nôn Tết chưaaaa 🧧', 'Sáng nay thay tới bộ thứ 3 mới chịu ra khỏi nhà 😂'],
    scenes: [
      { purpose: 'hook', seconds: 1.5, onScreenText: 'Mua 1 mặc *4 mùa*?', videoPrompt: 'Hook prompt', showsProduct: false },
      {
        purpose: 'content', seconds: 2.5, onScreenText: 'Thả vạt + jeans đứng: gọn eo', videoPrompt: 'Look 1 prompt',
        showsProduct: true, stylingNote: 'black mini skirt', stylingSummary: 'Chân váy chữ A đen + Mary Jane', palette: ['#F5F0E6', '#111111'], tag: 'XUÂN',
      },
    ],
  });
  expect(applied.hookOptions).toEqual(['Mua 1 mặc *4 mùa*?', 'Mặc blazer sao cho *đỡ già*?', '10 điểm cho chiếc áo này, *vì*…']);
  expect(applied.captionOptions).toEqual(['Nôn Tết chưaaaa 🧧', 'Sáng nay thay tới bộ thứ 3 mới chịu ra khỏi nhà 😂']);
  expect(p).toContain('viết như NGƯỜI THẬT');
  expect(p).toContain('Nôn Tết chưaaaa');
  const lookScene = applied.scenes[1];
  expect(lookScene.stylingNote).toBe('black mini skirt');
  expect(lookScene.stylingSummary).toBe('Chân váy chữ A đen + Mary Jane');
  expect(lookScene.palette).toEqual(['#F5F0E6', '#111111']);
  expect(lookScene.tag).toBe('XUÂN');
  expect(p).toContain('Micro-Choreography tối giản tại chỗ');
  expect(p).toContain('CẤM nhảy biên độ lớn');
  const f = fullVideoPrompt(lookScene, mia, [blazer], 'looks');
  expect(f).toContain('Locked-off camera');
  expect(f).toContain('Subtle, effortless TikTok micro-choreography');
  expect(f).toContain('NO exaggerated hip thrusts');
  expect(f).toContain('NEVER cross arms');
  expect(f).toContain('compact ~15% empty wall space');
  expect(f).toContain('NEVER turn into side profile');
  expect(f).not.toContain('no standing still');

  // Cảnh Hook tách luật sống động riêng + khóa hướng mặt + mốc chốt đà trước điểm cắt.
  const hookPrompt = fullVideoPrompt(applied.scenes[0], mia, [blazer], 'looks');
  expect(hookPrompt).toContain('Lively, expressive in-place full-body TikTok opening choreography');
  expect(hookPrompt).toContain('NEVER turn into side profile');
  expect(hookPrompt).toContain('complete the main hook choreography and pre-drop cue');
  expect(p).toContain('KHÔNG phải video nào cũng cần');
  expect(p).toContain('Quạt tay / Lướt sóng');
  expect(p).toContain('Nhún vai & đá nhẹ gót');

  // 5 kiểu diễn mở đầu toàn thân khóa mặt hướng thẳng camera và tự nhận diện được kiểu đang dùng.
  expect(HOOK_MOTION_PRESETS).toHaveLength(5);
  for (const preset of HOOK_MOTION_PRESETS) {
    const generated = buildHookVideoPrompt(preset.id, { style: 'looks', productName: 'Blazer be', seconds: 3.7 });
    expect(detectHookMotion(generated)).toBe(preset.id);
  }
  const wavePrompt = buildHookVideoPrompt('hand_wave', { style: 'looks', productName: 'Blazer be', seconds: 3.7 });
  expect(wavePrompt).toContain('full body from head to shoes filling ~80%');
  expect(wavePrompt).toContain('face oriented straight toward the camera');
  expect(wavePrompt).toContain('2.6 to 3.5s');
  const shortKick = buildHookVideoPrompt('heel_kick', { style: 'showcase', seconds: 2.5 });
  expect(shortKick).toContain('1.7 to 2.5s');
  expect(shortKick).toContain('pastel pink floral pajama shorts set');
});

test('kiểu showcase (Format B): cố định 3 cảnh AI Flow (3,5s hook + 4,5s chính diện + 6,0s nghiêng nhẹ & CTA = 14s), không dùng ảnh/clip thật', () => {
  expect(fixedSeconds('showcase', ['hook', 'content', 'content'])).toEqual([3.5, 4.5, 6]); // 3,5 + 4,5 + (4,5 + 1,5 CTA) = 14s
  const p = buildScriptPrompt({
    topic: 'Tết miền Nam mặc gì với quần jean', channel: 'Mia', products: [blazer],
    style: 'showcase', setting: '', seconds: 14, today: new Date(2026, 11, 19), forChat: true,
  });
  expect(p).toContain('MỤC TIÊU: chốt đơn');
  expect(p).toContain('ĐỘ DÀI: khoảng 14 giây');
  expect(p).toContain('Chia đúng 3 cảnh');
  expect(p).toContain('showsProduct là false');
  expect(p).toContain('mặc NGUYÊN BỘ đồ ở nhà');
  expect(p).toContain('"showsProduct": false');
  expect(p).toContain('Ngách thời điểm');
  expect(p).toContain('cảnh 2 và 3 ("content") ĐỂ TRỐNG chuỗi ""');
  expect(p).toContain('không dùng "real_photo"');
  expect(p).not.toContain('mediaSource "real_photo"');

  const d = applyScript({ ...EMPTY_DRAFT, style: 'showcase' }, {
    ...script,
    scenes: [
      { purpose: 'hook', seconds: 3.5, onScreenText: 'Tết *miền Nam* mặc gì?', videoPrompt: 'Hook', showsProduct: true, stylingNote: 'should be cleared' },
      { purpose: 'content', seconds: 4.5, onScreenText: '', videoPrompt: 'Front', showsProduct: true },
      { purpose: 'content', seconds: 4.5, onScreenText: '', videoPrompt: 'Side', showsProduct: true },
      // Nếu AI vẫn tự thêm cảnh cận ảnh/clip thật thì app tự lọc bỏ.
      { purpose: 'product', seconds: 2.5, onScreenText: 'Cúc đồng thật', videoPrompt: 'Zoom', showsProduct: true, mediaSource: 'real_photo' },
    ],
    ctaText: 'Bạn mặc set này đi đâu?',
  }, { brand: 'SHIRI HOUSE' });
  expect(d.scenes).toHaveLength(3);
  expect(d.scenes.map((s) => s.durationFrames / FPS)).toEqual([3.5, 4.5, 6]);
  expect(d.scenes.every((s) => s.mediaSource === 'flow')).toBe(true);
  // Cảnh hook của showcase luôn được chuẩn hóa về ảnh ở nhà nguyên bộ (chưa mặc set sản phẩm) để biến hình sang cảnh 2.
  expect(d.scenes[0].showsProduct).toBe(false);
  expect(d.scenes[0].stylingNote).toBe('');
  expect(d.textClips.some((c) => c.text === 'SHIRI HOUSE')).toBe(true);
  // Ngay cả với bản nháp cũ (showsProduct: true ở cảnh hook), fullVideoPrompt không chèn Outfit lock vào cảnh hook của showcase.
  const hookShowcasePrompt = fullVideoPrompt({ ...d.scenes[0], showsProduct: true }, mia, [blazer], 'showcase');
  expect(hookShowcasePrompt).not.toContain('Outfit lock:');
  expect(hookShowcasePrompt).toContain('complete the main hook choreography and pre-drop cue by second 3.7');
  expect(fullVideoPrompt(d.scenes[1], mia, [blazer], 'showcase')).toContain('Outfit lock: Blazer be');
  expect(fullVideoPrompt(d.scenes[1], mia, [blazer], 'showcase')).toContain('Natural, poised lookbook dynamic posing');
  expect(fullVideoPrompt(d.scenes[1], mia, [blazer], 'showcase')).toContain('garment silhouette, drape, and fit remain crisp');
  expect(fullVideoPrompt(d.scenes[1], mia, [blazer], 'showcase')).toContain('NEVER turn into side profile');
  // Bỏ xoay 3/4 ngoái đầu ở cảnh 3 showcase để không làm lệch mặt nhân vật.
  expect(p).toContain('TUYỆT ĐỐI không quay nghiêng 3/4 ngoái đầu');
});

test('prompt ghép đồ (Try-On) và prompt ảnh nền dùng lại của nhân vật', () => {
  const tryOn = fullTryOnPrompt(blazer, 'paired with black pleated skirt', { setting: 'grey room' });
  expect(tryOn).toContain('Generate a brand-new candid 9:16 full-body lookbook photograph');
  expect(tryOn).toContain('do NOT modify or return Image 1 unchanged');
  expect(tryOn).toContain('completely replace her original base outfit from Image 1');
  expect(tryOn).toContain('Blazer be (warm beige double-breasted');
  expect(tryOn).toContain('paired with black pleated skirt');
  expect(tryOn).toContain('COMPLETELY IGNORE and DO NOT copy any other clothing items');
  expect(tryOn).toContain('MUST replace any bottoms, shoes, bag, hairstyle, and accessories from BOTH Image 1 and Image 2');
  expect(tryOn).toContain('original hair color from Image 1');
  expect(tryOn).toContain('NO strap, scarf, or accessory covers the front');
  expect(tryOn).toContain('relaxed natural lookbook stance');
  expect(tryOn).toContain('grey room');

  const atHome = fullTryOnPrompt(blazer, '', { atHome: true });
  expect(atHome).toContain('Generate a brand-new candid 9:16 full-body photograph');
  expect(atHome).toContain('wear it directly on her body');
  expect(atHome).toContain('do NOT hold the garment on a hanger');
  expect(atHome).toContain('hair roller');

  expect(masterPhotoPrompt(mia)).toContain('plain fitted white crew-neck t-shirt');
  expect(homePhotoPrompt({ ...mia, inFlow: true })).toContain('Mia, not dressed up yet');
  expect(homePhotoPrompt({ ...mia, inFlow: true })).not.toContain('mid-20s');
});

test('lịch mùa vụ trả về các dịp trong 60 ngày tới theo thứ tự gần nhất trước', () => {
  const dec = upcomingOccasions(new Date(2026, 11, 19), 60);
  expect(dec[0]).toBe('Giáng sinh (24/12)');
  expect(dec).toContain('Tết Nguyên đán (6/2)');
  expect(dec).toContain('Valentine (14/2)');
});

test('đổi outfit riêng cho 1 cảnh: kèm luật stylist, tránh trùng các look khác và đọc được JSON trả về', () => {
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
  expect(prompt).toContain('Jeans xanh + sneaker trắng');
  expect(prompt).toContain('Váy chữ A be + loafer nâu');
  expect(prompt).toContain('muốn sang hơn, có boots cao cổ');
  expect(prompt).toContain('LUẬT STYLIST CAO CẤP');
  expect(prompt).toContain('onScreenText: để chuỗi rỗng ""');

  const parsed = parseRestyle(`\`\`\`json
{
  "onScreenText": "Váy lụa kem + boots cao cổ: sang hẳn",
  "tag": "ĐI TIỆC",
  "stylingNote": "cream lace-trim satin midi skirt, cream slouchy knee-high boots",
  "stylingSummary": "Váy lụa kem viền ren + boots kem cao cổ",
  "palette": ["#F5F0E6", "#7A1F2B"]
}
\`\`\``);
  expect('result' in parsed && parsed.result).toMatchObject({
    onScreenText: 'Váy lụa kem + boots cao cổ: sang hẳn',
    tag: 'ĐI TIỆC',
    palette: ['#F5F0E6', '#7A1F2B'],
  });
});

test('chép outfit từ ảnh mẫu (Shop 2 ảnh / Pinterest 3 ảnh), prompt đọc ảnh Vision và link tìm ảnh phối', () => {
  const shop = fullOutfitTransferPrompt('shop', blazer, { setting: 'grey room' });
  expect(shop).toContain('brand-new candid 9:16 full-body lookbook photograph');
  expect(shop).toContain('Complete outfit transfer (from Image 2)');
  expect(shop).toContain('EXACT complete outfit and ALL accessories worn by the model in Image 2');
  expect(shop).toContain('Blazer be (warm beige double-breasted');
  expect(shop).toContain('Completely discard the model\'s face');
  expect(shop).toContain('grey room');

  const inspo = fullOutfitTransferPrompt('inspo', blazer);
  expect(inspo).toContain('Combine three references cleanly');
  expect(inspo).toContain('Hero garment (from Image 2 — STRICT COLOR LOCK)');
  expect(inspo).toContain('COMPLETE outfit and ALL accessories worn in Image 3');
  expect(inspo).toContain('IMPORTANT COLOR HARMONIZATION');
  expect(inspo).toContain('automatically recolor those supporting pieces from Image 3');
  expect(inspo).toContain('NO strap or scarf covers the hero garment');

  const visionPrompt = buildDescribeOutfitPrompt({ topic: 'croptop', mode: 'inspo', setting: '', product: blazer });
  expect(visionPrompt).toContain('NHÌN KỸ ảnh đính kèm');
  expect(visionPrompt).toContain('Ảnh 1 là sản phẩm chính (KHÓA CỨNG đúng màu sắc');
  expect(visionPrompt).toContain('tự điều chỉnh màu đồ phối/giày/túi');

  const urls = outfitSearchUrls('ÁO THUN CROPTOP TRƠN FORM RỘNG TRẺ TRUNG Mùa Hè Nữ Cổ Tròn');
  expect(urls.pinterest).toContain('pinterest.com/search/pins/?q=');
  expect(decodeURIComponent(urls.pinterest)).toContain('ÁO THUN CROPTOP TRƠN');
  expect(decodeURIComponent(urls.pinterest)).not.toContain('Mùa Hè');
  expect(urls.google).toContain('google.com/search?tbm=isch&q=');
});

test('stylingNote dài > 300 ký tự không bị Zod âm thầm xóa trắng khi đọc kịch bản', () => {
  const longNote = 'paired with high-waisted deep-pleated charcoal wide-leg trousers, French tuck with slim black leather belt and gold buckle, burgundy pointed-toe slingback heels, glossy burgundy baguette bag tucked neatly at her side, sleek low bun secured with tortoiseshell claw clip, thin square-face gold watch, and delicate gold hoop earrings';
  expect(longNote.length).toBeGreaterThan(300);
  const parsed = parseScript(JSON.stringify({
    ...script,
    scenes: [{ ...script.scenes[0], stylingNote: longNote, stylingSummary: 'Quần âu xám + slingback đỏ đô' }, script.scenes[1]],
  }));
  expect('script' in parsed && parsed.script.scenes[0].stylingNote).toBe(longNote);
});
